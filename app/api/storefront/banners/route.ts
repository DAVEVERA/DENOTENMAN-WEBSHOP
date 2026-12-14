import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { publicImageUrl } from "@/lib/storage";
import { bannerMatchesPath } from "@/lib/marketing/banner-placement";
import {
  CATALOG_CACHE_REVALIDATE_SECONDS,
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

export async function GET(request: Request) {
  const pathname = new URL(request.url).searchParams.get("path") ?? "";
  if (!/^\/(nl|en|fr)(?:\/[^?#]*)?$/u.test(pathname) || pathname.length > 500) {
    return Response.json({ error: "INVALID_PATH" }, { status: 400 });
  }
  const nowMs = Date.now();
  const banners = await getPublishedBanners();
  const matching = banners
    .filter((banner) => {
      if (banner.startsAt && Date.parse(banner.startsAt) > nowMs) return false;
      if (banner.endsAt && Date.parse(banner.endsAt) < nowMs) return false;
      return bannerMatchesPath(banner.placement, banner.targetPath, pathname);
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
