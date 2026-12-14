import assert from "node:assert/strict";
import test from "node:test";
import { canMarkShippedFromList } from "../lib/order-handling";

test("allows marking paid shipping order as shipped when tracking code is present", () => {
  assert.deepEqual(
    canMarkShippedFromList({
      status: "PAID",
      isTest: false,
      deliveryMethod: "SHIPPING",
      postnlTrackingCode: "3SDNL1234567890",
    }),
    { allowed: true }
  );
});

test("blocks paid shipping order without tracking code", () => {
  assert.deepEqual(
    canMarkShippedFromList({
      status: "PAID",
      isTest: false,
      deliveryMethod: "SHIPPING",
      postnlTrackingCode: "   ",
    }),
    { allowed: false, reason: "TRACKING_REQUIRED" }
  );
});

test("allows marking paid pickup order as fulfilled without tracking code", () => {
  assert.deepEqual(
    canMarkShippedFromList({
      status: "PAID",
      isTest: false,
      deliveryMethod: "PICKUP",
      postnlTrackingCode: null,
    }),
    { allowed: true }
  );
});

test("blocks test, already fulfilled, and non-paid orders", () => {
  assert.deepEqual(
    canMarkShippedFromList({
      status: "PAID",
      isTest: true,
      deliveryMethod: "SHIPPING",
      postnlTrackingCode: "3SDNL123",
    }),
    { allowed: false, reason: "TEST_ORDER" }
  );
  assert.deepEqual(
    canMarkShippedFromList({
      status: "FULFILLED",
      isTest: false,
      deliveryMethod: "SHIPPING",
      postnlTrackingCode: "3SDNL123",
    }),
    { allowed: false, reason: "ALREADY_FULFILLED" }
  );
  assert.deepEqual(
    canMarkShippedFromList({
      status: "PENDING",
      isTest: false,
      deliveryMethod: "SHIPPING",
      postnlTrackingCode: "3SDNL123",
    }),
    { allowed: false, reason: "INVALID_STATUS" }
  );
});
