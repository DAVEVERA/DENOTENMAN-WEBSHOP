import { z } from "zod";
import type { Locale } from "@/lib/i18n";
import { normalizeSubscriberEmail } from "@/lib/mailchimp/subscriberHash";

export const newsletterSignupInputSchema = z
  .object({
    email: z.string().trim().email().max(254),
    locale: z.enum(["nl", "en", "fr"]),
    consent: z.literal(true),
    website: z.string().trim().max(200).optional().default(""),
  })
  .strict();

export type NewsletterSignupInput = z.infer<typeof newsletterSignupInputSchema>;

export function parseNewsletterSignupBody(rawBody: string, contentType: string): unknown {
  if (contentType.toLowerCase().includes("application/json")) {
    return JSON.parse(rawBody);
  }

  if (contentType.toLowerCase().includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(rawBody);
    return {
      email: form.get("email") ?? "",
      locale: form.get("locale") ?? "",
      consent: form.get("consent") === "true",
      website: form.get("website") ?? "",
    };
  }

  throw new Error("Unsupported newsletter signup content type");
}

export function newsletterRedirectUrl(
  requestUrl: string,
  publicSiteUrl: string | undefined,
  locale: Locale,
  status: "success" | "confirmed" | "invalid" | "unavailable" | "rate-limited",
): URL {
  const destination = new URL(`/${locale}`, publicSiteUrl?.trim() || requestUrl);
  destination.searchParams.set("newsletter", status);
  destination.hash = "newsletter-signup";
  return destination;
}

export type NewsletterSignup = {
  email: string;
  locale: Locale;
  ipAddress?: string;
};

export type PendingNewsletterSignup = NewsletterSignup;

export type NewsletterConsentState =
  | "SUBSCRIBED"
  | "UNSUBSCRIBED"
  | "PENDING"
  | "CLEANED";

export type NewsletterSignupDependencies = {
  getExistingConsentStatus: (email: string) => Promise<NewsletterConsentState | null>;
  subscribeMailchimpMember: (
    signup: NewsletterSignup,
    existingStatus: NewsletterConsentState | null
  ) => Promise<void>;
  saveSubscribedConsent: (signup: NewsletterSignup) => Promise<void>;
  sendWelcomeEmail?: (signup: NewsletterSignup) => Promise<void>;
  onWelcomeEmailError?: (error: unknown, signup: NewsletterSignup) => void;
};

export function subscribedNewsletterConsentData(
  signup: NewsletterSignup,
  now: Date = new Date(),
) {
  return {
    status: "SUBSCRIBED" as const,
    source: "FORM" as const,
    locale: signup.locale,
    optInAt: now,
    optOutAt: null,
    ...(signup.ipAddress ? { optInIp: signup.ipAddress } : {}),
  };
}

export async function submitNewsletterSignup(
  input: NewsletterSignupInput,
  ipAddress: string | undefined,
  dependencies: NewsletterSignupDependencies
): Promise<void> {
  const signup: NewsletterSignup = {
    email: normalizeSubscriberEmail(input.email),
    locale: input.locale,
    ...(ipAddress ? { ipAddress } : {}),
  };

  const existingStatus = await dependencies.getExistingConsentStatus(signup.email);
  if (existingStatus === "SUBSCRIBED") return;

  // Subscribe directly in Mailchimp (also re-subscribing previously unsubscribed
  // or cleaned members), then persist the local subscribed consent record.
  await dependencies.subscribeMailchimpMember(signup, existingStatus);
  await dependencies.saveSubscribedConsent(signup);

  if (dependencies.sendWelcomeEmail) {
    try {
      await dependencies.sendWelcomeEmail(signup);
    } catch (error) {
      dependencies.onWelcomeEmailError?.(error, signup);
    }
  }
}

type RateLimitEntry = { count: number; resetAt: number };

type NewsletterRateLimiterOptions = {
  limit?: number;
  windowMs?: number;
  maxKeys?: number;
  now?: () => number;
};

export type NewsletterRateLimitResult = {
  limited: boolean;
  retryAfterSeconds: number;
};

export function createNewsletterRateLimiter({
  limit = 8,
  windowMs = 10 * 60_000,
  maxKeys = 5_000,
  now = Date.now,
}: NewsletterRateLimiterOptions = {}) {
  const attempts = new Map<string, RateLimitEntry>();

  return (key: string): NewsletterRateLimitResult => {
    const currentTime = now();
    let entry = attempts.get(key);

    if (!entry || entry.resetAt <= currentTime) {
      if (!entry && attempts.size >= maxKeys) {
        for (const [storedKey, storedEntry] of attempts) {
          if (storedEntry.resetAt <= currentTime) attempts.delete(storedKey);
        }
        while (attempts.size >= maxKeys) {
          const oldestKey = attempts.keys().next().value as string | undefined;
          if (!oldestKey) break;
          attempts.delete(oldestKey);
        }
      }

      entry = { count: 0, resetAt: currentTime + windowMs };
      attempts.set(key, entry);
    }

    entry.count += 1;
    return {
      limited: entry.count > limit,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1_000)),
    };
  };
}
