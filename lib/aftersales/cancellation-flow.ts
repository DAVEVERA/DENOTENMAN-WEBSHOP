import { z } from "zod";
import { formatPrice } from "@/lib/format";
import { locales, type Locale } from "@/lib/i18n";
import {
  aftersalesCanvasSchema,
  aftersalesDesignSchema,
  blockTextKey,
  defaultAftersalesDesign,
  type AftersalesCanvas,
  type AftersalesDesign,
} from "@/lib/aftersales/schema";
import { renderGenericFlowEmail } from "@/lib/aftersales/template";

export const CANCELLATION_FLOW_SETTING_KEY = "aftersales.cancellation_flow.v1";

/**
 * The cancellation mails are configured like the order mails: a block canvas,
 * a logo in the header and text per language. The older, Dutch-only shape
 * ({ subject, heading, intro, body, footer }) is still read and migrated on
 * the fly, so a flow saved before this editor keeps sending the same mail.
 */

/** Personalisation fields of the cancellation mails. */
export const CANCELLATION_TOKENS = [
  "customerName",
  "orderNumber",
  "refundAmount",
  "reason",
  "reasonLine",
  "cancelledItems",
] as const;

const cancellationLocaleContentSchema = z
  .object({
    subject: z.string().trim().min(1, "Onderwerp is verplicht").max(200),
    previewText: z.string().trim().max(255).default(""),
    heading: z.string().trim().min(1, "Koptekst is verplicht").max(200),
    body: z.string().trim().min(1, "Berichttekst is verplicht").max(4000),
    blockText: z.record(z.string().min(1).max(80), z.string().max(4000)).default({}),
  })
  .strict();

export const cancellationStepSchema = z
  .object({
    enabled: z.boolean(),
    locales: z.object(
      Object.fromEntries(locales.map((locale) => [locale, cancellationLocaleContentSchema])) as Record<
        Locale,
        typeof cancellationLocaleContentSchema
      >
    ).strict(),
    design: aftersalesDesignSchema,
    canvas: aftersalesCanvasSchema,
  })
  .strict();

export const cancellationFlowConfigSchema = z
  .object({
    isActive: z.boolean(),
    logoUrl: z.string().trim().url().nullable().default(null),
    fullCancellation: cancellationStepSchema,
    partialCancellation: cancellationStepSchema,
  })
  .strict();

export type CancellationLocaleContent = z.infer<typeof cancellationLocaleContentSchema>;
export type CancellationStepConfig = z.infer<typeof cancellationStepSchema>;
export type CancellationFlowConfig = z.infer<typeof cancellationFlowConfigSchema>;
export type CancellationKind = "full" | "partial";

/** The three text blocks every cancellation mail starts with. Their ids are
 * also the blockText keys, and the order here is the plain-text order. */
export const CANCELLATION_TEXT_BLOCK_KEYS = ["heading", "intro", "body"] as const;

function defaultCancellationCanvas(): AftersalesCanvas {
  return {
    rows: [
      {
        id: "cancel-row",
        backgroundColor: "#ffffff",
        padding: 0,
        columns: [
          {
            id: "cancel-main",
            widthFraction: 1,
            backgroundColor: "#ffffff",
            padding: 0,
            blocks: [
              { id: "heading", type: "text", font: "DOSIS", size: "GROOT", color: "#141414", align: "left", bold: true, italic: false },
              { id: "intro", type: "text", font: "MONTSERRAT", size: "STANDAARD", color: "#4f4a42", align: "left", bold: false, italic: false },
              { id: "body", type: "text", font: "MONTSERRAT", size: "STANDAARD", color: "#4f4a42", align: "left", bold: false, italic: false },
            ],
          },
        ],
      },
    ],
  };
}

function cancellationDesign(footerText: string): AftersalesDesign {
  return { ...defaultAftersalesDesign, font: "MONTSERRAT", footerText };
}

type PlainStepText = {
  subject: string;
  heading: string;
  intro: string;
  body: string;
};

const FULL_TEXT: Record<Locale, PlainStepText> = {
  nl: {
    subject: "Bestelling {{orderNumber}} is geannuleerd — De Notenman",
    heading: "Je bestelling is geannuleerd",
    intro: "Beste {{customerName}}, we bevestigen dat bestelling {{orderNumber}} is geannuleerd.",
    body: "Als je al hebt betaald, storten we het bedrag van {{refundAmount}} binnen enkele werkdagen terug via dezelfde betaalmethode.{{reasonLine}}",
  },
  en: {
    subject: "Order {{orderNumber}} has been cancelled — De Notenman",
    heading: "Your order has been cancelled",
    intro: "Dear {{customerName}}, we confirm that order {{orderNumber}} has been cancelled.",
    body: "If you already paid, we will refund {{refundAmount}} within a few working days using the same payment method.{{reasonLine}}",
  },
  fr: {
    subject: "La commande {{orderNumber}} a été annulée — De Notenman",
    heading: "Votre commande a été annulée",
    intro: "Cher {{customerName}}, nous confirmons que la commande {{orderNumber}} a été annulée.",
    body: "Si vous avez déjà payé, nous vous rembourserons {{refundAmount}} sous quelques jours ouvrés, via le même moyen de paiement.{{reasonLine}}",
  },
};

