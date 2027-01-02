import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BUSINESS_PORTAL_ROLES,
  GENERAL_BUSINESS_ENVIRONMENT_PATH,
  VEP_PORTAL_SLUG,
  businessEnvironmentPath,
  businessPortalPath,
  canOpenBusinessPortal,
  fillBlanks,
  isPlaceholderBusinessEmail,
  placeholderBusinessEmail,
} from "../lib/business-portals";

test("a portal is closed to staff and open to owners and admins", () => {
  assert.deepEqual([...BUSINESS_PORTAL_ROLES], ["OWNER", "ADMIN"]);
  assert.equal(canOpenBusinessPortal("OWNER"), true);
  assert.equal(canOpenBusinessPortal("ADMIN"), true);
  assert.equal(canOpenBusinessPortal("STAFF"), false);
});

test("every environment keeps its accounts behind its own path", () => {
  assert.equal(businessEnvironmentPath(null), GENERAL_BUSINESS_ENVIRONMENT_PATH);
  assert.equal(businessEnvironmentPath(VEP_PORTAL_SLUG), businessPortalPath(VEP_PORTAL_SLUG));
  assert.equal(businessPortalPath(VEP_PORTAL_SLUG), "/admin/zakelijk/portaal/pannenkoekenrestaurants");
});

test("a prepared account gets a reserved address that can never be delivered", () => {
  const address = placeholderBusinessEmail("lid-210309-pannenkoe-alphen");
  assert.match(address, /@vep\.invalid$/);
  assert.equal(isPlaceholderBusinessEmail(address), true);
  assert.equal(isPlaceholderBusinessEmail("INFO@VEP.INVALID"), true);
  assert.equal(isPlaceholderBusinessEmail("info@pannenkoekenrestaurants.nl"), false);
  // The local part is sanitized, so an odd register reference still yields a
  // syntactically valid address.
  assert.equal(placeholderBusinessEmail("lid/210 404 (a)"), "lid-210-404-a@vep.invalid");
  assert.equal(placeholderBusinessEmail("///"), "onbekend@vep.invalid");
});

test("the member register is complete enough to prepare an account from", async () => {
  const register = JSON.parse(await readFile("content/vep-restaurants.json", "utf8")) as {
    source: string;
    umbrella: Record<string, string>;
    restaurants: Array<Record<string, string | null>>;
  };

  assert.match(register.source, /pannenkoekenrestaurants\.nl/);
  assert.equal(register.restaurants.length, 88);

  const refs = register.restaurants.map((entry) => entry.ref);
  assert.equal(new Set(refs).size, refs.length, "the register key must be unique");

  for (const entry of register.restaurants) {
    assert.ok(entry.name, "every member needs a name");
    assert.ok(entry.street, `${entry.name} needs a street`);
    assert.ok(entry.houseNumber, `${entry.name} needs a house number`);
    assert.ok(entry.city, `${entry.name} needs a city`);
    assert.match(String(entry.postalCode), /^[1-9][0-9]{3} ?[A-Z]{2}$/, `${entry.name} postal code`);
    assert.ok(entry.phone, `${entry.name} needs a phone number`);
  }

  // Unique placeholder addresses, because active business e-mails are unique.
  const emails = register.restaurants.map((entry) =>
    placeholderBusinessEmail(`lid-${entry.memberNumber}-${entry.ref}`)
  );
  assert.equal(new Set(emails).size, emails.length);

  // The umbrella organisation has a real, published mailbox of its own.
  assert.equal(isPlaceholderBusinessEmail(register.umbrella.email), false);
  assert.ok(register.umbrella.city);
});

test("both environments render from one component, each scoped to its own accounts", async () => {
  const view = await readFile(
    "app/admin/(dashboard)/zakelijk/BusinessEnvironmentView.tsx",
    "utf8"
  );
  // Accounts and events are both filtered on the portal, so neither
  // environment can show the other's rows.
  assert.match(view, /portalId: input\.portalId/);
  assert.match(view, /businessAccount: \{ portalId: input\.portalId \}/);

  const general = await readFile("app/admin/(dashboard)/zakelijk/page.tsx", "utf8");
  assert.match(general, /portalId: null/);
  assert.match(general, /BusinessEnvironmentView/);

  const portal = await readFile(
    "app/admin/(dashboard)/zakelijk/portaal/[slug]/page.tsx",
    "utf8"
  );
  assert.match(portal, /BusinessEnvironmentView/);
  assert.match(portal, /canOpenBusinessPortal\(admin\.role\)/);
  assert.match(portal, /portalId: portal\.id/);
});

