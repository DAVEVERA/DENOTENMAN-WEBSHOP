import type { Locale } from "@/lib/i18n";

export type EmptyCartCategory = {
  canonicalSlug: string;
  slug: string;
  name: string;
};

export const DEFAULT_EMPTY_CART_CATEGORIES: Record<Locale, readonly EmptyCartCategory[]> = {
  nl: [
    { canonicalSlug: "noten", slug: "noten", name: "Noten" },
    { canonicalSlug: "gedroogd-fruit", slug: "gedroogd-fruit", name: "Gedroogd fruit" },
    { canonicalSlug: "chocolade-zoet", slug: "chocolade-zoet", name: "Chocolade & Zoet" },
    { canonicalSlug: "pitten-zaden", slug: "pitten-zaden", name: "Pitten & zaden" },
    { canonicalSlug: "snacks-zoutjes", slug: "snacks-zoutjes", name: "Snacks & Zoutjes" },
    { canonicalSlug: "bakproducten", slug: "bakproducten", name: "Bakken & koken" },
  ],
  en: [
    { canonicalSlug: "noten", slug: "nuts", name: "Nuts" },
    { canonicalSlug: "gedroogd-fruit", slug: "dried-fruit", name: "Dried fruit" },
    { canonicalSlug: "chocolade-zoet", slug: "chocolate-sweets", name: "Chocolate & Sweets" },
    { canonicalSlug: "pitten-zaden", slug: "seeds-kernels", name: "Seeds & Kernels" },
    { canonicalSlug: "snacks-zoutjes", slug: "snacks-savouries", name: "Snacks & Savouries" },
    { canonicalSlug: "bakproducten", slug: "baking-products", name: "Baking & Cooking" },
  ],
  fr: [
    { canonicalSlug: "noten", slug: "noix", name: "Noix" },
    { canonicalSlug: "gedroogd-fruit", slug: "fruits-secs", name: "Fruits secs" },
    { canonicalSlug: "chocolade-zoet", slug: "chocolat-douceurs", name: "Chocolat & Douceurs" },
    { canonicalSlug: "pitten-zaden", slug: "graines-et-pepins", name: "Graines & Pépins" },
    { canonicalSlug: "snacks-zoutjes", slug: "snacks-et-sales", name: "Snacks & Salés" },
    { canonicalSlug: "bakproducten", slug: "produits-de-patisserie", name: "Pâtisserie & Cuisine" },
  ],
};
