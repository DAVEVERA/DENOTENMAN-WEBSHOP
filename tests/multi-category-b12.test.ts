import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  addCategoryPathToAssignments,
  extractAssignedCategoryLeaves,
  formatCategoryBreadcrumb,
  removeCategoryPathFromAssignments,
  setPrimaryCategoryInAssignments,
  updateCategorySortOrderInAssignments,
  type AdminCategoryOption,
} from "../lib/admin-product-categories";
import { productAdminInputSchema } from "../lib/admin-product-schema";

const sampleCategories: AdminCategoryOption[] = [
  { id: "cnoten0000000000000000001", name: "Noten", parentId: null },
  { id: "cmixen0000000000000000002", name: "Notenmixen", parentId: "cnoten0000000000000000001" },
  { id: "ckilo00000000000000000003", name: "Kiloknallers", parentId: null },
  { id: "ccadeau000000000000000004", name: "Cadeaus", parentId: null },
  { id: "ckerst0000000000000000005", name: "Kerst", parentId: "ccadeau000000000000000004" },
];

test("product can be linked to multiple categories (Notenmixen and Kiloknallers) with automatic ancestors", () => {
  const first = addCategoryPathToAssignments([], "cmixen0000000000000000002", sampleCategories);
  assert.equal(first.added, true);
  assert.equal(first.limitExceeded, false);
  assert.deepEqual(
    first.assignments.map(({ categoryId, isPrimary }) => ({ categoryId, isPrimary })),
    [
      { categoryId: "cnoten0000000000000000001", isPrimary: false },
      { categoryId: "cmixen0000000000000000002", isPrimary: true },
    ]
  );

  const second = addCategoryPathToAssignments(
    first.assignments,
    "ckilo00000000000000000003",
    sampleCategories
  );
  assert.equal(second.added, true);
  assert.deepEqual(
    second.assignments.map(({ categoryId, isPrimary }) => ({ categoryId, isPrimary })),
    [
      { categoryId: "cnoten0000000000000000001", isPrimary: false },
      { categoryId: "cmixen0000000000000000002", isPrimary: true },
      { categoryId: "ckilo00000000000000000003", isPrimary: false },
    ]
  );

  const leaves = extractAssignedCategoryLeaves(second.assignments, sampleCategories);
  assert.deepEqual(
    leaves.map((leaf) => formatCategoryBreadcrumb(leaf.categoryId, sampleCategories)),
    ["Noten › Notenmixen", "Kiloknallers"]
  );
});

test("primary category switching, per-category position, and removing a category path preserve valid state", () => {
  const withNoten = addCategoryPathToAssignments([], "cmixen0000000000000000002", sampleCategories).assignments;
  const withBoth = addCategoryPathToAssignments(withNoten, "ckilo00000000000000000003", sampleCategories).assignments;

  const promoted = setPrimaryCategoryInAssignments(withBoth, "ckilo00000000000000000003");
  assert.equal(promoted.filter((item) => item.isPrimary).length, 1);
  assert.equal(
    promoted.find((item) => item.categoryId === "ckilo00000000000000000003")?.isPrimary,
    true
  );

  const positioned = updateCategorySortOrderInAssignments(
    promoted,
    "cmixen0000000000000000002",
    0,
    sampleCategories,
    { prioritizePosition: true }
  );
  assert.equal(
    positioned.find((item) => item.categoryId === "cmixen0000000000000000002")?.prioritizePosition,
    true
  );
  assert.equal(
    positioned.find((item) => item.categoryId === "cnoten0000000000000000001")?.sortOrder,
    0
  );

  const afterRemovingPrimary = removeCategoryPathFromAssignments(
    positioned,
    "ckilo00000000000000000003",
    sampleCategories
  );
  assert.deepEqual(
    afterRemovingPrimary.map(({ categoryId, isPrimary }) => ({ categoryId, isPrimary })),
    [
      { categoryId: "cnoten0000000000000000001", isPrimary: false },
      { categoryId: "cmixen0000000000000000002", isPrimary: true },
    ]
  );
});

test("schema accepts multi-category payload with prioritizePosition and storefront Kiloknallers includes explicit links", () => {
  const parsed = productAdminInputSchema.safeParse({
    sku: "MIX-1000",
    slug: "luxe-notenmix",
    basePriceCents: 1295,
    salePriceCents: null,
    unit: "WEIGHT",
    isActive: true,
    translations: [
      {
        locale: "nl",
        slug: "luxe-notenmix",
        name: "Luxe Notenmix",
        shortDescription: null,
        description: null,
        descriptionHtml: null,
        seoTitle: null,
        metaDescription: null,
        promotionText: null,
      },
    ],
    categories: [
      { categoryId: "cnoten0000000000000000001", isPrimary: false, sortOrder: 0 },
      { categoryId: "cmixen0000000000000000002", isPrimary: true, sortOrder: 0, prioritizePosition: true },
      { categoryId: "ckilo00000000000000000003", isPrimary: false, sortOrder: 1 },
    ],
    categoryPlacementMode: "manual",
    recommendationIds: [],
    variants: [],
  });
  assert.equal(parsed.success, true);

  const queries = readFileSync("lib/queries.ts", "utf8");
  assert.match(
    queries,
    /isKiloknallerCategory\(category\.slug\)[\s\S]*OR:\s*\[\s*kiloknallerProductWhere,\s*\{\s*productCategories:\s*\{\s*some:/
  );
});
