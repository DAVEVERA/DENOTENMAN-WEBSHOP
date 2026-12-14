import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildCategoryNavigation,
  resolveKiloknallersNavCategory,
  type NavigationCategoryDto,
} from "../lib/categoryGroups";
import { CartPanel } from "../components/cart/CartPanel";
import { ProductOrderUsps } from "../components/product/ProductOrderUsps";
import { ProductDetailContent } from "../components/product/ProductDetailContent";
import type { ProductDetailDto } from "../lib/queries";
import { categories as categoriesPath } from "../lib/routes";
import nl from "../dictionaries/nl.json";
import en from "../dictionaries/en.json";
import fr from "../dictionaries/fr.json";

const sampleProduct: ProductDetailDto = {
  id: "prod-1",
  sku: "AM-1",
  slug: "amandelen",
  name: "Amandelen",
  description: "Verse amandelen.",
  descriptionHtml: null,
  shortDescription: "Verse amandelen.",
  shortDescriptionHtml: null,
  seoTitle: null,
  metaDescription: null,
  promotionText: null,
  basePriceCents: 350,
  regularBasePriceCents: 350,
  salePriceCents: null,
  hasVariablePrice: false,
  currency: "EUR",
  unit: "WEIGHT",
  isActive: true,
  images: [],
  variants: [
    {
      id: "v-1",
      sku: "AM-250",
      priceCents: 350,
      regularPriceCents: 350,
      salePriceCents: null,
      stock: 5,
      weightGrams: 250,
      preparation: "ROASTED",
      salting: "UNSALTED",
      coating: "NONE",
      label: "250 gram",
    },
  ],
  category: { slug: "noten", name: "Noten" },
  updatedAt: new Date("2026-08-18T00:00:00Z"),
  slugsByLocale: { nl: "amandelen" },
  attributes: [],
  recommendations: [],
};

test("B5: Kiloknallers resolves as a standalone top-level category for desktop and mobile nav", () => {
  const standardOnly = buildCategoryNavigation([
    {
      id: "noten",
      canonicalSlug: "noten",
      slug: "noten",
      name: "Noten",
      description: null,
      type: "STANDARD",
      parentId: null,
      sortOrder: 0,
    },
    {
      id: "kilo",
      canonicalSlug: "kiloknallers",
      slug: "kiloknallers",
      name: "Acties",
      description: null,
      type: "STANDARD",
      parentId: null,
      sortOrder: 1,
    },
  ]);

  assert.equal(standardOnly.promotional?.name, "Kiloknallers");
  assert.equal(standardOnly.categories.length, 1);

  const fallback = resolveKiloknallersNavCategory([] as NavigationCategoryDto[], undefined);
  assert.equal(fallback.name, "Kiloknallers");
  assert.equal(fallback.slug, "acties");

  const compactHeaderSource = readFileSync("components/layout/CompactHeader.tsx", "utf8");
  assert.match(compactHeaderSource, /resolveKiloknallersNavCategory\(categories, promotional\)/);
  assert.match(compactHeaderSource, /kiloknallersCategory\.name/);
  const mobileNavIndex = compactHeaderSource.indexOf('aria-label={dictionary.nav.categories}');
  const mobileKiloIndex = compactHeaderSource.indexOf("kiloknallersCategory.slug", mobileNavIndex);
  const mobileListIndex = compactHeaderSource.indexOf("<ul className=\"divide-y divide-border\">", mobileNavIndex);
  assert.ok(mobileKiloIndex > mobileNavIndex && mobileKiloIndex < mobileListIndex);
});

