import Link from "next/link";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/cn";
import { StatusBadge } from "./StatusBadge";
import { BulkLabelPrint } from "./BulkLabelPrint";
import { OrderLabelButton } from "./OrderLabelButton";
import { BulkPakbonPrint } from "./BulkPakbonPrint";
import { OrderPakbonButton } from "./OrderPakbonButton";
import { OrderRefundBadge } from "./OrderRefundBadge";
import { MarketManifestPrint } from "./MarketManifestPrint";
import { publicOrderNumber } from "@/lib/order-reference";
import { formatAmsterdamDateTime } from "@/lib/amsterdam-calendar";
import {
  HANDLING_FILTERS,
  HANDLING_FILTER_LABELS,
  describeHandled,
  handlingWhere,
  isHandleable,
  parseHandlingFilter,
} from "@/lib/order-handling";
import {
  buildCustomerOrderCountMap,
  formatCustomerOrderCount,
  getCustomerOrderCount,
} from "@/lib/order-customer-count";
import { OrderHandlingControls } from "./OrderHandlingControls";

const shortDateTime = (date: Date) =>
  formatAmsterdamDateTime(date, "nl-NL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const VALID_STATUSES = new Set<string>([
  "PENDING",
  "PAID",
  "FULFILLED",
  "CANCELLED",
  "REFUNDED",
]);

const STATUS_TABS: { label: string; status: OrderStatus | null }[] = [
  { label: "Alle", status: null },
  { label: "Openstaand", status: "PENDING" },
  { label: "Betaald", status: "PAID" },
  { label: "Verzonden", status: "FULFILLED" },
  { label: "Geannuleerd", status: "CANCELLED" },
  { label: "Terugbetaald", status: "REFUNDED" },
];

