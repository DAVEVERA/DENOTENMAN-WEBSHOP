import { NextResponse, type NextRequest } from "next/server";
import { getMailchimpEnvironment } from "@/lib/env";
import { getMailchimpClient } from "@/lib/mailchimp/client";
import { runMailchimpRequest } from "@/lib/mailchimp/limiter";
import { subscriberHash } from "@/lib/mailchimp/subscriberHash";
import {
  confirmNewsletterSubscription,
  newsletterConfirmationSecret,
} from "@/lib/newsletter-confirmation";
import {
  createNewsletterRateLimiter,
  newsletterRedirectUrl,
} from "@/lib/newsletter-signup";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const MAX_TOKEN_LENGTH = 512;
const checkConfirmRateLimit = createNewsletterRateLimiter({
  limit: 20,
  windowMs: 60_000,
});

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const value = forwarded || request.headers.get("x-real-ip")?.trim();
  return value ? value.slice(0, 64) : "unknown";
}

function redirect(
  request: NextRequest,
  locale: "nl" | "en" | "fr",
  status: "confirmed" | "invalid" | "unavailable",
) {
  const destination = newsletterRedirectUrl(
    request.url,
    process.env.SITE_URL,
    locale,
    status,
  );
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest) {
  const rateLimit = checkConfirmRateLimit(clientIp(request));
  if (rateLimit.limited) {
    const response = redirect(request, "nl", "unavailable");
    response.headers.set("Retry-After", String(rateLimit.retryAfterSeconds));
    return response;
  }

  const token = request.nextUrl.searchParams.get("token")?.trim() ?? "";
  const secret = newsletterConfirmationSecret();
  if (!token || token.length > MAX_TOKEN_LENGTH || !secret) {
    return redirect(request, "nl", "invalid");
  }

  try {
    const confirmed = await confirmNewsletterSubscription(token, secret, {
      async subscribeMailchimpMember(payload) {
        const environment = getMailchimpEnvironment();
        await runMailchimpRequest(() =>
          getMailchimpClient().lists.setListMember(
            environment.MAILCHIMP_AUDIENCE_ID,
            subscriberHash(payload.email),
            {
              email_address: payload.email,
              status_if_new: "subscribed",
              status: "subscribed",
              merge_fields: { LOCALE: payload.locale },
            },
          ),
        );
      },
      async saveSubscribedConsent(payload) {
        const now = new Date();
        await prisma.newsletterConsent.upsert({
          where: { email: payload.email },
          create: {
            email: payload.email,
            status: "SUBSCRIBED",
            source: "FORM",
            locale: payload.locale,
            optInAt: now,
            optOutAt: null,
          },
          update: {
            status: "SUBSCRIBED",
            locale: payload.locale,
            optInAt: now,
            optOutAt: null,
          },
        });
      },
    });

    if (!confirmed) {
      return redirect(request, "nl", "invalid");
    }

    return redirect(request, confirmed.locale, "confirmed");
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
    console.error("Newsletter confirmation failed", { message });
    return redirect(request, "nl", "unavailable");
  }
}
