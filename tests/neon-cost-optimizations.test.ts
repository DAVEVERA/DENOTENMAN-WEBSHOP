import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolveRuntimeDatabaseUrl } from "../lib/prisma";

test("admin notifications polling respects visibility, 5-minute interval and inactivity timeout", () => {
  const source = readFileSync(
    "components/admin-panel/BusinessNotificationsDropdown.tsx",
    "utf8"
  );

  assert.match(source, /POLL_INTERVAL_MS\s*=\s*5 \* 60_000/);
  assert.match(source, /INACTIVITY_TIMEOUT_MS\s*=\s*15 \* 60_000/);
  assert.match(source, /document\.visibilityState\s*===\s*"visible"/);
  assert.match(source, /addEventListener\("visibilitychange"/);
  assert.doesNotMatch(source, /setInterval\(load,\s*60_000\)/);
});

test("catalog queries use tagged unstable_cache and admin mutations revalidate tags", () => {
  const cacheHelper = readFileSync("lib/catalog-cache.ts", "utf8");
  const queries = readFileSync("lib/queries.ts", "utf8");
  const productRevalidation = readFileSync("lib/product-revalidation.ts", "utf8");
  const categoryRevalidation = readFileSync("lib/category-revalidation.ts", "utf8");
  const aiAuditApply = readFileSync("app/api/admin/products/[id]/audit/apply/route.ts", "utf8");
  const aiMetadataActions = readFileSync("app/admin/(dashboard)/ai-vindbaarheid/actions.ts", "utf8");

  assert.match(cacheHelper, /CATALOG_CACHE_REVALIDATE_SECONDS\s*=\s*300/);
  assert.match(cacheHelper, /unstable_cache/);
  assert.match(cacheHelper, /revalidateTag\(tag,\s*"max"\)/);
  assert.match(queries, /withCatalogCache/);
  assert.match(productRevalidation, /revalidateCatalogTags/);
  assert.match(categoryRevalidation, /revalidateCatalogTags/);
  assert.match(aiAuditApply, /revalidateCatalogTags/);
  assert.match(aiMetadataActions, /revalidateCatalogTags/);
});

test("storefront banners deduplicate client requests, cache responses and revalidate on admin writes", () => {
  const client = readFileSync("components/marketing/StorefrontCampaignBanners.tsx", "utf8");
  const route = readFileSync("app/api/storefront/banners/route.ts", "utf8");
  const adminListRoute = readFileSync("app/api/admin/marketing/banners/route.ts", "utf8");
  const adminItemRoute = readFileSync("app/api/admin/marketing/banners/[id]/route.ts", "utf8");

  assert.match(client, /inFlightRequests/);
  assert.match(client, /bannerCache/);
  assert.match(route, /unstable_cache/);
  assert.match(route, /s-maxage=300/);
  assert.doesNotMatch(route, /Cache-Control[^\n]*no-store/);
  assert.match(adminListRoute, /revalidateStorefrontBanners/);
  assert.match(adminItemRoute, /revalidateStorefrontBanners/);
});

test("resolveRuntimeDatabaseUrl sets Cloud Run connection_limit only when missing", () => {
  const neonPoolerUrl =
    "postgresql://user:pass@ep-example-pooler.eu-central-1.aws.neon.tech/neondb?pgbouncer=true&sslmode=require";

  const cloudRunResolved = resolveRuntimeDatabaseUrl(neonPoolerUrl, {
    NODE_ENV: "production",
    K_SERVICE: "denotenman-webshop",
  });
  assert.ok(cloudRunResolved);
  const parsed = new URL(cloudRunResolved);
  assert.equal(parsed.searchParams.get("connection_limit"), "5");
  assert.equal(parsed.searchParams.get("pool_timeout"), "30");
  assert.equal(parsed.searchParams.get("pgbouncer"), "true");

  const explicitLimitUrl = `${neonPoolerUrl}&connection_limit=3&pool_timeout=15`;
  const preserved = resolveRuntimeDatabaseUrl(explicitLimitUrl, {
    NODE_ENV: "production",
    K_SERVICE: "denotenman-webshop",
  });
  assert.ok(preserved);
  const preservedParsed = new URL(preserved);
  assert.equal(preservedParsed.searchParams.get("connection_limit"), "3");
  assert.equal(preservedParsed.searchParams.get("pool_timeout"), "15");

  const localUrl = "postgresql://denotenman:denotenman@127.0.0.1:15432/denotenman_dev";
  assert.equal(
    resolveRuntimeDatabaseUrl(localUrl, { NODE_ENV: "development" }),
    localUrl
  );
});
