import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  VARIANT_ORDER_ATTRIBUTE_KEY,
  parseVariantOrder,
  serializeVariantOrder,
  sortProductVariants,
} from "../lib/variant-order";

test("sortProductVariants matches admin SKU order by default regardless of weightGrams", () => {
  const variants = [
    { id: "v5", sku: "KERST-5", label: "Gebrande Cashewnoten gezouten", weightGrams: 250 },
    { id: "v2", sku: "KERST-2", label: "Gebrande gemengde noten ongezouten", weightGrams: 300 },
    { id: "v1", sku: "KERST-1", label: "Elitehaver 300g", weightGrams: 300 },
    { id: "v4", sku: "KERST-4", label: "Amandelen", weightGrams: 200 },
    { id: "v3", sku: "KERST-3", label: "Walnoten", weightGrams: 300 },
  ];

  assert.deepEqual(
    sortProductVariants(variants).map((variant) => variant.sku),
    ["KERST-1", "KERST-2", "KERST-3", "KERST-4", "KERST-5"]
  );
});

test("sortProductVariants respects explicit admin variantOrder attribute and appends new SKUs deterministically", () => {
  const ordered = serializeVariantOrder(["KERST-3", "KERST-1", "KERST-5"]);
  const parsed = parseVariantOrder(ordered);
  assert.deepEqual(parsed, ["KERST-3", "KERST-1", "KERST-5"]);

  const variants = [
    { id: "v5", sku: "KERST-5", weightGrams: 200 },
    { id: "v2", sku: "KERST-2", weightGrams: 300 },
    { id: "v1", sku: "KERST-1", weightGrams: 500 },
    { id: "v4", sku: "KERST-4", weightGrams: 250 },
    { id: "v3", sku: "KERST-3", weightGrams: 1000 },
  ];

  assert.deepEqual(
    sortProductVariants(variants, parsed).map((variant) => variant.sku),
    ["KERST-3", "KERST-1", "KERST-5", "KERST-2", "KERST-4"]
  );
});

test("parseVariantOrder tolerates invalid JSON, blanks and case-insensitive duplicates", () => {
  assert.deepEqual(parseVariantOrder(null), []);
  assert.deepEqual(parseVariantOrder("not-json"), []);
  assert.deepEqual(parseVariantOrder("{}"), []);
  assert.deepEqual(
    parseVariantOrder(JSON.stringify([" SKU-1 ", "sku-1", "", 42, "SKU-2"])),
    ["SKU-1", "SKU-2"]
  );
});

test("storefront variant components preserve server order instead of re-sorting by weightGrams", () => {
  const rows = readFileSync("components/product/VariantRows.tsx", "utf8");
  const selector = readFileSync("components/product/VariantSelector.tsx", "utf8");
  const quickView = readFileSync("components/product/ProductQuickView.tsx", "utf8");
  const queries = readFileSync("lib/queries.ts", "utf8");
  const adminPage = readFileSync("app/admin/(dashboard)/producten/[id]/page.tsx", "utf8");

  assert.doesNotMatch(rows, /left\.weightGrams\s*-\s*right\.weightGrams/);
  assert.doesNotMatch(selector, /left\.weightGrams\s*-\s*right\.weightGrams/);
  assert.doesNotMatch(quickView, /left\.weightGrams\s*-\s*right\.weightGrams/);
  assert.match(queries, /sortProductVariants\(/);
  assert.match(queries, /attr\.key !== VARIANT_ORDER_ATTRIBUTE_KEY/);
  assert.match(queries, /orderBy:\s*\[\{\s*sku:\s*"asc"\s*\},\s*\{\s*id:\s*"asc"\s*\}\]/);
  assert.match(adminPage, /sortProductVariants\(/);
  assert.equal(VARIANT_ORDER_ATTRIBUTE_KEY, "variantOrder");
});
