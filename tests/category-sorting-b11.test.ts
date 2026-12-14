import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  resolveProductCategorySortOrder,
  sortCatalogCandidates,
  sortCategoryProducts,
} from "../lib/catalog-sort";

test("sortCategoryProducts places manual sortOrder 0 above alphabetically earlier products", () => {
  const ordered = sortCategoryProducts(
    [
      { product: { id: "p-amandel", name: "Amandelen" }, sortOrder: 1 },
      { product: { id: "p-cashew", name: "Cashewnoten" }, sortOrder: 1 },
      { product: { id: "p-kerstboom", name: "Kerstboom" }, sortOrder: 0 },
      { product: { id: "p-walnoot", name: "Walnoten" }, sortOrder: 2 },
    ],
    "nl"
  );

  assert.deepEqual(
    ordered.map((product) => product.id),
    ["p-kerstboom", "p-amandel", "p-cashew", "p-walnoot"]
  );
});

test("resolveProductCategorySortOrder prefers direct category link and falls back to lowest descendant sortOrder", () => {
  const links = [
    { categoryId: "cat-cadeaus", sortOrder: 4 },
    { categoryId: "cat-kerst", sortOrder: 0 },
    { categoryId: "cat-kiloknallers", sortOrder: 7 },
  ];

  assert.equal(
    resolveProductCategorySortOrder(links, "cat-kerst", ["cat-kerst"]),
    0
  );
  assert.equal(
    resolveProductCategorySortOrder(links, "cat-cadeaus", ["cat-cadeaus", "cat-kerst"]),
    4
  );
  assert.equal(
    resolveProductCategorySortOrder(
      [{ categoryId: "cat-kerst", sortOrder: 0 }],
      "cat-cadeaus",
      ["cat-cadeaus", "cat-kerst"]
    ),
    0
  );
  assert.equal(
    resolveProductCategorySortOrder([], "cat-cadeaus", ["cat-cadeaus"]),
    Number.MAX_SAFE_INTEGER
  );
});

test("sortCatalogCandidates honors manual sortOrder for default POPULAR sort when scoped to a category", () => {
  const candidates = [
    { product: { id: "amandel" }, id: "amandel", name: "Amandelen", priceCents: 499, soldQuantity: 50, viewCount: 200, sortOrder: 1 },
    { product: { id: "kerstboom" }, id: "kerstboom", name: "Kerstboom", priceCents: 1499, soldQuantity: 0, viewCount: 1, sortOrder: 0 },
    { product: { id: "cashew" }, id: "cashew", name: "Cashewnoten", priceCents: 399, soldQuantity: 20, viewCount: 50, sortOrder: 1 },
  ];

  assert.deepEqual(
    sortCatalogCandidates(candidates, "POPULAR", "nl").map((item) => item.id),
    ["kerstboom", "amandel", "cashew"]
  );
  assert.deepEqual(
    sortCatalogCandidates(candidates, "PRICE_ASC", "nl").map((item) => item.id),
    ["cashew", "amandel", "kerstboom"]
  );
});

test("queries and admin product routes wire manual sortOrder shifting and cache invalidation", () => {
  const queries = readFileSync("lib/queries.ts", "utf8");
  const patchRoute = readFileSync("app/api/admin/products/[id]/route.ts", "utf8");
  const createRoute = readFileSync("app/api/admin/products/route.ts", "utf8");

  assert.match(queries, /sortCategoryProducts\(/);
  assert.match(queries, /resolveProductCategorySortOrder\(/);
  assert.match(patchRoute, /sortOrder:\s*\{\s*increment:\s*1\s*\}/);
  assert.match(patchRoute, /revalidateProductStorefront\(/);
  assert.match(createRoute, /sortOrder:\s*\{\s*increment:\s*1\s*\}/);
  assert.match(createRoute, /revalidateProductStorefront\(/);
});
