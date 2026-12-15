"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Banner = { id: string; title: string; slot: "TOP" | "BOTTOM"; imageUrl: string; linkUrl: string | null };

const CLIENT_BANNER_CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHED_PATHS = 50;
const bannerCache = new Map<string, { banners: Banner[]; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<Banner[]>>();

function fetchBannersForPath(pathname: string): Promise<Banner[]> {
  const now = Date.now();
  const cached = bannerCache.get(pathname);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.banners);
  }

  const existing = inFlightRequests.get(pathname);
  if (existing) return existing;

  const request = fetch(`/api/storefront/banners?path=${encodeURIComponent(pathname)}`)
    .then((response) =>
      response.ok
        ? (response.json() as Promise<{ banners: Banner[] }>)
        : Promise.reject(new Error("Banners unavailable"))
    )
    .then((result) => {
      const banners = Array.isArray(result.banners) ? result.banners : [];
      if (bannerCache.size >= MAX_CACHED_PATHS) {
        const oldestKey = bannerCache.keys().next().value;
        if (oldestKey !== undefined) bannerCache.delete(oldestKey);
      }
      bannerCache.set(pathname, { banners, expiresAt: Date.now() + CLIENT_BANNER_CACHE_TTL_MS });
      return banners;
    })
    .catch(() => [])
    .finally(() => {
      inFlightRequests.delete(pathname);
    });

  inFlightRequests.set(pathname, request);
  return request;
}

export function StorefrontCampaignBanners({ slot }: { slot: Banner["slot"] }) {
  const pathname = usePathname();
  const [banners, setBanners] = useState<Banner[]>([]);
  useEffect(() => {
    if (!pathname) return;
    let active = true;
    void fetchBannersForPath(pathname).then((result) => {
      if (active) setBanners(result);
    });
    return () => { active = false; };
  }, [pathname]);
  const visible = banners.filter((banner) => banner.slot === slot);
  if (visible.length === 0) return null;
  return <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-6" aria-label="Acties van De Notenman">{visible.map((banner) =>
    banner.linkUrl ? <a key={banner.id} href={banner.linkUrl} className="block overflow-hidden rounded-card"><img src={banner.imageUrl} alt={banner.title} className="h-auto w-full" /></a>
      : <div key={banner.id} className="overflow-hidden rounded-card"><img src={banner.imageUrl} alt={banner.title} className="h-auto w-full" /></div>,
  )}</div>;
}
