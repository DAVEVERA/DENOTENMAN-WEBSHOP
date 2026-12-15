import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  formatCentsForInput,
  normalizeBusinessShippingOverride,
  parseBusinessShippingOverride,
  parseEuroInputToCents,
  resolveBusinessOrderShippingCents,
} from "../lib/business-shipping-settings-shared";

test("parseEuroInputToCents accepts Dutch comma/dot amounts, zero, and blank while rejecting invalid input", () => {
  assert.equal(parseEuroInputToCents(""), null);
  assert.equal(parseEuroInputToCents("   "), null);
  assert.equal(parseEuroInputToCents("0"), 0);
  assert.equal(parseEuroInputToCents("0,00"), 0);
  assert.equal(parseEuroInputToCents("4,95"), 495);
  assert.equal(parseEuroInputToCents("4.95"), 495);
  assert.equal(parseEuroInputToCents("€ 12,50"), 1250);
  assert.equal(parseEuroInputToCents("-5"), "INVALID");
  assert.equal(parseEuroInputToCents("abc"), "INVALID");
  assert.equal(parseEuroInputToCents("12,345"), "INVALID");
  assert.equal(parseEuroInputToCents("9999"), "INVALID");
});

test("formatCentsForInput formats cents in Dutch decimal notation", () => {
  assert.equal(formatCentsForInput(null), "");
  assert.equal(formatCentsForInput(0), "0,00");
  assert.equal(formatCentsForInput(495), "4,95");
});

test("normalizeBusinessShippingOverride clears custom shipping when regular customer flag is off", () => {
  assert.deepEqual(
    normalizeBusinessShippingOverride({
      isRegularCustomer: false,
      customShippingCents: 495,
    }),
    { isRegularCustomer: false, customShippingCents: null }
  );
  assert.deepEqual(
    parseBusinessShippingOverride(
      JSON.stringify({ isRegularCustomer: true, customShippingCents: 350 })
    ),
    { isRegularCustomer: true, customShippingCents: 350 }
  );
  assert.deepEqual(parseBusinessShippingOverride("invalid-json"), {
    isRegularCustomer: false,
    customShippingCents: null,
  });
});

test("resolveBusinessOrderShippingCents applies custom shipping only for regular customers with shipping enabled", () => {
  assert.equal(
    resolveBusinessOrderShippingCents(true, {
      isRegularCustomer: true,
      customShippingCents: 495,
    }),
    495
  );
  assert.equal(
    resolveBusinessOrderShippingCents(false, {
      isRegularCustomer: true,
      customShippingCents: 495,
    }),
    0
  );
  assert.equal(
    resolveBusinessOrderShippingCents(true, {
      isRegularCustomer: false,
      customShippingCents: 495,
    }),
    0
  );
  assert.equal(
    resolveBusinessOrderShippingCents(true, {
      isRegularCustomer: true,
      customShippingCents: null,
    }),
    0
  );
});

test("business admin UI exposes regular customer button and conditional custom shipping input", () => {
  const sections = readFileSync(
    "app/admin/(dashboard)/zakelijk/[id]/BusinessAccountSections.tsx",
    "utf8"
  );
  const createForm = readFileSync(
    "app/admin/(dashboard)/zakelijk/nieuw/BusinessAccountCreateForm.tsx",
    "utf8"
  );
  assert.match(sections, /Dit is een vaste klant/);
  assert.match(sections, /Verzendkosten aanpassen/);
  assert.match(sections, /Verzendkosten voor deze klant/);
  assert.match(createForm, /Dit is een vaste klant/);
  assert.match(createForm, /Verzendkosten aanpassen/);
});
