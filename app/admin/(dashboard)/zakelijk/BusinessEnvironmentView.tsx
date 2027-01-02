import Link from "next/link";
import type { BusinessAccountStatus } from "@prisma/client";
import { Bell, Building2, ChevronDown, Lock, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { prisma } from "@/lib/prisma";
import { formatAmsterdamDateTime } from "@/lib/amsterdam-calendar";
import {
  GENERAL_BUSINESS_ENVIRONMENT_PATH,
  businessPortalPath,
  isPlaceholderBusinessEmail,
} from "@/lib/business-portals";
import { MarkBusinessEventsReadButton } from "./BusinessEventInbox";
import { BusinessAccountStatusChip } from "./BusinessAccountStatusChip";

/**
 * One business environment: the general one (no portal) or a cordoned-off
 * portal. Both render from this single component, so a portal is provably the
 * same screen as the general environment instead of a copy that drifts.
 */

export const VALID_STATUSES = new Set<string>(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]);

const STATUS_TABS: { label: string; status: BusinessAccountStatus | null }[] = [
  { label: "Alle", status: null },
  { label: "In afwachting", status: "PENDING" },
  { label: "Goedgekeurd", status: "APPROVED" },
  { label: "Afgewezen", status: "REJECTED" },
  { label: "Geschorst", status: "SUSPENDED" },
];

export type BusinessPortalSummary = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  accentColor: string;
  accountCount: number;
};

/** The portals an admin may switch between, with their account counts. */
export async function loadBusinessPortalSummaries(): Promise<BusinessPortalSummary[]> {
  const portals = await prisma.businessPortal.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: { _count: { select: { accounts: { where: { deletedAt: null } } } } },
  });

  return portals.map((portal) => ({
    id: portal.id,
    slug: portal.slug,
    name: portal.name,
    description: portal.description,
    accentColor: portal.accentColor,
    accountCount: portal._count.accounts,
  }));
}

export function resolveStatusFilter(status: string | undefined): BusinessAccountStatus | null {
  return status && VALID_STATUSES.has(status) ? (status as BusinessAccountStatus) : null;
}

/** Everything one environment's screen needs, scoped to its own accounts. */
export async function loadBusinessEnvironment(input: {
  adminUserId: string;
  /** null scopes to the general environment, which holds the portal-less accounts. */
  portalId: string | null;
  status: BusinessAccountStatus | null;
}) {
  const accountScope = {
    deletedAt: null,
    portalId: input.portalId,
    ...(input.status ? { status: input.status } : {}),
  };
  // Events follow the same cordon: a portal's inbox only shows its own
  // accounts, and the general one never shows a portal's.
  const eventScope = { businessAccount: { portalId: input.portalId } };

  const [accounts, unreadEvents, recentEvents, unreadCount] = await Promise.all([
    prisma.businessAccount.findMany({
      where: accountScope,
      orderBy: [{ isPortalUmbrella: "desc" }, { createdAt: "desc" }],
      include: {
        orderLists: {
          where: { deletedAt: null },
          select: { _count: { select: { orders: true } } },
        },
      },
    }),
    prisma.businessEvent.findMany({
      where: { ...eventScope, actorType: "CUSTOMER", reads: { none: { adminUserId: input.adminUserId } } },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        businessAccount: { select: { companyName: true } },
        reads: { where: { adminUserId: input.adminUserId }, select: { readAt: true } },
      },
    }),
    prisma.businessEvent.findMany({
      where: eventScope,
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        businessAccount: { select: { companyName: true } },
        reads: { where: { adminUserId: input.adminUserId }, select: { readAt: true } },
      },
    }),
    prisma.businessEvent.count({
      where: { ...eventScope, actorType: "CUSTOMER", reads: { none: { adminUserId: input.adminUserId } } },
    }),
  ]);

  return { accounts, unreadEvents, recentEvents, unreadCount };
}

type EnvironmentData = Awaited<ReturnType<typeof loadBusinessEnvironment>>;

