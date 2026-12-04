import "server-only";

import { createElement } from "react";
import { render } from "react-email";
import type { BusinessAccount, BusinessEventType, Invoice, Order, OrderItem, Prisma } from "@prisma/client";
import { EmailDeliveryKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateVat } from "@/lib/business-vat";
import { formatPrice } from "@/lib/format";
import { BASE_URL } from "@/lib/routes";
import { renderInvoicePdfBase64 } from "@/lib/business-invoice-pdf";
import { recordBusinessEvent } from "@/lib/business-portal";
import {
  deliverTransactionalEmail,
  normalizeRecipientEmail,
  retryTransactionalEmail,
  type TransactionalEmailResult,
} from "@/lib/transactional-email";
import { merchantOrderNotificationRecipient } from "@/lib/merchant-order-notification";
import { BusinessInvoiceEmail } from "@/emails/BusinessInvoiceEmail";
import { getBusinessLifecycleEmailContent, substituteBusinessLifecycleTokens } from "@/lib/business-lifecycle-email-content";
import { createBusinessInvoiceDownloadUrl } from "@/lib/business-invoice-download";
import { formatAmsterdamDate } from "@/lib/amsterdam-calendar";

const REVERSE_CHARGE_NOTE =
  "BTW verlegd naar de afnemer (intracommunautaire levering, art. 138 Btw-richtlijn / art. 39bis Belgisch Btw-Wetboek).";

/**
 * Invoice numbers are {countryCode}{counter}, e.g. NL0031 or BE0032 - each
 * country has its own running counter (not shared, not year-scoped) so an
 * admin export can filter invoices by country from the number alone.
 */
async function nextInvoiceNumber(tx: Prisma.TransactionClient, countryCode: string): Promise<string> {
  const counter = await tx.invoiceCounter.upsert({
    where: { countryCode },
    create: { countryCode, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
  });
  return `${countryCode}${String(counter.lastNumber).padStart(4, "0")}`;
}

/**
 * Generates (or returns the existing) invoice for a paid business order.
 * The VAT rate/regime are copied from the account at this exact moment and
 * frozen on the Invoice row — a later change to the account's BTW settings
 * must never retroactively alter an already-issued invoice.
 */
export async function generateInvoiceForOrder(
  order: Order & { items: OrderItem[] },
  businessAccount: BusinessAccount
) {
  const existing = await prisma.invoice.findUnique({ where: { orderId: order.id } });
  if (existing) return existing;

  const vatRatePercent = Number(businessAccount.vatRatePercent);
  const { vatAmountCents, totalCents } = calculateVat(order.subtotalCents, vatRatePercent);
  const vatNote = businessAccount.vatRegime === "REVERSE_CHARGE" ? REVERSE_CHARGE_NOTE : null;
  const createdAt = new Date();

  // Renders a PDF (headless-browser launch + render) inside the transaction,
  // so the default 5000ms interactive-transaction timeout must be raised —
  // a cold instance's browser launch alone can take longer than that,
  // otherwise Prisma closes the transaction before tx.invoice.create() runs
  // (P2028) even though the render itself succeeded.
  return prisma.$transaction(async (tx) => {
    const alreadyCreated = await tx.invoice.findUnique({ where: { orderId: order.id } });
    if (alreadyCreated) return alreadyCreated;

    const invoiceNumber = await nextInvoiceNumber(tx, businessAccount.country);
    const pdfBase64 = await renderInvoicePdfBase64({
      invoiceNumber,
      createdAt,
      companyName: businessAccount.companyName,
      contactName: businessAccount.contactName,
      email: businessAccount.email,
      kvkNumber: businessAccount.kvkNumber,
      vatNumber: businessAccount.vatNumber,
      country: businessAccount.country,
      billingStreet: businessAccount.billingStreet,
      billingHouseNumber: businessAccount.billingHouseNumber,
      billingPostalCode: businessAccount.billingPostalCode,
      billingCity: businessAccount.billingCity,
      billingCountry: businessAccount.billingCountry,
      items: order.items.map((item) => ({
        productName: item.productName,
        variantLabel: item.variantLabel || null,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
      })),
      subtotalCents: order.subtotalCents,
      vatRatePercent,
      vatAmountCents,
      totalCents,
      paidCents: order.totalCents,
      vatNote,
    });

    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        orderId: order.id,
        businessAccountId: businessAccount.id,
        subtotalCents: order.subtotalCents,
        vatRatePercent,
        vatRegime: businessAccount.vatRegime,
        vatAmountCents,
        totalCents,
        invoiceNote: vatNote,
        pdfBase64,
        peppolStatus: businessAccount.country === "BE" ? "PENDING" : "NOT_APPLICABLE",
      },
    });

    await recordBusinessEvent(tx, {
      businessAccountId: businessAccount.id,
      type: "INVOICE_GENERATED",
      actorType: "SYSTEM",
      actorName: "Systeem",
      summary: `Factuur ${invoiceNumber} aangemaakt`,
    });

    return invoice;
  }, { timeout: 20000 });
}

