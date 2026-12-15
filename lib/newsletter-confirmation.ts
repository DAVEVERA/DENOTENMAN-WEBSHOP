import { createHmac, timingSafeEqual } from "node:crypto";
import type { Locale } from "@/lib/i18n";
import { normalizeSubscriberEmail } from "@/lib/mailchimp/subscriberHash";

const TOKEN_PURPOSE = "newsletter-double-opt-in:v1";
const TOKEN_TTL_MS = 72 * 60 * 60 * 1000;

export type NewsletterConfirmPayload = {
  email: string;
  locale: Locale;
};

type StoredTokenPayload = NewsletterConfirmPayload & {
  exp: number;
};

function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${TOKEN_PURPOSE}.${encodedPayload}`, "utf8")
    .digest("base64url");
}

function isSupportedLocale(value: unknown): value is Locale {
  return value === "nl" || value === "en" || value === "fr";
}

export function newsletterConfirmationSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const candidates = [
    env.NEWSLETTER_CONFIRM_SECRET,
    env.MAILCHIMP_WEBHOOK_SECRET,
    env.ADMIN_SESSION_SECRET,
    env.MAILCHIMP_API_KEY,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && trimmed.length >= 16) return trimmed;
  }
  return null;
}

export function createNewsletterConfirmToken(
  payload: NewsletterConfirmPayload,
  secret: string,
  nowMs = Date.now(),
): string {
  const normalized: StoredTokenPayload = {
    email: normalizeSubscriberEmail(payload.email),
    locale: payload.locale,
    exp: nowMs + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(normalized), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyNewsletterConfirmToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): NewsletterConfirmPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<StoredTokenPayload>;
    if (
      typeof parsed.email !== "string" ||
      !/^\S+@\S+\.\S+$/u.test(parsed.email) ||
      !isSupportedLocale(parsed.locale) ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp < nowMs
    ) {
      return null;
    }
    return {
      email: normalizeSubscriberEmail(parsed.email),
      locale: parsed.locale,
    };
  } catch {
    return null;
  }
}

export function newsletterConfirmationUrl(
  requestUrl: string,
  publicSiteUrl: string | undefined,
  token: string,
): string {
  const url = new URL("/api/mailchimp/confirm", publicSiteUrl?.trim() || requestUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const CONFIRM_COPY: Record<
  Locale,
  {
    subject: string;
    heading: string;
    intro: string;
    cta: string;
    expiry: string;
    fallback: string;
    ignore: string;
  }
> = {
  nl: {
    subject: "Bevestig je aanmelding voor de nieuwsbrief van De Notenman",
    heading: "Bevestig je aanmelding",
    intro: "Klik op de knop hieronder om je aanmelding voor de nieuwsbrief van De Notenman te bevestigen.",
    cta: "Aanmelding bevestigen",
    expiry: "Deze link is 72 uur geldig.",
    fallback: "Werkt de knop niet? Kopieer dan deze link in je browser:",
    ignore: "Heb je je niet aangemeld? Dan hoef je niets te doen.",
  },
  en: {
    subject: "Confirm your De Notenman newsletter subscription",
    heading: "Confirm your subscription",
    intro: "Click the button below to confirm your subscription to the De Notenman newsletter.",
    cta: "Confirm subscription",
    expiry: "This link is valid for 72 hours.",
    fallback: "Button not working? Copy this link into your browser:",
    ignore: "Did not sign up? You can safely ignore this email.",
  },
  fr: {
    subject: "Confirmez votre inscription à la newsletter de De Notenman",
    heading: "Confirmez votre inscription",
    intro: "Cliquez sur le bouton ci-dessous pour confirmer votre inscription à la newsletter de De Notenman.",
    cta: "Confirmer mon inscription",
    expiry: "Ce lien est valable 72 heures.",
    fallback: "Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :",
    ignore: "Vous ne vous êtes pas inscrit ? Vous pouvez ignorer cet e-mail.",
  },
};

export function renderNewsletterConfirmationEmail(
  locale: Locale,
  confirmUrl: string,
): { subject: string; html: string; text: string } {
  const copy = CONFIRM_COPY[locale];
  const safeUrl = escapeHtml(confirmUrl);

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(copy.subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f5f1e8;color:#24231f;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#121212;color:#ffffff;padding:20px 28px;font-size:22px;font-weight:700">De Notenman</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#141414">${escapeHtml(copy.heading)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#24231f">${escapeHtml(copy.intro)}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px">
<tr><td style="background:#e0b200;border-radius:8px"><a href="${safeUrl}" style="display:inline-block;padding:12px 24px;color:#121212;font-size:15px;font-weight:700;text-decoration:none">${escapeHtml(copy.cta)}</a></td></tr>
</table>
<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#5d5a52">${escapeHtml(copy.expiry)}</p>
<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#5d5a52">${escapeHtml(copy.fallback)}<br><a href="${safeUrl}" style="color:#596b2b;word-break:break-all">${safeUrl}</a></p>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#5d5a52">${escapeHtml(copy.ignore)}</p>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    copy.heading,
    "",
    copy.intro,
    "",
    `${copy.cta}: ${confirmUrl}`,
    "",
    copy.expiry,
    copy.ignore,
  ].join("\n");

  return { subject: copy.subject, html, text };
}

const WELCOME_COPY: Record<
  Locale,
  {
    subject: string;
    heading: string;
    intro: string;
    body: string;
    cta: string;
    closing: string;
    unsubscribeNote: string;
  }
> = {
  nl: {
    subject: "Welkom bij de nieuwsbrief van De Notenman",
    heading: "Welkom bij De Notenman",
    intro: "Je bent aangemeld voor onze nieuwsbrief.",
    body: "Voortaan houden we je op de hoogte van vers gebrande noten, nieuwe oogsten, acties en nieuws uit de kraam en webshop.",
    cta: "Bekijk het assortiment",
    closing: "Tot ziens op de markt of in de webshop,\nDe Notenman",
    unsubscribeNote:
      "Liever geen nieuwsbrief meer ontvangen? Afmelden kan altijd via de link onderaan elke nieuwsbrief.",
  },
  en: {
    subject: "Welcome to the De Notenman newsletter",
    heading: "Welcome to De Notenman",
    intro: "You are now subscribed to our newsletter.",
    body: "From now on we will keep you updated on freshly roasted nuts, new harvests, offers, and news from our market stall and webshop.",
    cta: "Browse the range",
    closing: "See you at the market or online,\nDe Notenman",
    unsubscribeNote:
      "Prefer not to receive our newsletter? You can unsubscribe anytime via the link at the bottom of every newsletter.",
  },
  fr: {
    subject: "Bienvenue dans la newsletter de De Notenman",
    heading: "Bienvenue chez De Notenman",
    intro: "Vous êtes désormais inscrit à notre newsletter.",
    body: "Nous vous tiendrons informé de nos noix fraîchement grillées, des nouvelles récoltes, des offres et des actualités du marché et de la boutique en ligne.",
    cta: "Découvrir l’assortiment",
    closing: "À bientôt au marché ou en ligne,\nDe Notenman",
    unsubscribeNote:
      "Vous ne souhaitez plus recevoir la newsletter ? Vous pouvez vous désinscrire à tout moment via le lien en bas de chaque newsletter.",
  },
};

export function renderNewsletterWelcomeEmail(
  locale: Locale,
  shopUrl = `https://denotenman.com/${locale}`,
): { subject: string; html: string; text: string } {
  const copy = WELCOME_COPY[locale];
  const safeShopUrl = escapeHtml(shopUrl);
  const closingHtml = escapeHtml(copy.closing).replaceAll("\n", "<br>");

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(copy.subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f5f1e8;color:#24231f;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#121212;color:#ffffff;padding:20px 28px;font-size:22px;font-weight:700">De Notenman</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#141414">${escapeHtml(copy.heading)}</h1>
<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#24231f">${escapeHtml(copy.intro)}</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#24231f">${escapeHtml(copy.body)}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px">
<tr><td style="background:#e0b200;border-radius:8px"><a href="${safeShopUrl}" style="display:inline-block;padding:12px 24px;color:#121212;font-size:15px;font-weight:700;text-decoration:none">${escapeHtml(copy.cta)}</a></td></tr>
</table>
<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#24231f">${closingHtml}</p>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#5d5a52">${escapeHtml(copy.unsubscribeNote)}</p>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    copy.heading,
    "",
    copy.intro,
    copy.body,
    "",
    `${copy.cta}: ${shopUrl}`,
    "",
    copy.closing,
    "",
    copy.unsubscribeNote,
  ].join("\n");

  return { subject: copy.subject, html, text };
}

export type ConfirmNewsletterDependencies = {
  subscribeMailchimpMember: (payload: NewsletterConfirmPayload) => Promise<void>;
  saveSubscribedConsent: (payload: NewsletterConfirmPayload) => Promise<void>;
};

export async function confirmNewsletterSubscription(
  token: string,
  secret: string,
  dependencies: ConfirmNewsletterDependencies,
  nowMs = Date.now(),
): Promise<NewsletterConfirmPayload | null> {
  const payload = verifyNewsletterConfirmToken(token, secret, nowMs);
  if (!payload) return null;

  await dependencies.subscribeMailchimpMember(payload);
  await dependencies.saveSubscribedConsent(payload);
  return payload;
}