const PARTIAL_TEXT: Record<Locale, PlainStepText> = {
  nl: {
    subject: "Deel van bestelling {{orderNumber}} geannuleerd — De Notenman",
    heading: "Een deel van je bestelling is geannuleerd",
    intro: "Beste {{customerName}}, een deel van bestelling {{orderNumber}} is geannuleerd.",
    body: "Het bedrag van {{refundAmount}} wordt automatisch teruggestort via dezelfde betaalmethode. De overige artikelen van je bestelling blijven gewoon staan.{{reasonLine}}",
  },
  en: {
    subject: "Part of order {{orderNumber}} has been cancelled — De Notenman",
    heading: "Part of your order has been cancelled",
    intro: "Dear {{customerName}}, part of order {{orderNumber}} has been cancelled.",
    body: "{{refundAmount}} will be refunded automatically using the same payment method. The remaining items of your order are unchanged.{{reasonLine}}",
  },
  fr: {
    subject: "Une partie de la commande {{orderNumber}} a été annulée — De Notenman",
    heading: "Une partie de votre commande a été annulée",
    intro: "Cher {{customerName}}, une partie de la commande {{orderNumber}} a été annulée.",
    body: "Le montant de {{refundAmount}} sera remboursé automatiquement via le même moyen de paiement. Les autres articles de votre commande restent inchangés.{{reasonLine}}",
  },
};

const DEFAULT_FOOTER: Record<Locale, string> = {
  nl: "Vragen over je bestelling? Beantwoord deze e-mail, dan helpen we je direct.",
  en: "Questions about your order? Reply to this email and we'll help you straight away.",
  fr: "Des questions sur votre commande ? Répondez à cet e-mail, nous vous aiderons aussitôt.",
};

function stepFromPlainText(
  text: Record<Locale, PlainStepText>,
  footerText: string
): CancellationStepConfig {
  return {
    enabled: true,
    locales: Object.fromEntries(
      locales.map((locale) => [
        locale,
        {
          subject: text[locale].subject,
          previewText: text[locale].intro,
          heading: text[locale].heading,
          body: text[locale].body,
          blockText: {
            [blockTextKey("heading")]: text[locale].heading,
            [blockTextKey("intro")]: text[locale].intro,
            [blockTextKey("body")]: text[locale].body,
          },
        },
      ])
    ) as CancellationStepConfig["locales"],
    design: cancellationDesign(footerText),
    canvas: defaultCancellationCanvas(),
  };
}

export const DEFAULT_CANCELLATION_FLOW: CancellationFlowConfig = {
  isActive: true,
  logoUrl: null,
  fullCancellation: stepFromPlainText(FULL_TEXT, DEFAULT_FOOTER.nl),
  partialCancellation: stepFromPlainText(PARTIAL_TEXT, DEFAULT_FOOTER.nl),
};

/** The Dutch-only shape this flow was first saved in. */
const legacyStepSchema = z
  .object({
    enabled: z.boolean(),
    subject: z.string(),
    heading: z.string(),
    intro: z.string(),
    body: z.string(),
    footer: z.string().optional().default(""),
  })
  .passthrough();

const legacyConfigSchema = z.object({
  isActive: z.boolean(),
  fullCancellation: legacyStepSchema,
  partialCancellation: legacyStepSchema,
}).passthrough();

/**
 * Lifts a Dutch-only step onto the canvas shape: the admin's own Dutch text
 * is kept word for word, English and French fall back to the translated
 * defaults so the mail is never sent in the wrong language.
 */
function migrateLegacyStep(
  legacy: z.infer<typeof legacyStepSchema>,
  fallback: Record<Locale, PlainStepText>
): CancellationStepConfig {
  const text: Record<Locale, PlainStepText> = {
    nl: {
      subject: legacy.subject,
      heading: legacy.heading,
      intro: legacy.intro,
      body: legacy.body,
    },
    en: fallback.en,
    fr: fallback.fr,
  };
  const step = stepFromPlainText(text, legacy.footer.trim() || DEFAULT_FOOTER.nl);
  return { ...step, enabled: legacy.enabled };
}

export function parseCancellationFlowConfig(raw: string | null | undefined): CancellationFlowConfig {
  if (!raw?.trim()) return DEFAULT_CANCELLATION_FLOW;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return DEFAULT_CANCELLATION_FLOW;
  }

  const current = cancellationFlowConfigSchema.safeParse(parsedJson);
  if (current.success) return current.data;

  const legacy = legacyConfigSchema.safeParse(parsedJson);
  if (legacy.success) {
    return {
      isActive: legacy.data.isActive,
      logoUrl: null,
      fullCancellation: migrateLegacyStep(legacy.data.fullCancellation, FULL_TEXT),
      partialCancellation: migrateLegacyStep(legacy.data.partialCancellation, PARTIAL_TEXT),
    };
  }

  return DEFAULT_CANCELLATION_FLOW;
}