/**
 * Re-renders an already-issued invoice's PDF against the current published
 * template, without touching any of its fiscal facts (invoice number,
 * amounts, VAT regime/rate/note all stay exactly as issued) — only the
 * `pdfBase64` presentation is replaced. For repairing invoices whose PDF
 * predates a template fix (e.g. missing seller KVK/BTW or logo); never for
 * correcting amounts, which would require a credit note, not a re-render.
 */
export async function regenerateInvoicePdf(invoiceId: string): Promise<Invoice> {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { order: { include: { items: true } }, businessAccount: true },
  });

  const pdfBase64 = await renderInvoicePdfBase64({
    invoiceNumber: invoice.invoiceNumber,
    createdAt: invoice.createdAt,
    companyName: invoice.businessAccount.companyName,
    contactName: invoice.businessAccount.contactName,
    email: invoice.businessAccount.email,
    kvkNumber: invoice.businessAccount.kvkNumber,
    vatNumber: invoice.businessAccount.vatNumber,
    country: invoice.businessAccount.country,
    billingStreet: invoice.businessAccount.billingStreet,
    billingHouseNumber: invoice.businessAccount.billingHouseNumber,
    billingPostalCode: invoice.businessAccount.billingPostalCode,
    billingCity: invoice.businessAccount.billingCity,
    billingCountry: invoice.businessAccount.billingCountry,
    items: invoice.order.items.map((item) => ({
      productName: item.productName,
      variantLabel: item.variantLabel || null,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
    })),
    subtotalCents: invoice.subtotalCents,
    vatRatePercent: Number(invoice.vatRatePercent),
    vatAmountCents: invoice.vatAmountCents,
    totalCents: invoice.totalCents,
    paidCents: invoice.order.totalCents,
    vatNote: invoice.invoiceNote,
  });

  return prisma.invoice.update({ where: { id: invoiceId }, data: { pdfBase64 } });
}

/**
 * Renders a not-yet-paid preview of an invoice for a business order list,
 * before checkout/payment — same template and layout as a real invoice
 * (marked "OPENSTAAND" instead of "BETAALD"), for the customer to arrange
 * payment against. Nothing is persisted: no Invoice row is created and the
 * real invoice-number counter is never touched — "CONCEPT" stands in for a
 * real invoice number, which is only ever issued once payment lands.
 */
export async function renderConceptInvoicePdfBase64(orderListId: string): Promise<string> {
  const orderList = await prisma.businessOrderList.findUniqueOrThrow({
    where: { id: orderListId },
    include: { items: true, businessAccount: true },
  });

  const unpriced = orderList.items.some((item) => item.unitPriceCents == null);
  if (unpriced) {
    throw new Error("Niet alle regels hebben een prijs; concept-factuur kan niet worden gemaakt.");
  }

  const subtotalCents = orderList.items.reduce((sum, item) => sum + item.unitPriceCents! * item.quantity, 0);
  const businessAccount = orderList.businessAccount;
  const { vatAmountCents, totalCents } = calculateVat(subtotalCents, Number(businessAccount.vatRatePercent));
  const vatNote = businessAccount.vatRegime === "REVERSE_CHARGE" ? REVERSE_CHARGE_NOTE : null;

  return renderInvoicePdfBase64({
    invoiceNumber: "CONCEPT",
    createdAt: new Date(),
    companyName: businessAccount.companyName,
    contactName: businessAccount.contactName,
    email: businessAccount.email,
    kvkNumber: businessAccount.kvkNumber,
    vatNumber: businessAccount.vatNumber,
    country: businessAccount.country,
    billingStreet: businessAccount.billingStreet,
    billingHouseNumber: businessAccount.billingHouseNumber,
    billingPostalCode: businessAccount.billingPostalCode,
    billingCity: businessAccount.billingCity,
    billingCountry: businessAccount.billingCountry,
    items: orderList.items.map((item) => ({
      productName: item.productName,
      variantLabel: item.variantLabel || null,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents!,
    })),
    subtotalCents,
    vatRatePercent: Number(businessAccount.vatRatePercent),
    vatAmountCents,
    totalCents,
    paidCents: 0,
    vatNote,
  });
}

function acceptedOrPending(result: Awaited<ReturnType<typeof deliverTransactionalEmail>>): boolean {
  if (result.status === "accepted" || result.status === "pending") return true;
  return result.status === "duplicate" && result.deliveryStatus !== "FAILED";
}

