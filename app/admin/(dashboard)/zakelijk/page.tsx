import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { canOpenBusinessPortal } from "@/lib/business-portals";
import {
  BusinessEnvironmentView,
  loadBusinessEnvironment,
  loadBusinessPortalSummaries,
  resolveStatusFilter,
} from "./BusinessEnvironmentView";

/**
 * The general business environment: De Notenman's own business customers.
 * Accounts that belong to a portal are deliberately absent here — they live
 * behind /admin/zakelijk/portaal/<slug>.
 */
export default async function ZakelijkPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const session = await verifyAdminSessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);
  if (!session) redirect("/admin/login");

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { role: true, active: true },
  });
  if (!admin?.active) redirect("/admin/login");

  const activeStatus = resolveStatusFilter(status);
  const [data, portals] = await Promise.all([
    loadBusinessEnvironment({ adminUserId: session.userId, portalId: null, status: activeStatus }),
    canOpenBusinessPortal(admin.role) ? loadBusinessPortalSummaries() : Promise.resolve([]),
  ]);

  return (
    <BusinessEnvironmentView
      portal={null}
      data={data}
      activeStatus={activeStatus}
      basePath="/admin/zakelijk"
      otherPortals={portals}
      generalAccountCount={data.accounts.length}
    />
  );
}