export function BusinessEnvironmentView({
  portal,
  data,
  activeStatus,
  basePath,
  otherPortals,
  generalAccountCount,
}: {
  /** null renders the general environment. */
  portal: Omit<BusinessPortalSummary, "accountCount"> | null;
  data: EnvironmentData;
  activeStatus: BusinessAccountStatus | null;
  basePath: string;
  /** The portals this admin may open, for the switcher. */
  otherPortals: BusinessPortalSummary[];
  generalAccountCount?: number;
}) {
  const { accounts, unreadEvents, recentEvents, unreadCount } = data;
  const visibleEvents = [
    ...unreadEvents,
    ...recentEvents.filter((event) => !unreadEvents.some((unread) => unread.id === event.id)),
  ].slice(0, 16);
  const title = portal ? portal.name : "Zakelijk";
  const newAccountHref = portal
    ? `/admin/zakelijk/nieuw?portaal=${portal.slug}`
    : "/admin/zakelijk/nieuw";

  return (
    <div>
      {portal ? (
        <div
          className="mb-6 flex flex-wrap items-center gap-3 rounded-panel border-l-4 bg-surface px-4 py-3 shadow-card"
          style={{ borderLeftColor: portal.accentColor }}
        >
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: portal.accentColor }}
          >
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-heading text-body-sm font-bold text-text">
              Afgeschermde omgeving — {portal.name}
            </p>
            <p className="text-body-sm text-muted">
              {portal.description ??
                "Alleen de accounts van dit portaal. Ze staan los van de gewone zakelijke klanten."}
            </p>
          </div>
          <Link
            href={GENERAL_BUSINESS_ENVIRONMENT_PATH}
            className="inline-flex min-h-11 items-center rounded-button border border-border bg-background px-3 font-heading text-body-sm font-semibold text-text"
          >
            Naar gewone zakelijke omgeving
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-heading-xl text-text">{title}</h1>
          <p className="mt-1 text-body-sm text-muted">
            {accounts.length} {accounts.length === 1 ? "zakelijk account" : "zakelijke accounts"}
            {portal ? " in dit portaal" : ""}
          </p>
        </div>
        <Link
          href={newAccountHref}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-button bg-accent px-5 font-heading font-bold text-contrast shadow-button sm:w-auto"
        >
          <Plus className="h-5 w-5" aria-hidden="true" /> Nieuw zakelijk account
        </Link>
      </div>

      {otherPortals.length > 0 ? (
        <nav aria-label="Zakelijke omgevingen" className="mt-5 flex flex-wrap gap-2">
          <Link
            href={GENERAL_BUSINESS_ENVIRONMENT_PATH}
            aria-current={portal ? undefined : "page"}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-button border px-4 font-heading text-body-sm font-semibold",
              portal ? "border-border bg-surface text-text" : "border-accent bg-accent text-contrast"
            )}
          >
            Zakelijke klanten
            {typeof generalAccountCount === "number" ? (
              <span className="rounded-full bg-background/40 px-2 py-0.5 text-xs">{generalAccountCount}</span>
            ) : null}
          </Link>
          {otherPortals.map((entry) => {
            const active = portal?.slug === entry.slug;
            return (
              <Link
                key={entry.id}
                href={businessPortalPath(entry.slug)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-button border px-4 font-heading text-body-sm font-semibold",
                  active ? "text-white" : "border-border bg-surface text-text"
                )}
                style={active ? { backgroundColor: entry.accentColor, borderColor: entry.accentColor } : undefined}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                {entry.name}
                <span className={cn("rounded-full px-2 py-0.5 text-xs", active ? "bg-white/20" : "bg-background")}>
                  {entry.accountCount}
                </span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      <section id="klantaccounts" className="mt-6" aria-labelledby="klantaccounts-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-body-sm font-semibold text-accent-ink">
              {portal ? portal.name : "Zakelijke klanten"}
            </p>
            <h2 id="klantaccounts-heading" className="mt-1 font-heading text-heading-sm text-text">
              Klantaccounts
            </h2>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Filter klantaccounts op status">
            {STATUS_TABS.map((tab) => {
              const href = tab.status ? `${basePath}?status=${tab.status}` : basePath;
              const active = tab.status === activeStatus;
              return (
                <Link
                  key={tab.label}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-button border border-border px-3 py-2 font-heading text-body-sm font-semibold transition-colors duration-hover-fast",
                    active
                      ? "border-accent bg-accent text-contrast"
                      : "bg-surface text-text hover:border-border-hover",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </div>

        {accounts.length === 0 ? (
          <p className="mt-6 rounded-panel border border-dashed border-border bg-surface p-6 text-body-sm text-muted">
            Geen zakelijke accounts gevonden.
          </p>
        ) : (
          <>
            <div className="mt-4 grid gap-3 md:hidden">
              {accounts.map((account) => {
                const orderCount = account.orderLists.reduce((total, list) => total + list._count.orders, 0);
                const emailPending = isPlaceholderBusinessEmail(account.email);
                return (
                  <Link key={account.id} href={`/admin/zakelijk/${account.id}`} className="rounded-panel border border-border bg-surface p-4 shadow-card">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-background text-accent-ink"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="font-heading text-heading-sm text-text">{account.companyName}</h3>
                          <BusinessAccountStatusChip status={account.status} />
                        </div>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-muted">
                          Klantnr. {account.customerNumber}
                          {account.memberNumber ? ` · lid ${account.memberNumber}` : ""}
                        </p>
                        <p className="mt-1 break-words text-body-sm text-muted">
                          {account.contactName} · {emailPending ? "e-mailadres nog onbekend" : account.email}
                        </p>
                        <p className="mt-3 text-xs font-semibold text-text">
                          {orderCount} {orderCount === 1 ? "bestelling" : "bestellingen"} · {account.orderLists.length} {account.orderLists.length === 1 ? "bestellijst" : "bestellijsten"}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
            <div className="mt-4 hidden overflow-x-auto rounded-panel border border-border bg-surface md:block">
              <table className="w-full text-body-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted">
                    <th className="px-4 py-3 font-heading">Klantnr.</th>
                    <th className="px-4 py-3 font-heading">Bedrijf</th>
                    <th className="px-4 py-3 font-heading">Plaats</th>
                    <th className="px-4 py-3 font-heading">Telefoon</th>
                    <th className="px-4 py-3 font-heading">E-mail</th>
                    <th className="px-4 py-3 font-heading">Status</th>
                    <th className="px-4 py-3 text-right font-heading">Bestellingen</th>
                    <th className="px-4 py-3 text-right font-heading">Bestellijsten</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => {
                    const orderCount = account.orderLists.reduce((total, list) => total + list._count.orders, 0);
                    const emailPending = isPlaceholderBusinessEmail(account.email);
                    return (
                      <tr key={account.id} className="border-b border-border last:border-0 hover:bg-background">
                        <td className="px-4 py-3 font-mono text-muted">{account.customerNumber}</td>
                        <td className="px-4 py-3">
                          <Link href={`/admin/zakelijk/${account.id}`} className="font-semibold text-accent-hover underline underline-offset-4">
                            {account.companyName}
                          </Link>
                          {account.isPortalUmbrella ? (
                            <span className="ml-2 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-accent-ink">
                              Overkoepelend
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-text">{account.billingCity ?? "—"}</td>
                        <td className="px-4 py-3 text-muted">{account.phone ?? "—"}</td>
                        <td className="px-4 py-3 text-muted">
                          {emailPending ? (
                            <span className="rounded-full bg-[#FFF9DA] px-2 py-0.5 text-xs font-semibold text-accent-ink">
                              Nog invullen
                            </span>
                          ) : (
                            account.email
                          )}
                        </td>
                        <td className="px-4 py-3"><BusinessAccountStatusChip status={account.status} /></td>
                        <td className="px-4 py-3 text-right font-bold text-text">{orderCount}</td>
                        <td className="px-4 py-3 text-right text-text">{account.orderLists.length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <details id="meldingen" className={cn("group mt-8 overflow-hidden rounded-panel border", unreadCount > 0 ? "border-accent bg-[#FFF9DA]" : "border-border bg-surface")}>
        <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent [&::-webkit-details-marker]:hidden sm:px-5">
          <span className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-contrast"><Bell className="h-5 w-5" aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block font-heading text-heading-sm text-text">Zakelijke meldingen</span>
              <span className="block text-body-sm text-muted">{unreadCount === 0 ? "Alles is bekeken" : `${unreadCount} ongelezen ${unreadCount === 1 ? "gebeurtenis" : "gebeurtenissen"}`}</span>
            </span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <div className="border-t border-border bg-surface px-4 py-4 sm:px-5">
          <div className="flex justify-end">
            <MarkBusinessEventsReadButton unreadCount={unreadCount} eventIds={unreadEvents.map((event) => event.id)} />
          </div>
          {visibleEvents.length > 0 ? (
            <ol className="mt-3 grid gap-2">
              {visibleEvents.map((event) => (
                <li key={event.id} className={cn("rounded-card border px-4 py-3 text-body-sm", event.actorType !== "CUSTOMER" || event.reads.length > 0 ? "border-border bg-surface" : "border-accent/60 bg-[#FFFDF0]")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><span className="font-semibold text-text">{event.businessAccount.companyName}</span><span className="text-muted"> · {event.summary}</span></div>
                    <time className="shrink-0 text-xs text-muted" dateTime={event.createdAt.toISOString()}>{formatEventDate(event.createdAt)}</time>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-body-sm text-muted">Nog geen zakelijke gebeurtenissen.</p>}
        </div>
      </details>
    </div>
  );
}

function formatEventDate(date: Date) {
  return formatAmsterdamDateTime(date, "nl-NL", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
