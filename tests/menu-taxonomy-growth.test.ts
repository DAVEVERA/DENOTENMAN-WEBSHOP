import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildCategoryNavigation, findGiftRootCategory } from "../lib/categoryGroups";
import { categorySubmenu, driedFruitSubcategories } from "../lib/category-submenu";
import { giftRootSlugAliases, storefrontMenuRootOrder } from "../lib/storefront-menu-taxonomy";
import {
  getChocolatePlacementForProductSku,
  getNutFamilyForProductSku,
  getSeedPlacementForProductSku,
} from "../lib/catalog-taxonomy";

const source = (
  canonicalSlug: string,
  overrides: Partial<{ parentId: string | null; sortOrder: number; name: string }> = {}
) => ({
  id: canonicalSlug,
  canonicalSlug,
  slug: canonicalSlug,
  name: overrides.name ?? canonicalSlug,
  description: null,
  type: "STANDARD" as const,
  parentId: overrides.parentId ?? null,
  sortOrder: overrides.sortOrder ?? 0,
});

const driedFruitChildren = [
  "dadels",
  "rozijnen-krenten",
  "vijgen",
  "pruimen",
  "abrikozen",
  "bessen-cranberry-s",
  "mango-tropisch-fruit",
];

test("the taxonomy script defines every dried-fruit subcategory under Gedroogd fruit", async () => {
  const script = await readFile("scripts/sync-menu-taxonomy.ts", "utf8");

  for (const slug of driedFruitChildren) {
    assert.match(
      script,
      new RegExp(`slug: "${slug}", parentSlug: "gedroogd-fruit"`),
      `${slug} must be a child of gedroogd-fruit`
    );
  }
  assert.match(script, /slug: "borrelnootjes", parentSlug: "snacks-zoutjes"/);
  assert.match(script, /slug: "cadeaus", parentSlug: null/);
});

test("categories an admin fills by hand are never stripped of their product links by a later sync", async () => {
  const script = await readFile("scripts/sync-menu-taxonomy.ts", "utf8");

  for (const slug of [...driedFruitChildren, "borrelnootjes", "cadeaus"]) {
    assert.match(
      script,
      new RegExp(`slug: "${slug}"[^\\n]*curated: true`),
      `${slug} must be marked curated`
    );
  }
  assert.match(script, /const curatedCategoryIds = new Set\(/);
  assert.match(script, /!curatedCategoryIds\.has\(id as string\)/);
});

test("Cadeaus is a year-round main category, found by role rather than by one hard-coded slug", () => {
  assert.ok(storefrontMenuRootOrder.includes("cadeaus"));
  assert.ok(giftRootSlugAliases.includes("cadeaus"));
  // The catalogue's pre-existing row may still be the singular slug.
  assert.ok(giftRootSlugAliases.includes("cadeau"));

  const { categories } = buildCategoryNavigation([
    source("noten"),
    source("cadeau", { sortOrder: 8, name: "Cadeaus" }),
  ]);

  assert.equal(findGiftRootCategory(categories)?.name, "Cadeaus");
  assert.equal(findGiftRootCategory(buildCategoryNavigation([source("noten")]).categories), undefined);
});

test("Gedroogd fruit shows its real subcategories, and only falls back to search links without them", () => {
  const withChildren = buildCategoryNavigation([
    source("gedroogd-fruit"),
    ...driedFruitChildren.map((slug, index) =>
      source(slug, { parentId: "gedroogd-fruit", sortOrder: index + 1 })
    ),
  ]);

  assert.deepEqual(
    categorySubmenu(withChildren.categories, "gedroogd-fruit", "nl").items.map((item) => item.key),
    driedFruitChildren
  );

  const withoutChildren = buildCategoryNavigation([source("gedroogd-fruit")]);
  assert.equal(
    categorySubmenu(withoutChildren.categories, "gedroogd-fruit", "nl").items.length,
    driedFruitSubcategories.length
  );
});

test("the header shows the gift button next to Kiloknallers, on desktop and on mobile", async () => {
  const header = await readFile("components/layout/CompactHeader.tsx", "utf8");

  assert.match(header, /findGiftRootCategory/);
  assert.match(header, /gift: giftCategory/);
  // Once on the desktop bar, once in the mobile sheet.
  assert.equal(header.match(/giftCategory \? \(/g)?.length, 2);
  assert.match(header, /withChildrenOrSearch\(driedFruit, driedFruitSubcategories, locale\)/);
});

test("products added after the original taxonomy list have a family too", () => {
  // These were live in the catalogue while the list still stopped at NOT-1024,
  // which made the taxonomy sync refuse to run at all.
  assert.equal(getNutFamilyForProductSku("NOT-1025-1000"), "cashewnoten");
  assert.equal(getNutFamilyForProductSku("NOT-1026-1000"), "macadamias");
  assert.equal(getNutFamilyForProductSku("NOT-1027-1000"), "amandelen");
  assert.equal(getNutFamilyForProductSku("NOT-1028"), "pistachenoten");
  assert.equal(getSeedPlacementForProductSku("PIT-7014"), "pijnboompitten");
  // The 250 g marzipan follows the 500 g sibling that was already placed.
  assert.equal(getChocolatePlacementForProductSku("CHO-5009-250"), "snoep-nougat");
  for (const sku of ["CHO-5032-250", "CHO-5035-250", "CHO-5037", "CHO-5041", "CHO-5045"]) {
    assert.equal(getChocolatePlacementForProductSku(sku), "chocolade", sku);
  }
});

test("an uncategorised product reports the whole list and never blocks a release", async () => {
  const script = await readFile("scripts/sync-menu-taxonomy.ts", "utf8");

  // Every unplaceable SKU is collected before anything is thrown.
  assert.match(script, /const unmapped: Array<\{ sku: string; reason: string \}> = \[\];/);
  assert.match(script, /hebben geen plek in de menutaxonomie/);
  // Strict by default, lenient only when the release asks for it.
  assert.match(script, /const skipUnmapped = process\.argv\.includes\("--skip-unmapped"\);/);
  assert.match(script, /if \(!skipUnmapped\) \{/);
  assert.match(script, /console\.warn\(/);

  const pipeline = await readFile("cloudbuild-trigger.yaml", "utf8");
  assert.match(pipeline, /sync-menu-taxonomy\.ts --apply --skip-unmapped/);
});
