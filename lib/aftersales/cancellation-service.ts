import "server-only";

import { EmailDeliveryKind, type AdminUser } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isLocale } from "@/lib/i18n";
import { BASE_URL, orderConfirmation } from "@/lib/routes";
import { recordAudit } from "@/lib/admin-audit";
import { publicOrderNumber } from "@/lib/order-reference";
import { deliverTransactionalEmail } from "@/lib/transactional-email";
import {
  CANCELLATION_FLOW_SETTING_KEY,
  cancellationFlowConfigSchema,
  cancellationIdempotencyKey,
  parseCancellationFlowConfig,
  renderCancellationEmail,
  type CancellationFlowConfig,
  type CancellationKind,
  type CancelledItemSummary,
} from "@/lib/aftersales/cancellation-flow";

export async function loadCancellationFlowConfig(): Promise<{
  config: CancellationFlowConfig;
  updatedAt: Date | null;
}> {
  const row = await prisma.appSetting.findUnique({
    where: { key: CANCELLATION_FLOW_SETTING_KEY },
  });
  return {
    config: parseCancellationFlowConfig(row?.value),
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function saveCancellationFlowConfig(
  candidate: CancellationFlowConfig,
  admin: AdminUser
): Promise<{ config: CancellationFlowConfig; updatedAt: Date }> {
  const validated = cancellationFlowConfigSchema.parse(candidate);
  const serialized = JSON.stringify(validated);

  const saved = await prisma.$transaction(async (tx) => {
    const existing = await tx.appSetting.findUnique({
      where: { key: CANCELLATION_FLOW_SETTING_KEY },
    });
    const next = await tx.appSetting.upsert({
      where: { key: CANCELLATION_FLOW_SETTING_KEY },
      create: { key: CANCELLATION_FLOW_SETTING_KEY, value: serialized },
      update: { value: serialized },
    });
    await recordAudit(
      tx,
      admin,
      "AftersalesCancellationFlow",
      CANCELLATION_FLOW_SETTING_KEY,
      existing ? "UPDATE" : "CREATE",
      existing ? parseCancellationFlowConfig(existing.value) : null,
      validated
    );
    return next;
  });

  return { config: validated, updatedAt: saved.updatedAt };
}

export type CancellationEmailDispatchResult = {
  status: "sent" | "disabled" | "duplicate" | "pending" | "failed" | "skipped_test";
};

export async function sendOrderCancellationEmail(input: {
  kind: CancellationKind;
  order: {
    id: string;
    orderNumber: string | null;
    contactName: string;
    contactEmail: string;
    isTest: boolean;
    /** Decides which translation of the mail is sent. */
    locale: string;
  };
  refundId?: string | null;
  refundAmountCents: number | null;
  reason?: string | null;
  cancelledItems?: ReadonlyArray<CancelledItemSummary>;
}): Promise<CancellationEmailDispatchResult> {
  if (input.order.isTest) {
    return { status: "skipped_test" };
  }

  try {
    const { config } = await loadCancellationFlowConfig();
    const locale = isLocale(input.order.locale) ? input.order.locale : "nl";
    const rendered = renderCancellationEmail(config, input.kind, {
      customerName: input.order.contactName,
      orderNumber: publicOrderNumber(input.order),
      refundAmountCents: input.refundAmountCents,
      reason: input.reason,
      cancelledItems: input.cancelledItems,
      locale,
      orderUrl: `${BASE_URL}${orderConfirmation(locale, input.order.id)}`,
    });
    if (!rendered) {
      return { status: "disabled" };
    }

    const result = await deliverTransactionalEmail({
      idempotencyKey: cancellationIdempotencyKey(input.kind, input.order.id, input.refundId),
      kind: EmailDeliveryKind.MANUAL_MESSAGE,
      recipientEmail: input.order.contactEmail,
      recipientName: input.order.contactName,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      orderId: input.order.id,
    });

    if (result.status === "accepted") return { status: "sent" };
    if (result.status === "duplicate") return { status: "duplicate" };
    if (result.status === "pending") return { status: "pending" };
    return { status: "failed" };
  } catch (error) {
    console.error("Failed to send automatic order cancellation email", {
      orderId: input.order.id,
      kind: input.kind,
      refundId: input.refundId ?? null,
      error,
    });
    return { status: "failed" };
  }
}
