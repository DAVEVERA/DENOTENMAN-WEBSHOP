import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BannerCreateForm } from "./BannerCreateForm";

export const dynamic = "force-dynamic";

export default async function NewMarketingBannerPage() {
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
    select: {
      slug: true,
      translations: { where: { locale: "nl" }, select: { name: true }, take: 1 },
    },
  });
  const categories = rows.map((row) => ({
    slug: row.slug,
    name: row.translations[0]?.name ?? row.slug,
  }));

  return (
    <div>
      <Link href="/admin/marketing/banners" className="text-body-sm text-accent-hover underline underline-offset-4">
        ← Terug naar banners
      </Link>
      <div className="mt-3">
        <h1 className="text-heading-xl text-text">Nieuwe banner</h1>
        <p className="mt-1 text-body-sm text-muted">
          Maak een nieuwe marketingbanner aan.
        </p>
      </div>
      <div className="mt-8">
        <BannerCreateForm categories={categories} />
      </div>
    </div>
  );
}
