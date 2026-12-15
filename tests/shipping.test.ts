import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateShippingCents,
  calculateTotalWeightGrams,
  getDiscountedSubtotalCents,
  getShippingPolicy,
  shippingRateForWeight,
} from "../lib/shipping";
import { calculateDiscount } from "../lib/discounts";

test("totals authoritative variant weights including quantity", () => {
  assert.equal(
    calculateTotalWeightGrams([
      { weightGrams: 250, quantity: 2 },
      { weightGrams: 1_000, quantity: 3 },
    ]),
    3_500
  );
  assert.equal(calculateTotalWeightGrams([]), null);
  assert.equal(calculateTotalWeightGrams([{ weightGrams: 0, quantity: 1 }]), null);
});

test("applies the flat Netherlands rate at every weight", () => {
  assert.equal(shippingRateForWeight("NL", 1), 495);
  assert.equal(shippingRateForWeight("NL", 3_000), 495);
  assert.equal(shippingRateForWeight("NL", 25_000), 495);
});

test("applies the flat Belgium rate at every weight", () => {
  assert.equal(shippingRateForWeight("BE", 1), 695);
  assert.equal(shippingRateForWeight("BE", 2_000), 695);
  assert.equal(shippingRateForWeight("BE", 25_000), 695);
});

test("uses the country-specific free-shipping thresholds", () => {
  assert.equal(getShippingPolicy("NL").freeShippingThresholdCents, 5_000);
  assert.equal(getShippingPolicy("BE").freeShippingThresholdCents, 7_000);

  assert.equal(
    calculateShippingCents({ country: "NL", subtotalCents: 4_999, totalWeightGrams: 500 }),
    495
  );
  assert.equal(
    calculateShippingCents({ country: "NL", subtotalCents: 5_000, totalWeightGrams: 500 }),
    0
  );
  assert.equal(
    calculateShippingCents({ country: "BE", subtotalCents: 6_999, totalWeightGrams: 500 }),
    695
  );
  assert.equal(
    calculateShippingCents({ country: "BE", subtotalCents: 7_000, totalWeightGrams: 500 }),
    0
  );
});

test("keeps pickup and empty carts free", () => {
  assert.equal(
    calculateShippingCents({
      country: "BE",
      subtotalCents: 1_000,
      totalWeightGrams: 5_000,
      deliveryMethod: "PICKUP",
    }),
    0
  );
  assert.equal(
    calculateShippingCents({ country: "NL", subtotalCents: 0, totalWeightGrams: null }),
    0
  );
});

test("uses the country rate when a legacy browser cart has no weight", () => {
  assert.equal(shippingRateForWeight("NL", null), 495);
  assert.equal(shippingRateForWeight("BE", null), 695);
});

test("calculates discounted subtotal safely without going negative", () => {
  assert.equal(getDiscountedSubtotalCents(5_500, 1_000), 4_500);
  assert.equal(getDiscountedSubtotalCents(5_000, 6_000), 0);
  assert.equal(getDiscountedSubtotalCents(5_000, -500), 5_000);
  assert.equal(getDiscountedSubtotalCents(5_000), 5_000);
});

test("evaluates NL free-shipping threshold (€50) against subtotal after discount", () => {
  // €55 - €10 = €45 (< €50) -> pays NL shipping (€4.95)
  assert.equal(
    calculateShippingCents({
      country: "NL",
      subtotalCents: 5_500,
      discountCents: 1_000,
      totalWeightGrams: 500,
    }),
    495
  );

  // €60 - €10 = €50 (== €50) -> free shipping
  assert.equal(
    calculateShippingCents({
      country: "NL",
      subtotalCents: 6_000,
      discountCents: 1_000,
      totalWeightGrams: 500,
    }),
    0
  );

  // €55 with 10% market code (€5.50 off -> €49.50 < €50) -> pays NL shipping (€4.95)
  const marketDiscount = calculateDiscount(5_500, "marktactie10");
  assert.equal(marketDiscount?.discountCents, 550);
  assert.equal(
    calculateShippingCents({
      country: "NL",
      subtotalCents: 5_500,
      discountCents: marketDiscount?.discountCents ?? 0,
      totalWeightGrams: 500,
    }),
    495
  );

  // Non-empty cart discounted to €0 still pays shipping (unless test code or pickup)
  assert.equal(
    calculateShippingCents({
      country: "NL",
      subtotalCents: 5_000,
      discountCents: 5_000,
      totalWeightGrams: 500,
    }),
    495
  );
});

test("evaluates BE free-shipping threshold (€70) against subtotal after discount", () => {
  // €75 - €10 = €65 (< €70) -> pays BE shipping (€6.95)
  assert.equal(
    calculateShippingCents({
      country: "BE",
      subtotalCents: 7_500,
      discountCents: 1_000,
      totalWeightGrams: 500,
    }),
    695
  );

  // €80 - €10 = €70 (== €70) -> free shipping
  assert.equal(
    calculateShippingCents({
      country: "BE",
      subtotalCents: 8_000,
      discountCents: 1_000,
      totalWeightGrams: 500,
    }),
    0
  );

  // €75 with 10% market code (€7.50 off -> €67.50 < €70) -> pays BE shipping (€6.95)
  const marketDiscount = calculateDiscount(7_500, "marktactie10");
  assert.equal(marketDiscount?.discountCents, 750);
  assert.equal(
    calculateShippingCents({
      country: "BE",
      subtotalCents: 7_500,
      discountCents: marketDiscount?.discountCents ?? 0,
      totalWeightGrams: 500,
    }),
    695
  );
});

test("keeps pickup free even when a discount lowers the subtotal below the threshold", () => {
  assert.equal(
    calculateShippingCents({
      country: "NL",
      subtotalCents: 5_500,
      discountCents: 1_000,
      totalWeightGrams: 500,
      deliveryMethod: "PICKUP",
    }),
    0
  );
  assert.equal(
    calculateShippingCents({
      country: "BE",
      subtotalCents: 7_500,
      discountCents: 1_000,
      totalWeightGrams: 500,
      deliveryMethod: "PICKUP",
    }),
    0
  );
});
