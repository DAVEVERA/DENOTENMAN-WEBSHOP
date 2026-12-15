import assert from "node:assert/strict";
import test from "node:test";
import {
  confirmNewsletterSubscription,
  createNewsletterConfirmToken,
  newsletterConfirmationSecret,
  newsletterConfirmationUrl,
  renderNewsletterConfirmationEmail,
  renderNewsletterWelcomeEmail,
  verifyNewsletterConfirmToken,
} from "../lib/newsletter-confirmation";
import {
  createNewsletterRateLimiter,
  newsletterRedirectUrl,
  newsletterSignupInputSchema,
  parseNewsletterSignupBody,
  subscribedNewsletterConsentData,
  submitNewsletterSignup,
} from "../lib/newsletter-signup";

test("newsletter signup requires explicit consent and accepts only the public contract", () => {
  assert.equal(
    newsletterSignupInputSchema.safeParse({
      email: "person@example.com",
      locale: "nl",
      consent: true,
      website: "",
    }).success,
    true
  );
  assert.equal(
    newsletterSignupInputSchema.safeParse({ email: "person@example.com", locale: "nl" }).success,
    false
  );
  assert.equal(
    newsletterSignupInputSchema.safeParse({
      email: "person@example.com",
      locale: "nl",
      consent: true,
      tags: ["admin-selected-tag"],
    }).success,
    false
  );
});

test("newsletter signup parses JSON and progressive-enhancement form posts", () => {
  assert.deepEqual(
    parseNewsletterSignupBody(
      JSON.stringify({
        email: "person@example.com",
        locale: "nl",
        consent: true,
        website: "",
      }),
      "application/json",
    ),
    {
      email: "person@example.com",
      locale: "nl",
      consent: true,
      website: "",
    },
  );

  assert.deepEqual(
    parseNewsletterSignupBody(
      "email=person%40example.com&locale=fr&consent=true&website=",
      "application/x-www-form-urlencoded",
    ),
    {
      email: "person@example.com",
      locale: "fr",
      consent: true,
      website: "",
    },
  );
});

test("newsletter form parsing rejects unsupported and malformed request bodies", () => {
  assert.throws(() => parseNewsletterSignupBody("not-json", "application/json"));
  assert.throws(() => parseNewsletterSignupBody("email=a%40b.nl", "text/plain"));
});

test("newsletter form redirects use the public storefront instead of the internal runtime host", () => {
  assert.equal(
    newsletterRedirectUrl(
      "https://0.0.0.0:8080/api/mailchimp?locale=nl",
      "https://denotenman.com",
      "nl",
      "invalid",
    ).toString(),
    "https://denotenman.com/nl?newsletter=invalid#newsletter-signup",
  );

  assert.equal(
    newsletterRedirectUrl(
      "http://localhost:3000/api/mailchimp?locale=fr",
      undefined,
      "fr",
      "success",
    ).toString(),
    "http://localhost:3000/fr?newsletter=success#newsletter-signup",
  );
});

test("newsletter signup normalizes email, subscribes directly in Mailchimp, persists locally, and sends welcome email", async () => {
  const calls: string[] = [];
  const observed: Array<{ email: string; locale: string; ipAddress?: string }> = [];

  await submitNewsletterSignup(
    { email: " Person@Example.COM ", locale: "fr", consent: true, website: "" },
    "192.0.2.10",
    {
      async getExistingConsentStatus() {
        calls.push("lookup");
        return null;
      },
      async subscribeMailchimpMember(signup) {
        calls.push("mailchimp");
        observed.push(signup);
      },
      async saveSubscribedConsent(signup) {
        calls.push("local");
        observed.push(signup);
      },
      async sendWelcomeEmail(signup) {
        calls.push("welcome");
        observed.push(signup);
      },
    }
  );

  assert.deepEqual(calls, ["lookup", "mailchimp", "local", "welcome"]);
  assert.deepEqual(observed, [
    { email: "person@example.com", locale: "fr", ipAddress: "192.0.2.10" },
    { email: "person@example.com", locale: "fr", ipAddress: "192.0.2.10" },
    { email: "person@example.com", locale: "fr", ipAddress: "192.0.2.10" },
  ]);
});

test("newsletter signup does not persist or send welcome email when Mailchimp rejects the request", async () => {
  let saved = false;
  let welcomed = false;
  await assert.rejects(
    submitNewsletterSignup(
      { email: "person@example.com", locale: "nl", consent: true, website: "" },
      undefined,
      {
        async getExistingConsentStatus() {
          return null;
        },
        async subscribeMailchimpMember() {
          throw new Error("provider unavailable");
        },
        async saveSubscribedConsent() {
          saved = true;
        },
        async sendWelcomeEmail() {
          welcomed = true;
        },
      }
    )
  );
  assert.equal(saved, false);
  assert.equal(welcomed, false);
});

