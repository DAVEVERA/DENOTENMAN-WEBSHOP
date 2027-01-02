import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  GENERAL_BUSINESS_ENVIRONMENT_PATH,
  businessPortalPath,
  canOpenBusinessPortal,
} from "@/lib/business-portals";
import {
  BusinessEnvironmentView,
  loadBusinessEnvironment,
  loadBusinessPortalSummaries,
  resolveStatusFilter,
} from "../../BusinessEnvironmentView";

/**
 * A cordoned-off business environment. Same screen as /admin/zakelijk, scoped
 * to one portal's accounts, and closed to STAFF — that is what makes it
 * "afgeschermd" rather than just a filter.
 */
export default async function BusinessPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ slug }, { status }] = await Promise.all([params, searchParams]);
  const session = await verifyAdminSessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);
  if (!session) redirect("/admin/login");

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { role: true, active: true },
  });
  if (!admin?.active) redirect("/admin/login");

  if (!canOpenBusinessPortal(admin.role)) {
    return (
      <div className="mx-auto max-w-xl rounded-panel border border-border bg-surface p-6 text-center shadow-card">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF9DA] text-accent-ink">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-heading-md text-text">Geen toegang tot dit portaal</h1>
        <p className="mt-2 text-body-sm text-muted">
          Afgeschermde zakelijke portalen zijn alleen voor eigenaren en beheerders.
        </p>
        <Link
          href={GENERAL_BUSINESS_ENVIRONMENT_PATH}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-button bg-accent px-5 font-heading text-body-sm font-bold text-contrast shadow-button"
        >
          Naar de zakelijke omgeving
        </Link>
      </div>
    );
  }

  const portal = await prisma.businessPortal.findUnique({ where: { slug } });
  if (!portal || !portal.isActive) notFound();

  const activeStatus = resolveStatusFilter(status);
  const [data, portals, generalAccountCount] = await Promise.all([
    loadBusinessEnvironment({ adminUserId: session.userId, portalId: portal.id, status: activeStatus }),
    loadBusinessPortalSummaries(),
    prisma.businessAccount.count({ where: { deletedAt: null, portalId: null } }),
  ]);

  return (
    <BusinessEnvironmentView
      portal={{
        id: portal.id,
        slug: portal.slug,
        name: portal.name,
        description: portal.description,
        accentColor: portal.accentColor,
      }}
      data={data}
      activeStatus={activeStatus}
      basePath={businessPortalPath(portal.slug)}
      otherPortals={portals}
      generalAccountCount={generalAccountCount}
    />
  );
}
