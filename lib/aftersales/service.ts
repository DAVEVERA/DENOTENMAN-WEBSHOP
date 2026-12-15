import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { REVIEW_URL_SETTING_KEY, reviewActionUrlOverrideFor } from "@/lib/review-requests";
import { aftersalesEmailDeliveryKind } from "@/lib/aftersales/email-kind";
import {
  parseAftersalesContent,
  PARTICULIER_TRIGGERS,
  type AftersalesStepContent,
  type AftersalesTriggerValue,
} from "@/lib/aftersales/schema";
import { isNonRetryableProviderErrorCode } from "@/lib/aftersales/provider";
import { renderAftersalesEmail } from "@/lib/aftersales/template";
import {
  deliverTransactionalEmail,
  retryTransactionalEmail,
  type TransactionalEmailResult,
} from "@/lib/transactional-email";
import { isAftersalesSchemaUnavailable } from "@/lib/aftersales/database";
import type { OrderAftersalesTrigger } from "@/lib/aftersales/events";

// Business triggers have no seeded fallback step yet: the business flow row
// is auto-created empty (see lib/aftersales/defaults.ts) and only ever
// relies on its own enabled steps, never a hardcoded fallback template.
const FALLBACK_STEP_IDS: Partial<Record<OrderAftersalesTrigger, string>> = {
  ORDER_PAID: "order-paid-email",
  ORDER_FULFILLED: "order-fulfilled-email",
};

const MAX_DELIVERY_ATTEMPTS = 5;

export { aftersalesEmailDeliveryKind };

function flowTypeForTrigger(trigger: AftersalesTriggerValue): "PARTICULIER" | "ZAKELIJK" {
  return (PARTICULIER_TRIGGERS as readonly string[]).includes(trigger) ? "PARTICULIER" : "ZAKELIJK";
}

export type PreparedAftersalesEvent = {
  stepId: string;
  usesFallback: boolean;
};

export type QueueAftersalesResult =
  | { status: "queued"; deliveryId: string }
  | { status: "duplicate"; deliveryId: string };

export type DispatchAftersalesResult =
  | { status: "disabled" | "no-step" | "duplicate" }
  | { status: "sent"; deliveryId: string; provider: string }
  | { status: "failed"; deliveryId: string; error: string };

/**
 * Resolve the configured step before the order transaction starts. When an
 * active flow has no enabled step, use the seeded default template as the
 * safe fallback instead of silently dropping the transactional event.
 */
export async function prepareAftersalesEvent(
  trigger: OrderAftersalesTrigger
): Promise<PreparedAftersalesEvent | null> {
  try {
    const activeFlow = await prisma.aftersalesFlow.findFirst({
      where: { isActive: true, flowType: flowTypeForTrigger(trigger) },
      orderBy: { updatedAt: "desc" },
      include: {
        steps: {
          where: { trigger, enabled: true, delayMinutes: 0 },
          orderBy: { position: "asc" },
          take: 1,
        },
      },
    });
    const activeStep = activeFlow?.steps[0];
    if (activeStep) return { stepId: activeStep.id, usesFallback: false };

    const fallbackStepId = FALLBACK_STEP_IDS[trigger];
    if (!fallbackStepId) return null;

    const fallback = await prisma.aftersalesStep.findUnique({
      where: { id: fallbackStepId },
      select: { id: true },
    });
    return fallback ? { stepId: fallback.id, usesFallback: true } : null;
  } catch (error) {
    if (isAftersalesSchemaUnavailable(error)) return null;
    throw error;
  }
}

/**
 * Must be called from the same transaction that changes the order status.
 * This is the durable outbox write: either both records commit, or neither
 * does, so a process crash cannot lose the e-mail event.
 */
export async function queueAftersalesEvent(
  transaction: Prisma.TransactionClient,
  orderId: string,
  trigger: OrderAftersalesTrigger,
  prepared: PreparedAftersalesEvent
): Promise<QueueAftersalesResult> {
  try {
    const delivery = await transaction.aftersalesDelivery.create({
      data: {
        orderId,
        stepId: prepared.stepId,
        trigger,
        status: "PENDING",
        errorMessage: prepared.usesFallback ? "SYSTEM_FALLBACK_TEMPLATE" : null,
      },
      select: { id: true },
    });
    return { status: "queued", deliveryId: delivery.id };
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
      throw error;
    }
    const existing = await transaction.aftersalesDelivery.findFirstOrThrow({
      where: { orderId, stepId: prepared.stepId, trigger },
      select: { id: true },
    });
    return { status: "duplicate", deliveryId: existing.id };
  }
}

