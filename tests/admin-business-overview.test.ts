import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// The screen itself lives in the shared environment component: the general
// page and every portal page render it, so the markup is asserted there.
const source = readFileSync(
  join(process.cwd(), "app/admin/(dashboard)/zakelijk/BusinessEnvironmentView.tsx"),
  "utf8",
);
const generalPageSource = readFileSync(
  join(process.cwd(), "app/admin/(dashboard)/zakelijk/page.tsx"),
  "utf8",
);
const detailSource = readFileSync(
  join(process.cwd(), "app/admin/(dashboard)/zakelijk/[id]/page.tsx"),
  "utf8",
);

test("business accounts are shown before the collapsible notification inbox", () => {
  const accountsIndex = source.indexOf('id="klantaccounts"');
  const notificationsIndex = source.indexOf('id="meldingen"');

  assert.ok(accountsIndex >= 0, "customer account section is missing");
  assert.ok(notificationsIndex > accountsIndex, "notifications must follow accounts");
  assert.match(source, /<details[^>]*id="meldingen"/);
  assert.match(source, /<summary/);
  assert.match(source, /Zakelijke meldingen/);
});

test("business account rows show both operational order totals and readable status", () => {
  assert.match(source, />Bestellingen<\/th>/);
  assert.match(source, />Status<\/th>/);
  assert.match(source, /<BusinessAccountStatusChip status=\{account\.status\}/);
  assert.match(source, /orderCount/);
  assert.match(source, /orderLists\.reduce/);
});

test("business administration renders instants in the Amsterdam timezone", () => {
  assert.match(source, /formatAmsterdamDateTime/);
  assert.match(detailSource, /formatAmsterdamDateTime/);
  assert.match(detailSource, /formatAmsterdamDate/);
  assert.doesNotMatch(source, /\.toLocale(?:Date|Time)String\(/);
  assert.doesNotMatch(detailSource, /\.toLocale(?:Date|Time)String\(/);
});

test("the general overview is scoped to the accounts without a portal", () => {
  assert.match(generalPageSource, /portalId: null/);
  assert.match(generalPageSource, /<BusinessEnvironmentView/);
});
