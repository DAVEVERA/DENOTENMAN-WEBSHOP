import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../lib/business-invoice.ts", import.meta.url), "utf8");

test("a failed customer invoice email is surfaced, never silently swallowed", () => {
  const body = src.slice(src.indexOf("export async function generateAndSendBusinessInvoice"));

  // The success event must be guarded by the customer leg actually succeeding -
  // never recorded unconditionally alongside Fedor's copy.
  assert.match(body, /customerAccepted/, "the customer leg's acceptance must be tracked");
  assert.match(
    body,
    /if \(customerAccepted\)[\s\S]*INVOICE_SENT/,
    "INVOICE_SENT may only be recorded when the customer email was accepted",
  );

  // A failed customer leg must leave an explicit, admin-visible failure event,
  // gated for the reader-first rollout: the new enum value may only be written
  // once RELEASE_EXPANDED_ENUM_WRITES is on, otherwise the old, readable
  // INVOICE_GENERATION_FAILED stands in.
  assert.match(
    src,
    /RELEASE_EXPANDED_ENUM_WRITES[\s\S]*?"INVOICE_SEND_FAILED"[\s\S]*?"INVOICE_GENERATION_FAILED"/,
    "the new enum write must be gated behind RELEASE_EXPANDED_ENUM_WRITES with a readable fallback",
  );

  // The old swallow - allSettled + console.error + an unconditional success
  // event claiming the mail went to the customer - must be gone.
  assert.doesNotMatch(
    src,
    /One or more business invoice emails failed/,
    "the console-only swallow must be removed",
  );
});

test("the customer copy can be resent on its own, reusing a failed log via retry", () => {
  assert.match(
    src,
    /export async function resendBusinessInvoiceToCustomer/,
    "a customer-only resend entry point must exist",
  );
  const resend = src.slice(src.indexOf("export async function resendBusinessInvoiceToCustomer"));
  assert.match(
    resend,
    /retryTransactionalEmail/,
    "an existing failed delivery must be retried in place, not re-created",
  );
});