test("a prepared account cannot be invited or mailed until its address is real", async () => {
  const portalLib = await readFile("lib/business-portal.ts", "utf8");
  assert.match(portalLib, /ACCOUNT_EMAIL_PLACEHOLDER/);
  assert.match(portalLib, /isPlaceholderBusinessEmail\(account\.email\)/);
  assert.match(portalLib, /isPlaceholderBusinessEmail\(emailCandidate\)/);
});

test("only the roles that may open a portal can put accounts in one", async () => {
  const route = await readFile("app/api/admin/business-accounts/route.ts", "utf8");
  assert.match(route, /PORTAL_NOT_FOUND/);
  assert.match(route, /canOpenBusinessPortal\(admin\.role\)/);
  assert.match(route, /portalId: input\.portalId \?\? null/);
});

test("the import is idempotent on the register's own reference, not the member number", async () => {
  const script = await readFile("scripts/import-vep-restaurants.ts", "utf8");
  assert.match(script, /externalRef: restaurant\.ref/);
  assert.match(script, /findFirst\(\{\s*where: \{ portalId: portal\.id, externalRef: restaurant\.ref/);
  assert.match(script, /applyChanges/);

  const migration = await readFile(
    "prisma/migrations/20270102120000_add_business_portals/migration.sql",
    "utf8"
  );
  assert.match(migration, /BusinessAccount_portal_external_ref_key/);
  // Member numbers are not unique in the published register, so no unique index.
  assert.doesNotMatch(migration, /BusinessAccount_portal_member_number_key/);
});

test("a repeated import fills blanks and never overwrites what an admin corrected", () => {
  const fromRegister = {
    memberNumber: "210309",
    companyName: "Pannenkoe Alphen a/d Rijn",
    phone: "0172-241204",
    websiteUrl: "https://www.pannenkoe.nl/alphen-aan-den-rijn/",
    billingStreet: "Burgemeester Bruins Slotsingel",
    billingHouseNumber: "13",
    billingPostalCode: "2403 NC",
    billingCity: "Alphen aan den Rijn",
    billingCountry: "NL",
  };

  // An account an admin has corrected keeps every one of those corrections.
  const corrected = { ...fromRegister, phone: "0172-999999", billingHouseNumber: "13A" };
  assert.deepEqual(fillBlanks(corrected, fromRegister), {});

  // Empty fields are topped up; the company name is never touched either way.
  const sparse = {
    ...fromRegister,
    companyName: "Eigen naam van de beheerder",
    phone: null,
    billingCity: "",
    websiteUrl: null,
  };
  assert.deepEqual(fillBlanks(sparse, fromRegister), {
    phone: "0172-241204",
    websiteUrl: "https://www.pannenkoe.nl/alphen-aan-den-rijn/",
    billingCity: "Alphen aan den Rijn",
  });
});

test("the release applies the repository's catalogue data before the image is built", async () => {
  const pipeline = await readFile("cloudbuild-trigger.yaml", "utf8");
  const dataStep = pipeline.indexOf("apply-repository-data");
  const migrateStep = pipeline.indexOf("migrate-database");
  const buildStep = pipeline.indexOf("docker build");

  assert.ok(migrateStep >= 0 && dataStep > migrateStep, "data follows the migrations");
  assert.ok(buildStep > dataStep, "data precedes the prerendering build");
  assert.match(pipeline, /sync-menu-taxonomy\.ts --apply/);
  assert.match(pipeline, /import-vep-restaurants\.ts --apply/);
  // One transaction per script, so it must not go through the pooler.
  assert.match(pipeline, /data_database_url="\$\$\{DATABASE_URL\/-pooler\.\/\.\}"/);
});
