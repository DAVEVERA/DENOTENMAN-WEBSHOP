import { revalidatePath } from "next/cache";
import {
  CATALOG_CACHE_TAG,
  CATALOG_PRODUCTS_TAG,
  revalidateCatalogTags,
} from "@/lib/catalog-cache";

export function revalidateProductFaq(productId: string): boolean {
  try {
    revalidatePath("/", "layout");
    revalidateCatalogTags([CATALOG_CACHE_TAG, CATALOG_PRODUCTS_TAG]);
    return true;
  } catch (error) {
    console.error("Failed to revalidate product FAQ", { productId, error });
    return false;
  }
}
