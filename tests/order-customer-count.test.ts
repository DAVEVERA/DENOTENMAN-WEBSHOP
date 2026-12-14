import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCustomerOrderCountMap,
  formatCustomerOrderCount,
  getCustomerOrderCount,
  normalizeCustomerEmail,
} from "../lib/order-customer-count";

test("normalizeCustomerEmail trims whitespace and lowercases", () => {
  assert.equal(normalizeCustomerEmail("  Klant@Example.NL "), "klant@example.nl");
});

test("buildCustomerOrderCountMap merges mixed-case emails into one total", () => {
  const counts = buildCustomerOrderCountMap([
    { contactEmail: "Jan@Example.nl", _count: { _all: 2 } },
    { contactEmail: "jan@example.nl", _count: { _all: 1 } },
    { contactEmail: "anna@example.nl", _count: { _all: 1 } },
    { contactEmail: "   ", _count: { _all: 5 } },
  ]);

  assert.equal(getCustomerOrderCount(counts, "JAN@example.nl "), 3);
  assert.equal(getCustomerOrderCount(counts, "anna@example.nl"), 1);
  assert.equal(getCustomerOrderCount(counts, "onbekend@example.nl"), 0);
});

test("formatCustomerOrderCount returns Dutch labels for first and repeat orders", () => {
  assert.equal(formatCustomerOrderCount(0), null);
  assert.equal(formatCustomerOrderCount(-1), null);
  assert.equal(formatCustomerOrderCount(1), "1e bestelling");
  assert.equal(formatCustomerOrderCount(2), "2x besteld");
  assert.equal(formatCustomerOrderCount(7), "7x besteld");
});
