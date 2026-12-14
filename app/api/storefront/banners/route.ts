import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { publicImageUrl } from "@/lib/storage";
import {
  bannerMatchesPath,
  extractCategorySlugFromPath,
} from "@/lib/marketing/banner-placement";
import {
  CATALOG_CACHE_REVALIDATE_SECONDS,
  CATALOG_CATEGORIES_TAG,
  STOREFRONT_BANNERS_TAG,
} from "@/lib/catalog-cache";

type CachedBannerRecord = {
  id: string;
  title: string;
  slot: "TOP" | "BOTTOM";
  imageUrl: string;
  linkUrl: string | null;
  placement: "HOMEPAGE" | "CATEGORY" | "PROMOTION" | "PAGE";
  targetPath: string | null;
  startsAt: string | null;
  endsAt: string | null;
};

async function loadPublishedBanners(): Promise<CachedBannerRecord[]> {
  const banners = await prisma.marketingBanner.findMany({
    where: {
      isActive: true,
      isPublished: true,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      title: true,
      slot: true,
      imageUrl: true,
      linkUrl: true,
      placement: true,
      targetPath: true,
      startsAt: true,
      endsAt: true,
    },
  });

  return banners.map((banner) => ({
    id: banner.id,
    title: banner.title,
    slot: banner.slot,
    imageUrl:
      /^https?:\/\//iu.test(banner.imageUrl) || banner.imageUrl.startsWith("/")
        ? banner.imageUrl
        : publicImageUrl(banner.imageUrl),
    linkUrl:
      banner.linkUrl &&
      (/^https:\/\//iu.test(banner.linkUrl) || /^\/(?!\/)/u.test(banner.linkUrl))
        ? banner.linkUrl
        : null,
    placement: banner.placement,
    targetPath: banner.targetPath,
    startsAt: banner.startsAt ? banner.startsAt.toISOString() : null,
    endsAt: banner.endsAt ? banner.endsAt.toISOString() : null,
  }));
}

const getCachedPublishedBanners = unstable_cache(
  loadPublishedBanners,
  ["storefront-published-banners-v1"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: [STOREFRONT_BANNERS_TAG],
  }
);

async function getPublishedBanners(): Promise<CachedBannerRecord[]> {
  try {
    return await getCachedPublishedBanners();
  } catch (error) {
    if (error instanceof Error && error.message.includes("incrementalCache missing")) {
      return loadPublishedBanners();
    }
    throw error;
  }
}

async function loadCategorySlugGroups(): Promise<Record<string, string[]>> {
  const categories = await prisma.category.findMany({
    select: {
      slug: true,
      translations: { select: { slug: true } },
    },
  });
  const bySlug: Record<string, string[]> = {};
  for (const category of categories) {
    const group = Array.from(
      new Set([category.slug, ...category.translations.map((t) => t.slug)].filter(Boolean))
    );
    for (const slug of group) {
      bySlug[slug] = group;
    }
  }
  return bySlug;
}

const getCachedCategorySlugGroups = unstable_cache(
  loadCategorySlugGroups,
  ["storefront-banner-category-slugs-v1"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: [CATALOG_CATEGORIES_TAG],
  }
);

async function getCategorySlugGroups(): Promise<Record<string, string[]>> {
  try {
    return await getCachedCategorySlugGroups();
  } catch (error) {
    if (error instanceof Error && error.message.includes("incrementalCache missing")) {
      return loadCategorySlugGroups();
    }
    throw error;
  }
}

export async function GET(request: Request) {
  const pathname = new URL(request.url).searchParams.get("path") ?? "";
  if (!/^\/(nl|en|fr)(?:\/[^?#]*)?$/u.test(pathname) || pathname.length > 500) {
    return Response.json({ error: "INVALID_PATH" }, { status: 400 });
  }
  const nowMs = Date.now();
  const categorySlug = extractCategorySlugFromPath(pathname);
  const [banners, categorySlugGroups] = await Promise.all([
    getPublishedBanners(),
    categorySlug ? getCategorySlugGroups() : Promise.resolve<Record<string, string[]>>({}),
  ]);
  const matchingCategorySlugs = categorySlug
    ? new Set(categorySlugGroups[categorySlug] ?? [categorySlug])
    : undefined;
  const matching = banners
    .filter((banner) => {
      if (banner.startsAt && Date.parse(banner.startsAt) > nowMs) return false;
      if (banner.endsAt && Date.parse(banner.endsAt) < nowMs) return false;
      return bannerMatchesPath(
        banner.placement,
        banner.targetPath,
        pathname,
        matchingCategorySlugs
      );
    })
    .map((banner) => ({
      id: banner.id,
      title: banner.title,
      slot: banner.slot,
      imageUrl: banner.imageUrl,
      linkUrl: banner.linkUrl,
    }));

  return Response.json(
    { banners: matching },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    }
  );
}
