import assert from "node:assert/strict";
import test from "node:test";
import {
  bannerMatchesPath,
  extractCategorySlugFromPath,
  normalizeCategoryTargetSlug,
} from "../lib/marketing/banner-placement";

test("campaign banners appear only on their intended storefront pages", () => {
  assert.equal(bannerMatchesPath("PAGE", "/nl/products/amandelen", "/nl/products/amandelen"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/products/amandelen", "/nl/products/pecannoten"), false);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl/cart"), false);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/fr/categories/noix"), true);
});

test("category banners without targetPath match all category pages across nl, en, fr", () => {
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categories"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categories/noten"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/en/categories/nuts"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/fr/categories/noix"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/products/amandelen"), false);
});

test("category banners with targetPath match only that category across nl, en, fr", () => {
  const nutsSlugs = new Set(["noten", "nuts", "noix"]);
  const seedsSlugs = new Set(["zaden", "seeds", "graines"]);

  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categories/noten", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/en/categories/nuts", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/fr/categories/noix", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/nl/categories/noten", "/fr/categories/noix", nutsSlugs), true);

  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categories/zaden", seedsSlugs), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/fr/categories/graines", seedsSlugs), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categories"), false);
});

test("category path extraction and normalization handle locale prefixes and trailing slashes", () => {
  assert.equal(extractCategorySlugFromPath("/nl/categories/noten"), "noten");
  assert.equal(extractCategorySlugFromPath("/fr/categories/noix/"), "noix");
  assert.equal(extractCategorySlugFromPath("/nl/categories"), null);
  assert.equal(normalizeCategoryTargetSlug("/categories/noten"), "noten");
  assert.equal(normalizeCategoryTargetSlug("/en/categories/nuts/"), "nuts");
  assert.equal(normalizeCategoryTargetSlug("/nl/products/amandelen"), null);
});
