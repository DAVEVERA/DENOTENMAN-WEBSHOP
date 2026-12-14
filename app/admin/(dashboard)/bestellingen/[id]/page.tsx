import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { syncOrderPaymentStatus } from "@/lib/orders";
import { syncOrderRefundStatuses } from "@/lib/order-refund-service";
import { formatPrice } from "@/lib/format";
import { getPickupLocation } from "@/lib/pickup-locations";
import { buildOrderTimeline } from "@/lib/order-timeline";
import { StatusBadge } from "../StatusBadge";
import { OrderEditForm } from "./OrderEditForm";
import { OrderHandlingControls } from "../OrderHandlingControls";
import { ReviewRequestButton } from "../ReviewRequestButton";
import { reviewRequestVerdictForOrder } from "@/lib/review-requests-db";
import { describeHandled, isHandleable } from "@/lib/order-handling";
import { OrderRefundPanel } from "./OrderRefundPanel";
import { OrderTimeline } from "./OrderTimeline";
import { publicOrderNumber } from "@/lib/order-reference";
import { formatAmsterdamDateTime } from "@/lib/amsterdam-calendar";
import { ExternalPaymentButton } from "./ExternalPaymentButton";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const existing = await prisma.order.findUnique({
    where: { id },
    include: { items: true, refunds: { select: { id: true } } },
  });

  if (!existing) {
    notFound();
  }

  // syncOrderPaymentStatus re-verifies payment status against Mollie directly
  // rather than trusting the stored status column — the single source of
  // truth for "did this order get paid". Its return type doesn't carry
  // `items` (it's typed against the base `Order` model), so we reattach the
  // items we already fetched, same pattern as findOrderForLookup in lib/orders.ts.
  await syncOrderPaymentStatus(existing);
  if (existing.molliePaymentId && existing.refunds.length > 0) {
    await syncOrderRefundStatuses(existing.id);
  }
  const order = await prisma.order.findUniqueOrThrow({
    where: { id },
    include: {
      items: true,
      refunds: {
        include: { items: true },
        orderBy: { createdAt: "desc" },
      },
      businessCancellationRequests: {
        include: { items: true },
        orderBy: { createdAt: "desc" },
      },
      emailDeliveryLogs: {
        select: { kind: true, status: true, createdAt: true, deliveredAt: true },
        orderBy: { createdAt: "asc" },
      },
      originalOrder: { select: { id: true, orderNumber: true } },
      replacementOrders: { select: { id: true, orderNumber: true }, orderBy: { createdAt: "desc" } },
    },
  });

  const timelineEvents = buildOrderTimeline({
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt,
    status: order.status,
    processedAt: order.processedAt,
    processedByName: order.processedByName,
    readyForPickupAt: order.readyForPickupAt,
    readyForPickupByName: order.readyForPickupByName,
    emailDeliveryLogs: order.emailDeliveryLogs,
    refunds: order.refunds.map((refund) => ({
      status: refund.status,
      amountCents: refund.amountCents,
      createdAt: refund.createdAt,
      updatedAt: refund.updatedAt,
    })),
    businessCancellationRequests: order.businessCancellationRequests.map((request) => ({
      status: request.status,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
    })),
  });

  // Resolved server-side so the button arrives in the right state instead of
  // offering a send the rules would refuse.
  const reviewState = await reviewRequestVerdictForOrder(order.id);

  const pickupLocation =
    order.deliveryMethod === "PICKUP" && order.pickupLocationId
      ? getPickupLocation(order.pickupLocationId)
      : undefined;

  const shippingLines: string[] =
    order.deliveryMethod === "PICKUP"
      ? [`Afhalen op de markt: ${pickupLocation?.name ?? "Onbekende locatie"}`, order.shippingCountry]
      : [
          `${order.shippingStreet} ${order.shippingHouseNumber}`,
          `${order.shippingPostalCode} ${order.shippingCity}`,
          order.shippingCountry,
        ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/bestellingen"
            className="font-heading text-body-sm font-semibold text-accent-hover underline underline-offset-4"
          >
            ← Alle bestellingen
          </Link>
          <h1 className="mt-2 font-mono text-heading-lg text-text">{publicOrderNumber(order)}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          {order.isTest ? (
            <span className="rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-body-sm font-semibold text-violet-800">
              Testbestelling — niet verzenden
            </span>
          ) : null}
        </div>
      </div>

      {order.origin !== "STOREFRONT" || order.replacementOrders.length > 0 ? <div className="mt-5 rounded-card border border-border bg-surface p-4 text-body-sm text-text">
        <p className="font-heading font-bold">{order.origin === "REPLACEMENT" ? "Nabestelling · kosten voor De Notenman" : order.origin === "MANUAL" ? "Handmatige bestelling" : "Gekoppelde nabestellingen"}</p>
        {order.originalOrder ? <Link href={`/admin/bestellingen/${order.originalOrder.id}`} className="mt-1 block text-accent-hover underline">Oorspronkelijke bestelling: {publicOrderNumber(order.originalOrder)}</Link> : null}
        {order.replacementOrders.map((replacement) => <Link key={replacement.id} href={`/admin/bestellingen/${replacement.id}`} className="mt-1 block text-accent-hover underline">Nabestelling: {publicOrderNumber(replacement)}</Link>)}
        {order.adminNote ? <p className="mt-2 whitespace-pre-wrap">Reden/notitie: {order.adminNote}</p> : null}
      </div> : null}
      {order.origin !== "REPLACEMENT" && ["PENDING", "PAID", "FULFILLED"].includes(order.status) ? <Link href={`/admin/bestellingen/nieuw?origineel=${encodeURIComponent(order.id)}`} className="mt-4 inline-flex min-h-11 items-center rounded-button border border-border bg-surface px-4 text-body-sm font-semibold text-text">Nabestelling maken</Link> : null}
      {order.origin === "MANUAL" && order.status === "PENDING" ? <div className="mt-4"><ExternalPaymentButton orderId={order.id} amountCents={order.totalCents} /></div> : null}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="overflow-x-auto rounded-panel border border-border bg-surface">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="px-4 py-3 font-heading">Product</th>
                  <th className="px-4 py-3 font-heading">Variant</th>
                  <th className="px-4 py-3 text-right font-heading">Aantal</th>
                  <th className="px-4 py-3 text-right font-heading">Prijs</th>
                  <th className="px-4 py-3 text-right font-heading">Totaal</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-3 text-text">{item.productName}</td>
                    <td className="px-4 py-3 text-muted">{item.variantLabel}</td>
                    <td className="px-4 py-3 text-right text-text">{item.quantity}</td>
                    <td className="px-4 py-3 text-right text-text">
                      {formatPrice(item.unitPriceCents, "nl")}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-text">
                      {formatPrice(item.unitPriceCents * item.quantity, "nl")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-border px-4 py-3">
              <div className="flex justify-between text-body-sm text-muted">
                <span>Subtotaal</span>
                <span>{formatPrice(order.subtotalCents, "nl")}</span>
              </div>
              {order.discountCents > 0 ? (
                <div className="mt-1 flex justify-between text-body-sm font-semibold text-green-700">
                  <span>Korting{order.discountCode ? ` (${order.discountCode})` : ""}</span>
                  <span>-{formatPrice(order.discountCents, "nl")}</span>
                </div>
              ) : null}
              <div className="mt-1 flex justify-between text-body-sm text-muted">
                <span>Verzending</span>
                <span>{formatPrice(order.shippingCents, "nl")}</span>
              </div>
              <div className="mt-2 flex justify-between font-heading text-heading-sm font-semibold text-text">
                <span>Totaal</span>
                <span>{formatPrice(order.totalCents, "nl")}</span>
              </div>
            </div>
          </div>

          {isHandleable(order) ? (
            <div className="mt-6 rounded-panel border border-border bg-surface p-5">
              <h2 className="font-heading text-heading-sm font-semibold text-text">Afhandeling</h2>
              <div className="mt-3">
                <OrderHandlingControls
                  orderId={order.id}
                  status={order.status}
                  isPickup={order.deliveryMethod === "PICKUP"}
                  hasTrackingCode={Boolean(order.postnlTrackingCode?.trim())}
                  processed={Boolean(order.processedAt)}
                  ready={Boolean(order.readyForPickupAt)}
                  processedNote={describeHandled(order.processedAt, order.processedByName, (date) => date.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}
                  readyNote={describeHandled(order.readyForPickupAt, order.readyForPickupByName, (date) => date.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}
                />
              </div>
            </div>
          ) : null}
          {reviewState ? (
            <div className="mt-6 rounded-panel border border-border bg-surface p-5">
              <h2 className="font-heading text-heading-sm font-semibold text-text">Reviewverzoek</h2>
              <p className="mt-1 text-body-sm text-muted">
                Stuur dit pas als het pakket bezorgd is. Iedere klant krijgt dezelfde uitnodiging.
              </p>
              <div className="mt-3">
                <ReviewRequestButton
                  orderId={order.id}
                  blockedReason={reviewState.verdict.eligible ? null : reviewState.verdict.reason}
                  warnings={reviewState.verdict.warnings}
                />
              </div>
            </div>
          ) : null}
          <div className="mt-6 rounded-panel border border-border bg-surface p-5">
            <OrderEditForm
              orderId={order.id}
              initialTrackingCode={order.postnlTrackingCode ?? ""}
              hasLabel={Boolean(order.postnlLabelBase64)}
              currentStatus={order.status}
              deliveryMethod={order.deliveryMethod}
              isTest={order.isTest}
            />
          </div>
          <div className="mt-6">
            <OrderRefundPanel
              orderId={order.id}
              subtotalCents={order.subtotalCents}
              discountCents={order.discountCents}
              shippingCents={order.shippingCents}
              totalCents={order.totalCents}
              items={order.items.map((item) => ({
                id: item.id,
                productName: item.productName,
                variantLabel: item.variantLabel,
                quantity: item.quantity,
                unitPriceCents: item.unitPriceCents,
              }))}
              refunds={order.refunds.map((refund) => ({
                id: refund.id,
                mollieRefundId: refund.mollieRefundId,
                amountCents: refund.amountCents,
                reason: refund.reason,
                includesShipping: refund.includesShipping,
                status: refund.status,
                createdAt: refund.createdAt.toISOString(),
                items: refund.items.map((item) => ({
                  orderItemId: item.orderItemId,
                  quantity: item.quantity,
                  grossAmountCents: item.grossAmountCents,
                })),
              }))}
              cancellationRequests={order.businessCancellationRequests.map((request) => ({
                id: request.id,
                status: request.status,
                reason: request.reason,
                createdAt: request.createdAt.toISOString(),
                items: request.items.map((item) => ({
                  orderItemId: item.orderItemId,
                  quantity: item.quantity,
                })),
              }))}
              canRefund={
                !order.isTest &&
                Boolean(order.molliePaymentId) &&
                (order.status === "PAID" || order.status === "FULFILLED")
              }
            />
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-panel border border-border bg-surface p-5">
            <h2 className="font-heading text-heading-sm text-text">Betaling</h2>
            <dl className="mt-3 space-y-2 text-body-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Status</dt>
                <dd>
                  <StatusBadge status={order.status} />
                </dd>
              </div>
              {order.isTest ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Ordertype</dt>
                  <dd className="font-semibold text-violet-800">Test — geen betaling/verzending</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt className="text-muted">Betaald op</dt>
                <dd className="text-text">
                  {order.paidAt ? formatAmsterdamDateTime(order.paidAt, "nl-NL", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }) : "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Besteld op</dt>
                <dd className="text-text">
                  {formatAmsterdamDateTime(order.createdAt, "nl-NL", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </dd>
              </div>
              {order.molliePaymentId ? (
                <div className="flex justify-between gap-2">
                  <dt className="shrink-0 text-muted">Mollie ID</dt>
                  <dd className="truncate font-mono text-text" title={order.molliePaymentId}>
                    {order.molliePaymentId}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-panel border border-border bg-surface p-5">
            <h2 className="font-heading text-heading-sm text-text">Klantgegevens</h2>
            <dl className="mt-3 space-y-2 text-body-sm">
              <div>
                <dt className="text-muted">Naam</dt>
                <dd className="text-text">{order.contactName}</dd>
              </div>
              <div>
                <dt className="text-muted">E-mail</dt>
                <dd className="text-text">{order.contactEmail}</dd>
              </div>
              <div>
                <dt className="text-muted">Telefoon</dt>
                <dd className="text-text">{order.contactPhone ?? "—"}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-panel border border-border bg-surface p-5">
            <h2 className="font-heading text-heading-sm text-text">
              {order.deliveryMethod === "PICKUP" ? "Aflevering" : "Verzendadres"}
            </h2>
            <address className="mt-3 text-body-sm not-italic text-text">
              {shippingLines.map((line, index) => (
                <div key={index}>{line}</div>
              ))}
            </address>
          </div>

          <div className="rounded-panel border border-border bg-surface p-5">
            <h2 className="font-heading text-heading-sm text-text">Tijdlijn</h2>
            <div className="mt-4">
              <OrderTimeline events={timelineEvents} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
