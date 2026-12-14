import { z } from "zod";
import { formatPrice } from "@/lib/format";

export const CANCELLATION_FLOW_SETTING_KEY = "aftersales.cancellation_flow.v1";

export const cancellationStepSchema = z
  .object({
    enabled: z.boolean(),
    subject: z.string().trim().min(1, "Onderwerp is verplicht").max(200),
    heading: z.string().trim().min(1, "Koptekst is verplicht").max(200),
    intro: z.string().trim().min(1, "Introductie is verplicht").max(1000),
    body: z.string().trim().min(1, "Berichttekst is verplicht").max(4000),
    footer: z.string().trim().max(1000).default(""),
  })
  .strict();

export const cancellationFlowConfigSchema = z
  .object({
    isActive: z.boolean(),
    fullCancellation: cancellationStepSchema,
    partialCancellation: cancellationStepSchema,
  })
  .strict();

export type CancellationStepConfig = z.infer<typeof cancellationStepSchema>;
export type CancellationFlowConfig = z.infer<typeof cancellationFlowConfigSchema>;
export type CancellationKind = "full" | "partial";

export const DEFAULT_CANCELLATION_FLOW: CancellationFlowConfig = {
  isActive: true,
  fullCancellation: {
    enabled: true,
    subject: "Bestelling {{orderNumber}} is geannuleerd — De Notenman",
    heading: "Je bestelling is geannuleerd",
    intro: "Beste {{customerName}}, we bevestigen dat bestelling {{orderNumber}} is geannuleerd.",
    body: "Als je al hebt betaald, storten we het bedrag van {{refundAmount}} binnen enkele werkdagen terug via dezelfde betaalmethode.{{reasonLine}}",
    footer: "Vragen over je bestelling? Beantwoord deze e-mail, dan helpen we je direct.",
  },
  partialCancellation: {
    enabled: true,
    subject: "Deel van bestelling {{orderNumber}} geannuleerd — De Notenman",
    heading: "Een deel van je bestelling is geannuleerd",
    intro: "Beste {{customerName}}, een deel van bestelling {{orderNumber}} is geannuleerd.",
    body: "Het bedrag van {{refundAmount}} wordt automatisch teruggestort via dezelfde betaalmethode. De overige artikelen van je bestelling blijven gewoon staan.{{reasonLine}}",
    footer: "Vragen over je bestelling? Beantwoord deze e-mail, dan helpen we je direct.",
  },
};

export function parseCancellationFlowConfig(raw: string | null | undefined): CancellationFlowConfig {
  if (!raw?.trim()) return DEFAULT_CANCELLATION_FLOW;
  try {
    const parsed = cancellationFlowConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_CANCELLATION_FLOW;
  } catch {
    return DEFAULT_CANCELLATION_FLOW;
  }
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
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function substituteTokens(template: string, tokens: Record<string, string>): string {
  let output = template;
  for (const [key, value] of Object.entries(tokens)) {
    output = output.replaceAll(`{{${key}}}`, value);
  }
  return output;
}

export function renderCancellationEmail(
  config: CancellationFlowConfig,
  kind: CancellationKind,
  context: CancellationEmailContext
): { subject: string; html: string; text: string } | null {
  if (!config.isActive) return null;
  const step = kind === "full" ? config.fullCancellation : config.partialCancellation;
  if (!step.enabled) return null;

  const formattedRefund =
    context.refundAmountCents !== null && context.refundAmountCents > 0
      ? formatPrice(context.refundAmountCents, "nl")
      : "€ 0,00";
  const trimmedReason = context.reason?.trim() ?? "";
  const reasonLine = trimmedReason ? ` Reden: ${trimmedReason}.` : "";
  const items = context.cancelledItems ?? [];
  const cancelledItemsText =
    items.length > 0 ? items.map((item) => `${item.quantity}x ${item.name}`).join(", ") : "";

  const tokens: Record<string, string> = {
    customerName: context.customerName.trim() || "klant",
    orderNumber: context.orderNumber,
    refundAmount: formattedRefund,
    reason: trimmedReason,
    reasonLine,
    cancelledItems: cancelledItemsText,
  };

  const subject = substituteTokens(step.subject, tokens).trim();
  const heading = substituteTokens(step.heading, tokens).trim();
  const intro = substituteTokens(step.intro, tokens).trim();
  const body = substituteTokens(step.body, tokens).trim();
  const footer = substituteTokens(step.footer, tokens).trim();

  const itemsHtml =
    items.length > 0
      ? `<div style="margin:18px 0;padding:14px 16px;background:#faf7f2;border:1px solid #e7dfd2;border-radius:8px;">
          <p style="margin:0 0 8px;font-weight:700;color:#2b2118;font-size:14px;">Geannuleerde artikelen</p>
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
      ? `<p style="margin:0 0 16px;font-size:15px;color:#2b2118;"><strong>Terugbetaling:</strong> ${escapeHtml(formattedRefund)}</p>`
      : "";

  const html = `<!doctype html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#f7f4ee;font-family:Arial,Helvetica,sans-serif;color:#2b2118;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e7dfd2;border-radius:12px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8a6d3b;font-weight:700;">De Notenman</p>
    <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#2b2118;">${escapeHtml(heading)}</h1>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#3f3328;">${escapeHtml(intro)}</p>
    ${itemsHtml}
    ${refundHtml}
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#3f3328;">${escapeHtml(body)}</p>
    ${footer ? `<hr style="border:none;border-top:1px solid #e7dfd2;margin:20px 0;" /><p style="margin:0;font-size:13px;line-height:1.5;color:#6e6256;">${escapeHtml(footer)}</p>` : ""}
  </div>
</body>
</html>`;

  const textParts = [
    heading,
    "",
    intro,
    ...(items.length > 0
      ? ["", "Geannuleerde artikelen:", ...items.map((item) => `- ${item.quantity}x ${item.name}`)]
      : []),
    ...(context.refundAmountCents !== null && context.refundAmountCents > 0
      ? ["", `Terugbetaling: ${formattedRefund}`]
      : []),
    "",
    body,
    ...(footer ? ["", footer] : []),
  ];

  return {
    subject,
    html,
    text: textParts.join("\n"),
  };
}
