import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_TRANSACTIONAL_SUBACCOUNT,
  isNonRetryableProviderErrorCode,
  resolveMandrillSubaccount,
} from "../lib/aftersales/provider";
import { parseMandrillEvents } from "../lib/aftersales/provider-events";

test("resolveMandrillSubaccount routes pure transactional emails to the dedicated subaccount and keeps marketing/aftersales on the main account", () => {
  for (const trigger of [
    "ORDER_PAID",
    "ORDER_CONFIRMATION",
    "ORDER_FULFILLED",
    "BUSINESS_INVITATION",
    "BUSINESS_ORDER_LIST",
    "BUSINESS_ORDER_LIST_CHANGED",
    "BUSINESS_INVOICE",
    "MANUAL_MESSAGE",
  ]) {
    assert.equal(resolveMandrillSubaccount(trigger, {}), DEFAULT_TRANSACTIONAL_SUBACCOUNT);
    assert.equal(
      resolveMandrillSubaccount(trigger, { MAILCHIMP_TRANSACTIONAL_SUBACCOUNT: "tx-prod" }),
      "tx-prod"
    );
    assert.equal(
      resolveMandrillSubaccount(trigger, { MAILCHIMP_TRANSACTIONAL_SUBACCOUNT: "off" }),
      undefined
    );
  }

  for (const nonTransactional of ["REVIEW_REQUEST", "BACK_IN_STOCK"]) {
    assert.equal(resolveMandrillSubaccount(nonTransactional, {}), undefined);
  }
});

test("isNonRetryableProviderErrorCode identifies rejection-list and bounce codes", () => {
  for (const code of [
    "unsub",
    "soft-bounce",
    "hard-bounce",
    "spam",
    "rule",
    "MAILCHIMP_REJECTED",
    "RECIPIENT_MISMATCH",
  ]) {
    assert.equal(isNonRetryableProviderErrorCode(code), true);
  }

  for (const retryable of ["HTTP_500", "HTTP_429", "PROVIDER_TIMEOUT", "PROVIDER_NETWORK_ERROR", null, undefined]) {
    assert.equal(isNonRetryableProviderErrorCode(retryable), false);
  }
});

test("parseMandrillEvents captures bounce_description when reject_reason is absent", () => {
  const payload = JSON.stringify([
    {
      event: "soft_bounce",
      ts: 1_765_795_386,
      _id: "msg-soft-bounce-1",
      msg: {
        _id: "msg-soft-bounce-1",
        state: "soft-bounced",
        bounce_description: "bad_mailbox",
        subaccount: "transactional",
      },
    },
  ]);

  const { tracked, ignored } = parseMandrillEvents(payload);
  assert.equal(ignored, 0);
  assert.equal(tracked.length, 1);
  assert.equal(tracked[0]?.type, "BOUNCED");
  assert.equal(tracked[0]?.reasonCode, "bad_mailbox");
});

test("order-list route and admin UI surface provider deliveryError", () => {
  const route = readFileSync(
    "app/api/admin/business-accounts/[id]/order-lists/[orderListId]/route.ts",
    "utf8"
  );
  const page = readFileSync("app/admin/(dashboard)/zakelijk/[id]/page.tsx", "utf8");
  const actions = readFileSync(
    "app/admin/(dashboard)/zakelijk/[id]/BusinessOrderListActions.tsx",
    "utf8"
  );
  const provider = readFileSync("lib/aftersales/provider.ts", "utf8");

  assert.match(provider, /`\$\{status\}: \$\{reason\}`/);
  assert.match(route, /deliveryError:\s*delivery\.error\.slice/);
  assert.match(route, /Business order-list email rejected by provider/);
  assert.match(page, /orderList\.deliveryError/);
  assert.match(actions, /data\.deliveryError/);
});