async function sendInvoiceEmailTo(
  invoice: Invoice,
  recipientEmail: string,
  recipientName: string,
  companyName: string,
  downloadUrl: string
): Promise<TransactionalEmailResult> {
  const vatLabel = invoice.vatRegime === "REVERSE_CHARGE" ? "BTW verlegd" : `BTW (${Number(invoice.vatRatePercent)}%)`;
  const invoiceDate = formatAmsterdamDate(invoice.createdAt);
  const tokens = { invoiceNumber: invoice.invoiceNumber, recipientName, companyName };
  const content = await getBusinessLifecycleEmailContent("INVOICE");
  const subject = substituteBusinessLifecycleTokens(content.subject, tokens);
  const heading = substituteBusinessLifecycleTokens(content.heading, tokens);
  const bodyText = substituteBusinessLifecycleTokens(content.bodyText, tokens);
  const html = await render(createElement(BusinessInvoiceEmail, {
    preview: `Factuur ${invoice.invoiceNumber} van De Notenman`,
    recipientName,
    companyName,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate,
    subtotal: formatPrice(invoice.subtotalCents, "nl"),
    vatLabel,
    vatAmount: formatPrice(invoice.vatAmountCents, "nl"),
    total: formatPrice(invoice.totalCents, "nl"),
    downloadUrl,
    heading,
    bodyText,
    buttonLabel: content.buttonLabel,
  }));
  const text = [
    `Factuur ${invoice.invoiceNumber}`,
    `Factuurdatum: ${invoiceDate}`,
    `Subtotaal (excl. BTW): ${formatPrice(invoice.subtotalCents, "nl")}`,
    `${vatLabel}: ${formatPrice(invoice.vatAmountCents, "nl")}`,
    `Totaal: ${formatPrice(invoice.totalCents, "nl")}`,
    "",
    `Download: ${downloadUrl}`,
  ].join("\n");

  return deliverTransactionalEmail({
    idempotencyKey: businessInvoiceIdempotencyKey(invoice.id, recipientEmail),
    kind: EmailDeliveryKind.BUSINESS_INVOICE,
    recipientEmail,
    recipientName,
    orderId: invoice.orderId,
    trigger: "ORDER_PAID",
    subject,
    html,
    text,
  });
}

function businessInvoiceIdempotencyKey(invoiceId: string, recipientEmail: string): string {
  return `business-invoice:${invoiceId}:${normalizeRecipientEmail(recipientEmail)}`;
}

/**
 * Describes why one send leg did not land, for an admin-facing timeline entry.
 * A leg "did not land" when the promise rejected (e.g. the stored address
 * failed validation before anything was logged) or the provider returned a
 * non-accepted status (a bounce/suppression/rejection on that one recipient).
 */
function legFailureReason(settled: PromiseSettledResult<TransactionalEmailResult>): string | null {
  if (settled.status === "rejected") {
    return settled.reason instanceof Error ? settled.reason.message : String(settled.reason);
  }
  const result = settled.value;
  if (acceptedOrPending(result)) return null;
  if (result.status === "failed") return `${result.code}: ${result.error}`;
  return `provider gaf status "${result.status}"`;
}

/**
 * During a reader-first rollout the freshly-deployed revision runs with
 * RELEASE_EXPANDED_ENUM_WRITES unset/false: it knows the new INVOICE_SEND_FAILED
 * value but must not persist it yet, because the still-serving (and
 * rollback-target) revision cannot deserialize it. Until the flag flips to
 * "true" we record the pre-existing INVOICE_GENERATION_FAILED instead - the
 * event's summary already states it is a send failure, so the timeline stays
 * readable and accurate in both windows. See DATABASE-ENVIRONMENTS.md.
 */
function invoiceSendFailedEventType(): BusinessEventType {
  return process.env.RELEASE_EXPANDED_ENUM_WRITES === "true"
    ? "INVOICE_SEND_FAILED"
    : "INVOICE_GENERATION_FAILED";
}

