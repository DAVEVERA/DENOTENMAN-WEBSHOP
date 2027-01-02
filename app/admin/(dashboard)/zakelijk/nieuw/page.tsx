import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/admin-auth";
import { businessEnvironmentPath, canOpenBusinessPortal } from "@/lib/business-portals";
import { BusinessAccountCreateForm } from "./BusinessAccountCreateForm";

export default async function NieuwZakelijkAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ portaal?: string }>;
}) {
  const { portaal } = await searchParams;
  const session = await verifyAdminSessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);
  if (!session) redirect("/admin/login");

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { role: true, active: true },
  });
  if (!admin?.active) redirect("/admin/login");

  // Creating inside a portal needs the same clearance as opening it.
  const portal =
    portaal && canOpenBusinessPortal(admin.role)
      ? await prisma.businessPortal.findFirst({
          where: { slug: portaal, isActive: true },
          select: { id: true, slug: true, name: true },
        })
      : null;
  const backPath = businessEnvironmentPath(portal?.slug ?? null);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={backPath} className="inline-flex min-h-11 items-center font-heading text-body-sm font-bold text-accent-hover underline underline-offset-4">
        ← Terug naar {portal ? portal.name : "Zakelijk"}
      </Link>
      <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-accent-ink">
        {portal ? `Nieuw account in ${portal.name}` : "Nieuwe zakelijke klant"}
      </p>
      <h1 className="mt-1 text-heading-lg text-text">Zakelijk account aanmaken</h1>
      <p className="mt-2 max-w-2xl text-body-sm text-muted">Leg het klantdossier alvast compleet vast, van bedrijfsregistratie en adressen tot afhaalafspraken. De klant krijgt pas toegang nadat jij vanuit het dossier de persoonlijke uitnodiging verstuurt.</p>
      <BusinessAccountCreateForm portal={portal} />
    </div>
  );
}