test("newsletter signup still succeeds when sending the welcome email fails", async () => {
  const calls: string[] = [];
  let reportedError: unknown = null;

  await submitNewsletterSignup(
    { email: "person@example.com", locale: "nl", consent: true, website: "" },
    "192.0.2.14",
    {
      async getExistingConsentStatus() {
        calls.push("lookup");
        return null;
      },
      async subscribeMailchimpMember() {
        calls.push("mailchimp");
      },
      async saveSubscribedConsent() {
        calls.push("local");
      },
      async sendWelcomeEmail() {
        calls.push("welcome");
        throw new Error("transactional provider timeout");
      },
      onWelcomeEmailError(error) {
        reportedError = error;
      },
    }
  );

  assert.deepEqual(calls, ["lookup", "mailchimp", "local", "welcome"]);
  assert.ok(reportedError instanceof Error);
  assert.match(reportedError.message, /transactional provider timeout/);
});

test("newsletter signup leaves an existing subscribed consent untouched without sending duplicate welcome email", async () => {
  const calls: string[] = [];

  await submitNewsletterSignup(
    { email: "member@example.com", locale: "nl", consent: true, website: "" },
    "192.0.2.11",
    {
      async getExistingConsentStatus() {
        calls.push("lookup");
        return "SUBSCRIBED";
      },
      async subscribeMailchimpMember() {
        calls.push("mailchimp");
      },
      async saveSubscribedConsent() {
        calls.push("local");
      },
      async sendWelcomeEmail() {
        calls.push("welcome");
      },
    }
  );

  assert.deepEqual(calls, ["lookup"]);
});

for (const existingStatus of ["UNSUBSCRIBED", "CLEANED", "PENDING"] as const) {
  test(`newsletter signup re-subscribes directly for ${existingStatus.toLowerCase()} consent`, async () => {
    const calls: string[] = [];

    await submitNewsletterSignup(
      { email: "returning@example.com", locale: "fr", consent: true, website: "" },
      "192.0.2.12",
      {
        async getExistingConsentStatus() {
          calls.push("lookup");
          return existingStatus;
        },
        async subscribeMailchimpMember(_signup, observedStatus) {
          calls.push("mailchimp");
          assert.equal(observedStatus, existingStatus);
        },
        async saveSubscribedConsent() {
          calls.push("local");
        },
        async sendWelcomeEmail() {
          calls.push("welcome");
        },
      }
    );

    assert.deepEqual(calls, ["lookup", "mailchimp", "local", "welcome"]);
  });
}

test("subscribed consent data sets SUBSCRIBED, optInAt, and clears optOutAt", () => {
  const now = new Date("2026-04-20T10:00:00.000Z");
  const data = subscribedNewsletterConsentData(
    {
      email: "returning@example.com",
      locale: "en",
      ipAddress: "192.0.2.13",
    },
    now,
  );

  assert.deepEqual(data, {
    status: "SUBSCRIBED",
    source: "FORM",
    locale: "en",
    optInAt: now,
    optOutAt: null,
    optInIp: "192.0.2.13",
  });
});

test("newsletter rate limiter resets by window and remains usable when its key cap is reached", () => {
  let time = 1_000;
  const rateLimit = createNewsletterRateLimiter({
    limit: 2,
    windowMs: 1_000,
    maxKeys: 2,
    now: () => time,
  });

  assert.equal(rateLimit("first").limited, false);
  assert.equal(rateLimit("first").limited, false);
  assert.equal(rateLimit("first").limited, true);
  assert.equal(rateLimit("second").limited, false);
  assert.equal(rateLimit("third").limited, false);

  time = 2_001;
  assert.deepEqual(rateLimit("first"), { limited: false, retryAfterSeconds: 1 });
});

test("newsletter confirmation token round-trips and rejects tampered, wrong-secret or expired tokens", () => {
  const secret = "test-newsletter-confirm-secret-123456";
  const now = 1_700_000_000_000;
  const token = createNewsletterConfirmToken(
    { email: " Klant@Example.COM ", locale: "nl" },
    secret,
    now,
  );

  assert.deepEqual(verifyNewsletterConfirmToken(token, secret, now + 60_000), {
    email: "klant@example.com",
    locale: "nl",
  });
  assert.equal(verifyNewsletterConfirmToken(`${token}x`, secret, now + 60_000), null);
  assert.equal(verifyNewsletterConfirmToken(token, "other-secret-1234567890", now + 60_000), null);
  assert.equal(
    verifyNewsletterConfirmToken(token, secret, now + 73 * 60 * 60 * 1000),
    null,
  );
});