test("B6: empty cart renders title copy, prominent yellow assortment CTA and 6 category cards", () => {
  const nlMarkup = renderToStaticMarkup(
    <CartPanel
      locale="nl"
      country="NL"
      freeShippingThresholdCents={5000}
      labels={{
        empty: nl.cart.empty,
        emptyCta: nl.cart.emptyCta,
        emptyCategoriesHeading: nl.cart.emptyCategoriesHeading,
        total: nl.cart.total,
        checkout: nl.cart.checkout,
        remove: nl.cart.remove,
        decrease: nl.cart.decrease,
        increase: nl.cart.increase,
        freeShippingProgress: nl.cart.freeShippingProgress,
        freeShippingReached: nl.cart.freeShippingReached,
      }}
    />
  );

  assert.match(nlMarkup, /Nog niets in je winkelwagen\./);
  assert.match(nlMarkup, new RegExp(`href="${categoriesPath("nl")}"`));
  assert.match(nlMarkup, /Bekijk het assortiment/);
  assert.match(nlMarkup, /bg-accent/);
  assert.match(nlMarkup, /Of kies direct een categorie/);
  assert.match(nlMarkup, /sm:grid-cols-2/);
  for (const label of [
    "Noten",
    "Gedroogd fruit",
    "Chocolade &amp; Zoet",
    "Pitten &amp; zaden",
    "Snacks &amp; Zoutjes",
    "Bakken &amp; koken",
  ]) {
    assert.match(nlMarkup, new RegExp(label));
  }
  assert.ok((nlMarkup.match(/min-h-11/g) ?? []).length >= 6);
  assert.ok((nlMarkup.match(/→/g) ?? []).length >= 7);

  const enMarkup = renderToStaticMarkup(
    <CartPanel
      locale="en"
      country="NL"
      freeShippingThresholdCents={5000}
      labels={{
        empty: en.cart.empty,
        emptyCta: en.cart.emptyCta,
        emptyCategoriesHeading: en.cart.emptyCategoriesHeading,
        total: en.cart.total,
        checkout: en.cart.checkout,
        remove: en.cart.remove,
        decrease: en.cart.decrease,
        increase: en.cart.increase,
        freeShippingProgress: en.cart.freeShippingProgress,
        freeShippingReached: en.cart.freeShippingReached,
      }}
    />
  );
  assert.match(enMarkup, new RegExp(`href="${categoriesPath("en")}"`));
  assert.match(enMarkup, /Browse the assortment/);
  assert.match(enMarkup, /href="\/en\/category\/nuts"/);

  const frMarkup = renderToStaticMarkup(
    <CartPanel
      locale="fr"
      country="BE"
      freeShippingThresholdCents={7000}
      labels={{
        empty: fr.cart.empty,
        emptyCta: fr.cart.emptyCta,
        emptyCategoriesHeading: fr.cart.emptyCategoriesHeading,
        total: fr.cart.total,
        checkout: fr.cart.checkout,
        remove: fr.cart.remove,
        decrease: fr.cart.decrease,
        increase: fr.cart.increase,
        freeShippingProgress: fr.cart.freeShippingProgress,
        freeShippingReached: fr.cart.freeShippingReached,
      }}
    />
  );
  assert.match(frMarkup, new RegExp(`href="${categoriesPath("fr")}"`));
  assert.match(frMarkup, /Découvrir l’assortiment/);
  assert.match(frMarkup, /href="\/fr\/categorie\/noix"/);
});

test("B10: renders localized order USPs with amber icons on product detail and quick view", () => {
  const nlUsps = renderToStaticMarkup(<ProductOrderUsps locale="nl" />);
  assert.match(nlUsps, /Voor 12:00 besteld, binnen 24 uur verzonden/);
  assert.match(nlUsps, /Gratis verzending vanaf € 50 \(NL\) en € 70 \(BE\)/);
  assert.match(nlUsps, /Of gratis afhalen op de markt/);
  assert.match(nlUsps, /text-amber-600/);
  assert.equal((nlUsps.match(/<svg\b/g) ?? []).length, 3);

  const enUsps = renderToStaticMarkup(<ProductOrderUsps locale="en" />);
  assert.match(enUsps, /Ordered before 12:00, shipped within 24 hours/);
  assert.match(enUsps, /Free shipping from € 50 \(NL\) and € 70 \(BE\)/);
  assert.match(enUsps, /Or free pickup at the market/);

  const frUsps = renderToStaticMarkup(<ProductOrderUsps locale="fr" />);
  assert.match(frUsps, /Commandé avant 12h00, expédié sous 24 heures/);
  assert.match(frUsps, /Livraison gratuite dès 50 € \(NL\) et 70 € \(BE\)/);
  assert.match(frUsps, /Ou retrait gratuit au marché/);

  const detailHtml = renderToStaticMarkup(
    <ProductDetailContent data={sampleProduct} locale="nl" />
  );
  const orderIdx = detailHtml.indexOf("Bestellen");
  const uspIdx = detailHtml.indexOf("Voor 12:00 besteld, binnen 24 uur verzonden");
  const tabsIdx = detailHtml.indexOf("Omschrijving");
  assert.ok(orderIdx > -1 && uspIdx > orderIdx && tabsIdx > uspIdx);

  const quickViewSource = readFileSync("components/product/ProductQuickView.tsx", "utf8");
  assert.match(quickViewSource, /<ProductOrderUsps locale=\{locale\} compact \/>/);
});
