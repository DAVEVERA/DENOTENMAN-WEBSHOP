"use client";

import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { formatPrice } from "@/lib/format";
import {
  categories as categoriesPath,
  category as categoryPath,
  checkout as checkoutPath,
  product as productPath,
} from "@/lib/routes";
import {
  removeCartItem,
  updateCartQuantity,
  useStorefrontState,
} from "@/lib/storefront-state";
import { NativeCategoryLink } from "@/components/layout/NativeCategoryLink";
import { ShippingAddons } from "./ShippingAddons";
import type { ShippingCountryCode } from "@/lib/shipping";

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

const defaultEmptyLabels: Record<Locale, { emptyCta: string; emptyCategoriesHeading: string }> = {
  nl: {
    emptyCta: "Bekijk het assortiment",
    emptyCategoriesHeading: "Of kies direct een categorie",
  },
  en: {
    emptyCta: "Browse the assortment",
    emptyCategoriesHeading: "Or choose a category directly",
  },
  fr: {
    emptyCta: "Découvrir l’assortiment",
    emptyCategoriesHeading: "Ou choisissez directement une catégorie",
  },
};

export function CartPanel({
  locale,
  labels,
  freeShippingThresholdCents,
  country,
  emptyCategories,
}: {
  locale: Locale;
  labels: {
    empty: string;
    emptyCta?: string;
    emptyCategoriesHeading?: string;
    total: string;
    checkout: string;
    remove: string;
    decrease: string;
    increase: string;
    freeShippingProgress: string;
    freeShippingReached: string;
  };
  freeShippingThresholdCents: number;
  country: ShippingCountryCode;
  emptyCategories?: readonly EmptyCartCategory[];
}) {
  const { cart } = useStorefrontState();
  const total = cart.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const remainingCents = Math.max(0, freeShippingThresholdCents - total);
  const progressPercent = Math.min(
    100,
    Math.round((total / freeShippingThresholdCents) * 100)
  );

  if (cart.length === 0) {
    const fallbackLabels = defaultEmptyLabels[locale];
    const quickCategories =
      emptyCategories && emptyCategories.length > 0
        ? emptyCategories
        : DEFAULT_EMPTY_CART_CATEGORIES[locale];

    return (
      <section className="rounded-panel border border-border bg-surface p-6 shadow-card sm:p-8">
        <p className="text-body-md text-muted">{labels.empty}</p>

        <div className="mt-5">
          <Link
            href={categoriesPath(locale)}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button border border-accent bg-accent px-6 py-3 font-heading text-body-md font-bold tracking-heading text-contrast shadow-button transition-colors duration-hover-fast hover:border-accent-hover hover:bg-accent-hover"
          >
            <span>{labels.emptyCta ?? fallbackLabels.emptyCta}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="mt-8 border-t border-border pt-6">
          <h2 className="font-heading text-heading-sm font-bold text-text">
            {labels.emptyCategoriesHeading ?? fallbackLabels.emptyCategoriesHeading}
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {quickCategories.map((cat) => (
              <li key={cat.canonicalSlug}>
                <NativeCategoryLink
                  href={categoryPath(locale, cat.slug)}
                  className="group flex min-h-11 items-center justify-between gap-3 rounded-card border border-border bg-background px-4 py-3 font-heading text-body-md font-semibold text-text transition-colors duration-hover-fast hover:border-accent hover:bg-surface hover:text-accent-ink"
                >
                  <span>{cat.name}</span>
                  <span
                    aria-hidden="true"
                    className="text-muted transition-transform duration-hover-fast group-hover:translate-x-0.5 group-hover:text-accent-ink"
                  >
                    →
                  </span>
                </NativeCategoryLink>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <div>
      <ul className="space-y-3">
        {cart.map((item) => (
          <li
            key={item.variantId}
            className="flex gap-3 rounded-card border border-border bg-surface p-3 shadow-card sm:gap-5 sm:p-5"
          >
            <Link
              href={productPath(item.locale, item.slug)}
              className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-border bg-background sm:h-24 sm:w-24"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : null}
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={productPath(item.locale, item.slug)}
                    className="font-heading font-semibold leading-tight text-text hover:text-accent-hover"
                  >
                    {item.name}
                  </Link>
                  <p className="mt-1 text-xs text-muted sm:text-body-sm">{item.variantLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removeCartItem(item.variantId)}
                  aria-label={`${labels.remove}: ${item.name}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-background hover:text-red-600"
                >
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex h-11 items-center rounded-button border border-border">
                  <button
                    type="button"
                    aria-label={labels.decrease}
                    onClick={() => updateCartQuantity(item.variantId, item.quantity - 1)}
                    className="inline-flex h-11 w-11 items-center justify-center"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-8 text-center font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    aria-label={labels.increase}
                    onClick={() => updateCartQuantity(item.variantId, item.quantity + 1)}
                    className="inline-flex h-11 w-11 items-center justify-center"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="font-heading text-lg font-semibold text-text">
                  {formatPrice(item.priceCents * item.quantity, locale)}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6 rounded-card border border-border bg-surface p-4 shadow-card" aria-live="polite">
        <p className="text-sm font-semibold text-text">
          {remainingCents > 0
            ? labels.freeShippingProgress.replace("{amount}", formatPrice(remainingCents, locale))
            : labels.freeShippingReached}
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-accent transition-all duration-hover-fast"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
      <ShippingAddons locale={locale} country={country} subtotalCents={total} />
      <p className="mt-3 rounded-card border border-border bg-surface px-4 py-3 text-body-sm text-text">
        {locale === "nl" ? "Liever geen verzendkosten? Kies bij het afrekenen voor gratis afhalen bij De Notenman op de markt." : locale === "en" ? "Prefer to avoid shipping costs? Choose free pickup at De Notenman at the market during checkout." : "Vous préférez éviter les frais de livraison ? Choisissez le retrait gratuit chez De Notenman au marché lors du paiement."}
      </p>
      <div className="mt-4 flex items-center justify-between rounded-card bg-contrast px-5 py-4 text-surface">
        <span className="font-heading text-lg font-semibold">{labels.total}</span>
        <span className="font-heading text-xl font-semibold">{formatPrice(total, locale)}</span>
      </div>
      <Link
        href={checkoutPath(locale)}
        className="mt-4 flex min-h-11 items-center justify-center rounded-button border border-accent bg-accent px-6 py-3 font-heading tracking-heading text-contrast shadow-button transition-colors duration-hover-fast hover:border-accent-hover hover:bg-accent-hover"
      >
        {labels.checkout}
      </Link>
    </div>
  );
}
