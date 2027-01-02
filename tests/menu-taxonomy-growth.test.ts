import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildCategoryNavigation, findGiftRootCategory } from "../lib/categoryGroups";
import { categorySubmenu, driedFruitSubcategories } from "../lib/category-submenu";
import { giftRootSlugAliases, storefrontMenuRootOrder } from "../lib/storefront-menu-taxonomy";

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
