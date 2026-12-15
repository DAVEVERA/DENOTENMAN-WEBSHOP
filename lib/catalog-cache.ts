import { revalidateTag, unstable_cache } from "next/cache";

export const CATALOG_CACHE_REVALIDATE_SECONDS = 300;
export const CATALOG_CACHE_TAG = "storefront-catalog";
export const CATALOG_PRODUCTS_TAG = "storefront-products";
export const CATALOG_CATEGORIES_TAG = "storefront-categories";
export const STOREFRONT_BANNERS_TAG = "storefront-banners";

export function withCatalogCache<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  tags: readonly string[] = [CATALOG_CACHE_TAG],
  revalidate = CATALOG_CACHE_REVALIDATE_SECONDS
): (...args: Args) => Promise<Result> {
  const cached = unstable_cache(fn, keyParts, {
    revalidate,
    tags: Array.from(new Set([CATALOG_CACHE_TAG, ...tags])),
  });

  return async (...args: Args): Promise<Result> => {
    try {
      return await cached(...args);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("incrementalCache missing")
      ) {
        return fn(...args);
      }
      throw error;
    }
  };
}

export function revalidateCatalogTags(
  tags: readonly string[] = [
    CATALOG_CACHE_TAG,
    CATALOG_PRODUCTS_TAG,
    CATALOG_CATEGORIES_TAG,
  ]
): void {
  for (const tag of new Set(tags)) {
    revalidateTag(tag, "max");
  }
}

export function revalidateStorefrontBanners(): void {
  revalidateTag(STOREFRONT_BANNERS_TAG, { expire: 0 });
}