/** Emails the same invoice PDF to both the business customer and Fedor. */
export async function generateAndSendBusinessInvoice(
  order: Order & { items: OrderItem[] },
  businessOrderListId: string
): Promise<void> {
  const orderList = await prisma.businessOrderList.findUniqueOrThrow({
    where: { id: businessOrderListId },
    include: { businessAccount: true },
  });
  const businessAccount = orderList.businessAccount;
  const invoice = await generateInvoiceForOrder(order, businessAccount);

  const customerDownloadUrl = createBusinessInvoiceDownloadUrl(order.id);
  const merchantDownloadUrl = `${BASE_URL}/api/admin/business-accounts/${businessAccount.id}/invoices/${invoice.id}`;

  const [customerLeg, fedorLeg] = await Promise.allSettled([
    sendInvoiceEmailTo(invoice, businessAccount.email, businessAccount.contactName, businessAccount.companyName, customerDownloadUrl),
    sendInvoiceEmailTo(invoice, merchantOrderNotificationRecipient(), "Fedor", businessAccount.companyName, merchantDownloadUrl),
  ]);
  const customerFailure = legFailureReason(customerLeg);
  const fedorFailure = legFailureReason(fedorLeg);
  const customerAccepted = customerFailure === null;
  if (fedorFailure !== null) {
    console.error(`Business invoice ${invoice.invoiceNumber} copy to Fedor was not accepted: ${fedorFailure}`);
  }

  // The customer leg is the one that matters, and it is the one that quietly
  // failed before: Fedor's address is on the sender's own domain and almost
  // always delivers, while the customer's external address is where a
  // bounce/suppression bites. So record what actually happened - never an
  // unconditional "verstuurd naar klant en Fedor". A failed customer copy is
  // NOT thrown: a Mollie webhook retry cannot fix a bounced address, and the
  // invoice is already issued. It is surfaced here, in the timeline, and is
  // recoverable on its own via resendBusinessInvoiceToCustomer.
  await prisma.$transaction(async (tx) => {
    if (customerAccepted) {
      await recordBusinessEvent(tx, {
        businessAccountId: businessAccount.id,
        type: "INVOICE_SENT",
        actorType: "SYSTEM",
        actorName: "Systeem",
        summary: fedorFailure === null
          ? `Factuur ${invoice.invoiceNumber} verstuurd naar klant en Fedor`
          : `Factuur ${invoice.invoiceNumber} verstuurd naar klant; interne kopie naar Fedor niet geaccepteerd`,
      });
    } else {
      await recordBusinessEvent(tx, {
        businessAccountId: businessAccount.id,
        type: invoiceSendFailedEventType(),
        actorType: "SYSTEM",
        actorName: "Systeem",
        summary: `Factuur ${invoice.invoiceNumber} kon NIET naar de klant (${businessAccount.email}) worden verstuurd: ${customerFailure}. Verstuur opnieuw via de bestelling of het Maillogboek.`,
      });
    }
  });
}

/**
 * Re-sends ONLY the customer's copy of an already-issued invoice - Fedor's
 * internal copy is untouched. Reuses the existing delivery log: a leg that
 * failed before is retried in place (so a transient provider error clears),
 * while a copy already accepted is reported as such instead of sent twice. If
 * the admin first corrected a wrong address on the account, the new address
 * yields a fresh idempotency key and so a fresh send. Returns whether the
 * customer copy is now accepted/pending, plus the human-readable reason when
 * it is not.
 */
export async function resendBusinessInvoiceToCustomer(
  orderId: string
): Promise<{ accepted: boolean; recipientEmail: string; reason: string | null }> {
  const invoice = await prisma.invoice.findUnique({
    where: { orderId },
    include: { businessAccount: true },
  });
  if (!invoice) {
    throw new Error("Voor deze bestelling bestaat nog geen factuur. Genereer eerst de factuur.");
  }
  const businessAccount = invoice.businessAccount;
  const recipientEmail = businessAccount.email;

  const existing = await prisma.emailDeliveryLog.findUnique({
    where: { idempotencyKey: businessInvoiceIdempotencyKey(invoice.id, recipientEmail) },
  });

  let result: TransactionalEmailResult;
  if (existing && existing.status === "FAILED") {
    result = await retryTransactionalEmail(existing.id);
  } else if (existing) {
    result = {
      status: existing.status === "PENDING" ? "pending" : "duplicate",
      logId: existing.id,
      deliveryStatus: existing.status,
    };
  } else {
    result = await sendInvoiceEmailTo(
      invoice,
      recipientEmail,
      businessAccount.contactName,
      businessAccount.companyName,
      createBusinessInvoiceDownloadUrl(orderId)
    );
  }

  const accepted = acceptedOrPending(result);
  const reason = accepted
    ? null
    : result.status === "failed"
      ? `${result.code}: ${result.error}`
      : `provider gaf status "${result.status}"`;

  await prisma.$transaction(async (tx) => {
    await recordBusinessEvent(tx, {
      businessAccountId: businessAccount.id,
      type: accepted ? "INVOICE_SENT" : invoiceSendFailedEventType(),
      actorType: "ADMIN",
      actorName: "Admin",
      summary: accepted
        ? `Factuur ${invoice.invoiceNumber} opnieuw verstuurd naar klant (${recipientEmail})`
        : `Factuur ${invoice.invoiceNumber} opnieuw versturen naar klant (${recipientEmail}) mislukte: ${reason}`,
    });
  });

  return { accepted, recipientEmail, reason };
}