async function markDeliverySent(
  deliveryId: string,
  provider: string,
  providerMessageId: string | null
): Promise<DispatchAftersalesResult> {
  await prisma.aftersalesDelivery.update({
    where: { id: deliveryId },
    data: {
      status: "SENT",
      provider,
      providerMessageId,
      sentAt: new Date(),
      errorMessage: null,
    },
  });
  return { status: "sent", deliveryId, provider };
}

async function markDeliveryFailed(
  deliveryId: string,
  error: string
): Promise<DispatchAftersalesResult> {
  await prisma.aftersalesDelivery.update({
    where: { id: deliveryId },
    data: { status: "FAILED", errorMessage: error.slice(0, 1000) },
  });
  return { status: "failed", deliveryId, error };
}

async function interpretTransactionalResult(
  deliveryId: string,
  result: TransactionalEmailResult
): Promise<DispatchAftersalesResult> {
  if (result.status === "accepted") {
    return markDeliverySent(deliveryId, result.provider, result.providerMessageId);
  }
  if (result.status === "failed") {
    return markDeliveryFailed(deliveryId, `${result.code}: ${result.error}`);
  }

  if (result.deliveryStatus === "ACCEPTED") {
    const log = await prisma.emailDeliveryLog.findUnique({
      where: { id: result.logId },
      select: { provider: true, providerMessageId: true },
    });
    return markDeliverySent(
      deliveryId,
      log?.provider ?? "UNKNOWN",
      log?.providerMessageId ?? null
    );
  }
  if (result.deliveryStatus === "FAILED") {
    const log = await prisma.emailDeliveryLog.findUnique({
      where: { id: result.logId },
      select: { errorCode: true, errorMessage: true },
    });
    const message = [log?.errorCode, log?.errorMessage].filter(Boolean).join(": ");
    return markDeliveryFailed(deliveryId, message || "Transactionele e-mail is mislukt");
  }

  // Another request already owns this idempotency key and is still sending.
  return { status: "duplicate" };
}