export function determineCancellationEmailKind(input: {
  orderTotalCents: number;
  totalRefundedCents: number;
  isDirectFullCancel?: boolean;
}): CancellationKind {
  if (input.isDirectFullCancel) return "full";
  if (input.orderTotalCents > 0 && input.totalRefundedCents >= input.orderTotalCents) {
    return "full";
  }
  return "partial";
}

export function cancellationIdempotencyKey(
  kind: CancellationKind,
  orderId: string,
  refundId?: string | null
): string {
  return refundId
    ? `order-cancel-${kind}:${orderId}:${refundId}`
    : `order-cancel-${kind}:${orderId}`;
}

export type CancelledItemSummary = {
  name: string;
  quantity: number;
};

export type CancellationEmailContext = {
  customerName: string;
  orderNumber: string;
  refundAmountCents: number | null;
  reason?: string | null;
  cancelledItems?: ReadonlyArray<CancelledItemSummary>;
  /** The language of the order; decides which translation is sent. */
  locale?: Locale;
  /** Where "view your order" links to, when the canvas has a button. */
  orderUrl?: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const ITEMS_HEADING: Record<Locale, string> = {
  nl: "Geannuleerde artikelen",
  en: "Cancelled items",
  fr: "Articles annulés",
};

const REFUND_LABEL: Record<Locale, string> = {
  nl: "Terugbetaling",
  en: "Refund",
  fr: "Remboursement",
};

export function renderCancellationEmail(
  config: CancellationFlowConfig,
  kind: CancellationKind,
  context: CancellationEmailContext
): { subject: string; html: string; text: string } | null {
  if (!config.isActive) return null;
  const step = kind === "full" ? config.fullCancellation : config.partialCancellation;
  if (!step.enabled) return null;

  const locale: Locale = context.locale ?? "nl";
  const content = step.locales[locale] ?? step.locales.nl;

  const formattedRefund =
    context.refundAmountCents !== null && context.refundAmountCents > 0
      ? formatPrice(context.refundAmountCents, locale)
      : formatPrice(0, locale);
  const trimmedReason = context.reason?.trim() ?? "";
  const reasonLine = trimmedReason ? ` ${reasonSentence(locale, trimmedReason)}` : "";
  const items = context.cancelledItems ?? [];
  const cancelledItemsText =
    items.length > 0 ? items.map((item) => `${item.quantity}x ${item.name}`).join(", ") : "";

  const tokens: Record<string, string> = {
    customerName: context.customerName.trim() || fallbackCustomerName(locale),
    orderNumber: context.orderNumber,
    refundAmount: formattedRefund,
    reason: trimmedReason,
    reasonLine,
    cancelledItems: cancelledItemsText,
  };

  const itemsHtml =
    items.length > 0
      ? `<div style="margin:18px 0;padding:14px 16px;background:#faf7f2;border:1px solid #e7dfd2;border-radius:8px;">
          <p style="margin:0 0 8px;font-weight:700;color:#2b2118;font-size:14px;">${escapeHtml(ITEMS_HEADING[locale])}</p>
          <ul style="margin:0;padding-left:18px;color:#3f3328;font-size:14px;line-height:1.6;">
            ${items
              .map(
                (item) =>
                  `<li>${escapeHtml(String(item.quantity))}x ${escapeHtml(item.name)}</li>`
              )
              .join("")}
          </ul>
        </div>`
      : "";

  const refundHtml =
    context.refundAmountCents !== null && context.refundAmountCents > 0
      ? `<p style="margin:0 0 16px;font-size:15px;color:#2b2118;"><strong>${escapeHtml(REFUND_LABEL[locale])}:</strong> ${escapeHtml(formattedRefund)}</p>`
      : "";

  const rendered = renderGenericFlowEmail({
    locale,
    content: {
      subject: content.subject,
      previewText: content.previewText || content.heading,
      heading: content.heading,
      body: content.body,
      buttonLabel: content.blockText[blockTextKey("button")] ?? "",
    },
    canvas: step.canvas,
    blockText: content.blockText,
    design: step.design,
    logoUrl: config.logoUrl,
    tokens,
    actionUrl: context.orderUrl ?? "",
    extraHtml: `${itemsHtml}${refundHtml}`,
    extraText: [
      ...(items.length > 0
        ? [`${ITEMS_HEADING[locale]}:`, ...items.map((item) => `- ${item.quantity}x ${item.name}`)]
        : []),
      ...(context.refundAmountCents !== null && context.refundAmountCents > 0
        ? [`${REFUND_LABEL[locale]}: ${formattedRefund}`]
        : []),
    ],
    footerText: DEFAULT_FOOTER[locale],
    textBlockKeys: CANCELLATION_TEXT_BLOCK_KEYS,
  });

  return { subject: rendered.subject, html: rendered.html, text: rendered.text };
}

function reasonSentence(locale: Locale, reason: string): string {
  if (locale === "en") return `Reason: ${reason}.`;
  if (locale === "fr") return `Motif : ${reason}.`;
  return `Reden: ${reason}.`;
}

function fallbackCustomerName(locale: Locale): string {
  if (locale === "en") return "customer";
  if (locale === "fr") return "client";
  return "klant";
}
