import assert from "node:assert/strict";
import test from "node:test";
import {
  bannerMatchesPath,
  buildCategoryTargetPath,
  canonicalizeStorefrontPath,
  extractCategorySlugFromPath,
  isBannerWithinSchedule,
  normalizeCategoryTargetSlug,
  parseBannerScheduleDate,
} from "../lib/marketing/banner-placement";

test("homepage banners match /nl, /en, /fr (with or without trailing slash) only", () => {
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl/"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/en"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/en/"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/fr"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/fr/"), true);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl/cart"), false);
  assert.equal(bannerMatchesPath("HOMEPAGE", null, "/nl/categorie/noten"), false);
});

test("page banners match exact paths, trailing slashes, and localized vs physical segments", () => {
  assert.equal(bannerMatchesPath("PAGE", "/nl/products/amandelen", "/nl/products/amandelen"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/products/amandelen", "/nl/producten/amandelen"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/producten/amandelen/", "/nl/producten/amandelen"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/categories/noten", "/nl/categorie/noten"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/pages/over-ons", "/nl/paginas/over-ons"), true);
  assert.equal(bannerMatchesPath("PAGE", "/nl/products/amandelen", "/nl/products/pecannoten"), false);
  assert.equal(bannerMatchesPath("PAGE", null, "/nl/producten/amandelen"), false);
});

test("category banners without targetPath match all localized and legacy category pages across nl, en, fr", () => {
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categorie"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categorie/noten"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categorie/notenmixen"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/en/category"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/en/category/nuts"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/fr/categorie"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/fr/categorie/noix"), true);

  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categories"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/categories/noten"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/en/categories/nuts"), true);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/fr/categories/noix"), true);

  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/products/amandelen"), false);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl/producten/amandelen"), false);
  assert.equal(bannerMatchesPath("CATEGORY", null, "/nl"), false);
});

test("category banners with targetPath match only that category across localized and legacy paths", () => {
  const nutsSlugs = new Set(["noten", "nuts", "noix"]);
  const mixSlugs = new Set(["notenmixen", "nut-mixes", "melanges-de-noix"]);
  const seedsSlugs = new Set(["zaden", "seeds", "graines"]);

  // Canonical stored targetPath /categories/noten against real localized URLs
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categorie/noten", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categorie/noten/", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/en/category/nuts", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/fr/categorie/noix", nutsSlugs), true);

  // Legacy /categories/ URLs still work too
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categories/noten", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/en/categories/nuts", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/fr/categories/noix", nutsSlugs), true);

  // Localized targetPaths also normalize and match
  assert.equal(bannerMatchesPath("CATEGORY", "/nl/categorie/noten", "/fr/categorie/noix", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/categorie/notenmixen", "/nl/categorie/notenmixen", mixSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/en/category/nuts", "/nl/categorie/noten", nutsSlugs), true);
  assert.equal(bannerMatchesPath("CATEGORY", "/nl/categories/noten", "/fr/categories/noix", nutsSlugs), true);

  // Case-insensitive slug match
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/Noten", "/nl/categorie/noten", nutsSlugs), true);

  // Must not match other categories or the category index
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categorie/notenmixen", mixSlugs), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categorie/zaden", seedsSlugs), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/fr/categorie/graines", seedsSlugs), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categorie"), false);
  assert.equal(bannerMatchesPath("CATEGORY", "/categories/noten", "/nl/categories"), false);
});