export default async function BestellingenPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; afhandeling?: string }>;
}) {
  const { status, afhandeling } = await searchParams;
  const activeHandling = parseHandlingFilter(afhandeling);
  const activeStatus =
    status && VALID_STATUSES.has(status) ? (status as OrderStatus) : null;

  const [orders, handlingCounts, customerOrderGroups] = await Promise.all([
    prisma.order.findMany({
    where: {
      ...(activeStatus ? { status: activeStatus } : {}),
      ...(activeHandling ? handlingWhere(activeHandling) : {}),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      orderNumber: true,
      contactName: true,
      contactEmail: true,
      status: true,
      deliveryMethod: true,
      isTest: true,
      totalCents: true,
      createdAt: true,
      postnlTrackingCode: true,
      postnlLabelBase64: true,
      processedAt: true,
      processedByName: true,
      readyForPickupAt: true,
      readyForPickupByName: true,
      refunds: { select: { amountCents: true, status: true } },
    },
    }),
    Promise.all(HANDLING_FILTERS.map((filter) => prisma.order.count({ where: handlingWhere(filter) }))),
    prisma.order.groupBy({
      by: ["contactEmail"],
      where: { isTest: false, status: { in: ["PAID", "FULFILLED"] } },
      _count: { _all: true },
    }),
  ]);

  const customerOrderCounts = buildCustomerOrderCountMap(customerOrderGroups);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading-xl text-text">Bestellingen</h1>
        <Link href="/admin/bestellingen/nieuw" className="inline-flex min-h-11 items-center rounded-button bg-accent px-4 font-heading text-body-sm font-bold text-contrast">Handmatige bestelling maken</Link>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <BulkLabelPrint />
        <BulkPakbonPrint />
      </div>

      <div className="mt-4">
        <MarketManifestPrint />
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const href = tab.status ? `/admin/bestellingen?status=${tab.status}` : "/admin/bestellingen";
          const active = tab.status === activeStatus;
          return (
            <Link
              key={tab.label}
              href={href}
              className={cn(
                "rounded-button border border-border px-3 py-2 font-heading text-body-sm font-semibold transition-colors duration-hover-fast",
                active
                  ? "border-accent bg-accent text-contrast"
                  : "bg-surface text-text hover:border-border-hover"
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Afhandeling">
        <span className="mr-1 text-xs font-bold uppercase tracking-[0.12em] text-muted">Afhandeling</span>
        {HANDLING_FILTERS.map((filter, index) => {
          const active = filter === activeHandling;
          return (
            <Link
              key={filter}
              href={active ? "/admin/bestellingen" : `/admin/bestellingen?afhandeling=${filter}`}
              aria-current={active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-button border px-3 font-heading text-body-sm font-semibold transition-colors duration-hover-fast",
                active ? "border-accent bg-accent text-contrast" : "border-border bg-surface text-text hover:border-border-hover"
              )}
            >
              {HANDLING_FILTER_LABELS[filter]}
              <span className={cn("rounded-full px-2 py-0.5 text-xs", active ? "bg-contrast/15" : "bg-background text-muted")}>{handlingCounts[index]}</span>
            </Link>
          );
        })}
      </div>

      {orders.length === 0 ? (
        <p className="mt-6 text-body-sm text-muted">Geen bestellingen gevonden.</p>
      ) : (
        <div className="mt-6 w-full rounded-panel border border-border bg-surface">
          <div className="divide-y divide-border lg:hidden">
            {orders.map((order) => {
              const customerOrderCount = order.isTest
                ? 0
                : getCustomerOrderCount(customerOrderCounts, order.contactEmail);
              const customerOrderLabel = formatCustomerOrderCount(customerOrderCount);
              return (
                <article key={order.id} className="space-y-3 p-4 text-body-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/admin/bestellingen/${order.id}`}
                        className="font-mono font-semibold text-accent-hover underline underline-offset-4"
                      >
                        {publicOrderNumber(order)}
                      </Link>
                      <div className="mt-0.5 text-xs text-muted">
                        {formatAmsterdamDateTime(order.createdAt, "nl-NL", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    <div className="font-semibold text-text">
                      {formatPrice(order.totalCents, "nl")}
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-text">{order.contactName}</span>
                      {customerOrderLabel ? (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-xs font-semibold",
                            customerOrderCount > 1
                              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                              : "border-border bg-background text-muted"
                          )}
                        >
                          {customerOrderLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="break-all text-xs text-muted">{order.contactEmail}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={order.status} />
                    <OrderRefundBadge totalCents={order.totalCents} refunds={order.refunds} />
                    {order.isTest ? (
                      <span className="rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">
                        Test
                      </span>
                    ) : null}
                  </div>

                  {isHandleable(order) ? (
                    <OrderHandlingControls
                      orderId={order.id}
                      status={order.status}
                      isPickup={order.deliveryMethod === "PICKUP"}
                      hasTrackingCode={Boolean(order.postnlTrackingCode?.trim())}
                      processed={Boolean(order.processedAt)}
                      ready={Boolean(order.readyForPickupAt)}
                      processedNote={describeHandled(order.processedAt, order.processedByName, shortDateTime)}
                      readyNote={describeHandled(order.readyForPickupAt, order.readyForPickupByName, shortDateTime)}
                    />
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {order.deliveryMethod === "SHIPPING" && order.postnlTrackingCode ? (
                      <Link
                        href={`/admin/bestellingen/${order.id}`}
                        className="break-all font-mono text-xs text-text underline decoration-border-hover underline-offset-4"
                      >
                        {order.postnlTrackingCode}
                      </Link>
                    ) : null}
                    {!order.isTest && (order.status === "PAID" || order.status === "FULFILLED") ? (
                      <div className="flex flex-wrap gap-1.5">
                        {order.deliveryMethod === "SHIPPING" ? (
                          <OrderLabelButton
                            orderId={order.id}
                            hasLabel={Boolean(order.postnlLabelBase64)}
                          />
                        ) : null}
                        <OrderPakbonButton orderId={order.id} />
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          <table className="hidden w-full table-fixed text-body-sm lg:table">
            <colgroup>
              <col className="w-[9%]" />
              <col className="w-[19%]" />
              <col className="w-[11%]" />
              <col className="w-[24%]" />
              <col className="w-[9%]" />
              <col className="w-[11%]" />
              <col className="w-[10%]" />
              <col className="w-[7%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Bestelnr.</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Klant</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Status</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Afhandeling</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Datum</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Trackingcode</th>
                <th className="px-2.5 py-3 font-heading xl:px-3.5">Documenten</th>
                <th className="px-2.5 py-3 text-right font-heading xl:px-3.5">Totaal</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const customerOrderCount = order.isTest
                  ? 0
                  : getCustomerOrderCount(customerOrderCounts, order.contactEmail);
                const customerOrderLabel = formatCustomerOrderCount(customerOrderCount);
                return (
                <tr key={order.id} className="border-b border-border align-top last:border-0">
                  <td className="break-words px-2.5 py-3 xl:px-3.5">
                    <Link
                      href={`/admin/bestellingen/${order.id}`}
                      className="font-mono text-accent-hover underline underline-offset-4"
                    >
                      {publicOrderNumber(order)}
                    </Link>
                  </td>
                  <td className="min-w-0 px-2.5 py-3 xl:px-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-text">{order.contactName}</span>
                      {customerOrderLabel ? (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-xs font-semibold",
                            customerOrderCount > 1
                              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                              : "border-border bg-background text-muted"
                          )}
                        >
                          {customerOrderLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="break-all text-xs text-muted">{order.contactEmail}</div>
                  </td>
                  <td className="px-2.5 py-3 xl:px-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={order.status} />
                      <OrderRefundBadge totalCents={order.totalCents} refunds={order.refunds} />
                      {order.isTest ? (
                        <span className="rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">
                          Test
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="min-w-0 px-2.5 py-3 xl:px-3.5">
                    {isHandleable(order) ? (
                      <OrderHandlingControls
                        orderId={order.id}
                        status={order.status}
                        isPickup={order.deliveryMethod === "PICKUP"}
                        hasTrackingCode={Boolean(order.postnlTrackingCode?.trim())}
                        processed={Boolean(order.processedAt)}
                        ready={Boolean(order.readyForPickupAt)}
                        processedNote={describeHandled(order.processedAt, order.processedByName, shortDateTime)}
                        readyNote={describeHandled(order.readyForPickupAt, order.readyForPickupByName, shortDateTime)}
                      />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-3 text-xs text-muted xl:px-3.5">
                    <div>
                      {formatAmsterdamDateTime(order.createdAt, "nl-NL", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })}
                    </div>
                    <div>
                      {formatAmsterdamDateTime(order.createdAt, "nl-NL", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </td>
                  <td className="break-all px-2.5 py-3 text-xs xl:px-3.5">
                    {order.deliveryMethod === "SHIPPING" && order.postnlTrackingCode ? (
                      <Link
                        href={`/admin/bestellingen/${order.id}`}
                        className="font-mono text-text underline decoration-border-hover underline-offset-4"
                      >
                        {order.postnlTrackingCode}
                      </Link>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-3 xl:px-3.5">
                    {!order.isTest && (order.status === "PAID" || order.status === "FULFILLED") ? (
                      <div className="flex flex-wrap gap-1.5">
                        {order.deliveryMethod === "SHIPPING" ? (
                          <OrderLabelButton
                            orderId={order.id}
                            hasLabel={Boolean(order.postnlLabelBase64)}
                          />
                        ) : null}
                        <OrderPakbonButton orderId={order.id} />
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-3 text-right font-semibold text-text xl:px-3.5">
                    {formatPrice(order.totalCents, "nl")}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