test("newsletter confirmation URL and redirect use the public site origin", () => {
  const url = newsletterConfirmationUrl(
    "https://0.0.0.0:8080/api/mailchimp",
    "https://denotenman.com",
    "abc.def",
  );
  assert.equal(url, "https://denotenman.com/api/mailchimp/confirm?token=abc.def");
  assert.equal(
    newsletterRedirectUrl(
      "https://0.0.0.0:8080/api/mailchimp/confirm",
      "https://denotenman.com",
      "nl",
      "confirmed",
    ).toString(),
    "https://denotenman.com/nl?newsletter=confirmed#newsletter-signup",
  );
});

test("newsletter confirmation email renders localized HTML and plain text with safe link", () => {
  const nlMail = renderNewsletterConfirmationEmail(
    "nl",
    "https://denotenman.com/api/mailchimp/confirm?token=a&b=c",
  );
  assert.match(nlMail.subject, /Bevestig je aanmelding/u);
  assert.match(nlMail.html, /https:\/\/denotenman\.com\/api\/mailchimp\/confirm\?token=a&amp;b=c/u);
  assert.match(nlMail.text, /https:\/\/denotenman\.com\/api\/mailchimp\/confirm\?token=a&b=c/u);

  const enMail = renderNewsletterConfirmationEmail("en", "https://denotenman.com/api/mailchimp/confirm?token=x");
  assert.match(enMail.subject, /Confirm your De Notenman newsletter/u);

  const frMail = renderNewsletterConfirmationEmail("fr", "https://denotenman.com/api/mailchimp/confirm?token=x");
  assert.match(frMail.subject, /Confirmez votre inscription/u);
});

test("newsletter welcome email renders localized HTML and plain text in De Notenman branding", () => {
  const nlMail = renderNewsletterWelcomeEmail("nl", "https://denotenman.com/nl?src=a&b=c");
  assert.match(nlMail.subject, /Welkom bij de nieuwsbrief van De Notenman/u);
  assert.match(nlMail.html, /De Notenman/u);
  assert.match(nlMail.html, /https:\/\/denotenman\.com\/nl\?src=a&amp;b=c/u);
  assert.match(nlMail.text, /https:\/\/denotenman\.com\/nl\?src=a&b=c/u);

  const enMail = renderNewsletterWelcomeEmail("en");
  assert.match(enMail.subject, /Welcome to the De Notenman newsletter/u);
  assert.match(enMail.html, /https:\/\/denotenman\.com\/en/u);

  const frMail = renderNewsletterWelcomeEmail("fr");
  assert.match(frMail.subject, /Bienvenue dans la newsletter de De Notenman/u);
  assert.match(frMail.html, /https:\/\/denotenman\.com\/fr/u);
});

test("confirmNewsletterSubscription subscribes in Mailchimp and saves local consent only for valid tokens", async () => {
  const secret = "test-newsletter-confirm-secret-123456";
  const now = 1_700_000_000_000;
  const token = createNewsletterConfirmToken({ email: "klant@example.com", locale: "fr" }, secret, now);
  const calls: string[] = [];

  const confirmed = await confirmNewsletterSubscription(
    token,
    secret,
    {
      async subscribeMailchimpMember(payload) {
        calls.push(`mailchimp:${payload.email}:${payload.locale}`);
      },
      async saveSubscribedConsent(payload) {
        calls.push(`local:${payload.email}:${payload.locale}`);
      },
    },
    now + 10_000,
  );

  assert.deepEqual(confirmed, { email: "klant@example.com", locale: "fr" });
  assert.deepEqual(calls, [
    "mailchimp:klant@example.com:fr",
    "local:klant@example.com:fr",
  ]);

  const invalidCalls: string[] = [];
  const rejected = await confirmNewsletterSubscription(
    "invalid.token",
    secret,
    {
      async subscribeMailchimpMember() {
        invalidCalls.push("mailchimp");
      },
      async saveSubscribedConsent() {
        invalidCalls.push("local");
      },
    },
    now + 10_000,
  );
  assert.equal(rejected, null);
  assert.deepEqual(invalidCalls, []);
});

test("newsletterConfirmationSecret picks configured server secret with minimum length", () => {
  assert.equal(newsletterConfirmationSecret({}), null);
  assert.equal(newsletterConfirmationSecret({ MAILCHIMP_WEBHOOK_SECRET: "short" }), null);
  assert.equal(
    newsletterConfirmationSecret({
      MAILCHIMP_WEBHOOK_SECRET: "webhook-secret-long-enough",
      NEWSLETTER_CONFIRM_SECRET: "explicit-confirm-secret-123",
    }),
    "explicit-confirm-secret-123",
  );
});