test("category path extraction and normalization handle localized segments, locale prefixes and trailing slashes", () => {
  assert.equal(extractCategorySlugFromPath("/nl/categorie/noten"), "noten");
  assert.equal(extractCategorySlugFromPath("/nl/categorie/notenmixen/"), "notenmixen");
  assert.equal(extractCategorySlugFromPath("/en/category/nuts"), "nuts");
  assert.equal(extractCategorySlugFromPath("/fr/categorie/noix/"), "noix");
  assert.equal(extractCategorySlugFromPath("/nl/categories/noten"), "noten");
  assert.equal(extractCategorySlugFromPath("/fr/categories/noix/"), "noix");
  assert.equal(extractCategorySlugFromPath("/nl/categorie"), null);
  assert.equal(extractCategorySlugFromPath("/en/category"), null);
  assert.equal(extractCategorySlugFromPath("/nl/categories"), null);

  assert.equal(normalizeCategoryTargetSlug("/categories/noten"), "noten");
  assert.equal(normalizeCategoryTargetSlug("/categorie/noten"), "noten");
  assert.equal(normalizeCategoryTargetSlug("/category/nuts/"), "nuts");
  assert.equal(normalizeCategoryTargetSlug("/nl/categorie/noten"), "noten");
  assert.equal(normalizeCategoryTargetSlug("/en/categories/nuts/"), "nuts");
  assert.equal(normalizeCategoryTargetSlug("/fr/categorie/noix"), "noix");
  assert.equal(normalizeCategoryTargetSlug("/nl/products/amandelen"), null);

  assert.equal(buildCategoryTargetPath("/nl/categorie/noten"), "/categories/noten");
  assert.equal(buildCategoryTargetPath("notenmixen"), "/categories/notenmixen");
  assert.equal(canonicalizeStorefrontPath("/nl/categories/noten/"), "/nl/categorie/noten");
  assert.equal(canonicalizeStorefrontPath("/en/categories/nuts"), "/en/category/nuts");
});

test("promotion banners match promotion routes across nl, en, fr", () => {
  assert.equal(bannerMatchesPath("PROMOTION", null, "/nl/acties"), true);
  assert.equal(bannerMatchesPath("PROMOTION", null, "/nl/acties/zomer"), true);
  assert.equal(bannerMatchesPath("PROMOTION", null, "/en/promotions"), true);
  assert.equal(bannerMatchesPath("PROMOTION", null, "/fr/promotions-fr"), true);
  assert.equal(bannerMatchesPath("PROMOTION", null, "/nl/categorie/noten"), false);
});

test("banner schedule parsing and matching treat date-only and UTC-midnight endsAt as inclusive through end of day", () => {
  const start = parseBannerScheduleDate("2026-04-16", "start");
  const end = parseBannerScheduleDate("2026-04-16", "end");
  assert.ok(start instanceof Date);
  assert.ok(end instanceof Date);
  assert.equal(start.toISOString(), "2026-04-16T00:00:00.000Z");
  assert.equal(end.toISOString(), "2026-04-16T23:59:59.999Z");

  // Same-day banner is active midday on 2026-04-16
  assert.equal(
    isBannerWithinSchedule(start, end, Date.parse("2026-04-16T14:00:00.000Z")),
    true
  );
  // Inactive the next day
  assert.equal(
    isBannerWithinSchedule(start, end, Date.parse("2026-04-17T00:00:00.000Z")),
    false
  );

  // Legacy DB banner saved with UTC midnight endsAt is still active throughout that end date
  assert.equal(
    isBannerWithinSchedule("2026-04-01T00:00:00.000Z", "2026-04-16T00:00:00.000Z", Date.parse("2026-04-16T22:30:00.000Z")),
    true
  );
  assert.equal(
    isBannerWithinSchedule("2026-04-01T00:00:00.000Z", "2026-04-16T00:00:00.000Z", Date.parse("2026-04-17T00:00:00.000Z")),
    false
  );

  // Explicit non-midnight endsAt is respected exactly
  assert.equal(
    isBannerWithinSchedule(null, "2026-04-16T12:00:00.000Z", Date.parse("2026-04-16T12:00:01.000Z")),
    false
  );

  // Future startsAt is not active yet
  assert.equal(
    isBannerWithinSchedule("2026-04-20T00:00:00.000Z", null, Date.parse("2026-04-16T14:00:00.000Z")),
    false
  );

  // Invalid date returns error sentinel
  assert.deepEqual(parseBannerScheduleDate("not-a-date", "end"), { error: true });
});