export async function processAftersalesDelivery(
  deliveryId: string
): Promise<DispatchAftersalesResult> {
  const delivery = await prisma.aftersalesDelivery.findUnique({
    where: { id: deliveryId },
    include: {
      step: { include: { flow: { select: { logoUrl: true } } } },
      order: { include: { items: true, businessOrderList: { include: { businessAccount: true } } } },
    },
  });
  if (!delivery) throw new Error(`Aftersales-opdracht ${deliveryId} bestaat niet`);
  if (delivery.status === "SENT" || delivery.status === "SKIPPED") {
    return { status: "duplicate" };
  }
  if (delivery.attempts >= MAX_DELIVERY_ATTEMPTS) {
    return {
      status: "failed",
      deliveryId,
      error: `Maximaal ${MAX_DELIVERY_ATTEMPTS} verzendpogingen bereikt`,
    };
  }

  await prisma.aftersalesDelivery.update({
    where: { id: delivery.id },
    data: { status: "PENDING", attempts: { increment: 1 }, errorMessage: null },
  });

  try {
    const stepContent = parseAftersalesContent(delivery.step.content);
    const locale =
      delivery.order.locale === "en" || delivery.order.locale === "fr"
        ? delivery.order.locale
        : "nl";
    // The review mail is the one flow mail whose links leave the shop; every
    // other trigger keeps the destination the renderer works out itself.
    const actionUrlOverride = reviewActionUrlOverrideFor(
      delivery.trigger,
      delivery.trigger === "REVIEW_REQUEST" ? await getSetting(REVIEW_URL_SETTING_KEY) : null
    );
    const rendered = renderAftersalesEmail(
      delivery.order,
      delivery.trigger,
      stepContent.locales[locale],
      stepContent.canvas,
      stepContent.locales[locale].blockText,
      stepContent.design,
      delivery.step.flow.logoUrl,
      actionUrlOverride
    );
    const idempotencyKey = `aftersales-${delivery.id}`;
    const existingLog = await prisma.emailDeliveryLog.findUnique({
      where: { idempotencyKey },
      select: { id: true, status: true, errorCode: true, errorMessage: true },
    });
    if (
      existingLog &&
      (existingLog.status === "REJECTED" ||
        existingLog.status === "SUPPRESSED" ||
        existingLog.status === "BOUNCED" ||
        (existingLog.status === "FAILED" && isNonRetryableProviderErrorCode(existingLog.errorCode)))
    ) {
      return markDeliveryFailed(
        delivery.id,
        existingLog.errorMessage ||
          `${existingLog.errorCode ?? existingLog.status}: E-mail geweigerd door provider; automatische retry gestopt.`
      );
    }
    const result = existingLog?.status === "FAILED"
      ? await retryTransactionalEmail(existingLog.id)
      : await deliverTransactionalEmail({
          idempotencyKey,
          kind: aftersalesEmailDeliveryKind(delivery.trigger),
          recipientEmail: delivery.order.contactEmail,
          recipientName: delivery.order.contactName,
          orderId: delivery.orderId,
          trigger: delivery.trigger,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
    return await interpretTransactionalResult(delivery.id, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Onbekende verzendfout";
    console.error("Aftersales mail failed", {
      orderId: delivery.orderId,
      trigger: delivery.trigger,
      deliveryId: delivery.id,
      error,
    });
    return markDeliveryFailed(delivery.id, message);
  }
}

/**
 * Fetches the enabled step content for a trigger that has no Order to
 * queue through the durable outbox (back-in-stock, business emails, admin
 * notifications). Returns null when the schema isn't installed yet, no
 * active flow exists. An explicitly disabled step is returned separately:
 * it must never fall through to the hardcoded copy. Missing configuration
 * keeps the pre-existing fallback, exactly like the
 * order-based flow already falls back when its schema is missing.
 */
export async function getEnabledGenericStepContent(
  trigger: Exclude<AftersalesTriggerValue, OrderAftersalesTrigger>
): Promise<{ disabled: true } | { disabled: false; content: AftersalesStepContent; logoUrl: string | null } | null> {
  try {
    const activeFlow = await prisma.aftersalesFlow.findFirst({
      where: { isActive: true, flowType: flowTypeForTrigger(trigger) },
      orderBy: { updatedAt: "desc" },
      select: {
        logoUrl: true,
        steps: {
          where: { trigger },
          orderBy: { position: "asc" },
          take: 1,
          select: { enabled: true, content: true },
        },
      },
    });
    const step = activeFlow?.steps[0];
    if (!step) return null;
    if (!step.enabled) return { disabled: true };
    return { disabled: false, content: parseAftersalesContent(step.content), logoUrl: activeFlow!.logoUrl };
  } catch (error) {
    if (isAftersalesSchemaUnavailable(error)) return null;
    throw error;
  }
}

export async function processPendingAftersalesForOrder(
  orderId: string
): Promise<DispatchAftersalesResult[]> {
  let deliveries;
  try {
    deliveries = await prisma.aftersalesDelivery.findMany({
      where: {
        orderId,
        status: { in: ["PENDING", "FAILED"] },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
  } catch (error) {
    if (isAftersalesSchemaUnavailable(error)) return [];
    throw error;
  }

  const results: DispatchAftersalesResult[] = [];
  for (const delivery of deliveries) {
    results.push(await processAftersalesDelivery(delivery.id));
  }
  return results;
}

export async function dispatchAftersalesEvent(
  orderId: string,
  trigger: OrderAftersalesTrigger
): Promise<DispatchAftersalesResult> {
  const prepared = await prepareAftersalesEvent(trigger);
  if (!prepared) return { status: "disabled" };

  const queued = await prisma.$transaction((transaction) =>
    queueAftersalesEvent(transaction, orderId, trigger, prepared)
  );
  return processAftersalesDelivery(queued.deliveryId);
}

/** Keep AftersalesDelivery aligned when an administrator retries a log entry. */
export async function reconcileAftersalesDeliveryForEmailLog(
  logId: string
): Promise<void> {
  const log = await prisma.emailDeliveryLog.findUnique({
    where: { id: logId },
    select: {
      idempotencyKey: true,
      status: true,
      provider: true,
      providerMessageId: true,
      acceptedAt: true,
      errorCode: true,
      errorMessage: true,
    },
  });
  if (!log?.idempotencyKey.startsWith("aftersales-")) return;

  const deliveryId = log.idempotencyKey.slice("aftersales-".length);
  const logStatus = String(log.status);
  const deliveryStatus =
    logStatus === "ACCEPTED" || logStatus === "DELIVERED"
      ? "SENT"
      : logStatus === "PENDING"
        ? "PENDING"
        : "FAILED";
  try {
    await prisma.aftersalesDelivery.updateMany({
      where: { id: deliveryId },
      data: {
        status: deliveryStatus,
        provider: log.provider,
        providerMessageId: log.providerMessageId,
        sentAt: deliveryStatus === "SENT" ? log.acceptedAt ?? new Date() : null,
        errorMessage:
          deliveryStatus === "FAILED"
            ? [log.errorCode, log.errorMessage].filter(Boolean).join(": ").slice(0, 1000)
            : null,
      },
    });
  } catch (error) {
    if (isAftersalesSchemaUnavailable(error)) return;
    throw error;
  }
}
