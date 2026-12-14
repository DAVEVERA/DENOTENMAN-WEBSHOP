import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CANCELLATION_FLOW,
  cancellationIdempotencyKey,
  determineCancellationEmailKind,
  parseCancellationFlowConfig,
  renderCancellationEmail,
} from "../lib/aftersales/cancellation-flow";

test("parseCancellationFlowConfig falls back to defaults on empty or invalid JSON", () => {
  assert.deepEqual(parseCancellationFlowConfig(null), DEFAULT_CANCELLATION_FLOW);
  assert.deepEqual(parseCancellationFlowConfig(""), DEFAULT_CANCELLATION_FLOW);
  assert.deepEqual(parseCancellationFlowConfig("{invalid"), DEFAULT_CANCELLATION_FLOW);
  assert.deepEqual(parseCancellationFlowConfig(JSON.stringify({ isActive: "yes" })), DEFAULT_CANCELLATION_FLOW);
});

test("parseCancellationFlowConfig preserves valid custom config", () => {
  const custom = {
    ...DEFAULT_CANCELLATION_FLOW,
    isActive: false,
    fullCancellation: {
      ...DEFAULT_CANCELLATION_FLOW.fullCancellation,
      subject: "Geannuleerd: {{orderNumber}}",
    },
  };
  assert.deepEqual(parseCancellationFlowConfig(JSON.stringify(custom)), custom);
});

test("determineCancellationEmailKind distinguishes full vs partial cancellation", () => {
  assert.equal(
    determineCancellationEmailKind({ orderTotalCents: 2500, totalRefundedCents: 0, isDirectFullCancel: true }),
    "full"
  );
  assert.equal(
    determineCancellationEmailKind({ orderTotalCents: 2500, totalRefundedCents: 2500 }),
    "full"
  );
  assert.equal(
    determineCancellationEmailKind({ orderTotalCents: 2500, totalRefundedCents: 1000 }),
    "partial"
  );
});

test("cancellationIdempotencyKey scopes full and partial cancellations uniquely", () => {
  assert.equal(cancellationIdempotencyKey("full", "ord_1"), "order-cancel-full:ord_1");
  assert.equal(
    cancellationIdempotencyKey("partial", "ord_1", "ref_9"),
    "order-cancel-partial:ord_1:ref_9"
  );
});

test("renderCancellationEmail renders partial cancellation with escaped items, amount, and reason", () => {
  const rendered = renderCancellationEmail(DEFAULT_CANCELLATION_FLOW, "partial", {
    customerName: "Jan <script>",
    orderNumber: "DN-2026-00123",
    refundAmountCents: 1250,
    reason: "Uitverkocht",
    cancelledItems: [{ name: "Amandelen & noten", quantity: 2 }],
  });

  assert.ok(rendered);
  assert.match(rendered.subject, /DN-2026-00123/);
  assert.match(rendered.html, /Jan &lt;script&gt;/);
  assert.match(rendered.html, /2x Amandelen &amp; noten/);
  assert.match(rendered.html, /12,50/);
  assert.match(rendered.html, /Reden: Uitverkocht\./);
  assert.match(rendered.text, /2x Amandelen & noten/);
});

test("renderCancellationEmail returns null when flow or step is disabled", () => {
  assert.equal(
    renderCancellationEmail(
      { ...DEFAULT_CANCELLATION_FLOW, isActive: false },
      "full",
      { customerName: "Jan", orderNumber: "DN-1", refundAmountCents: null }
    ),
    null
  );
  assert.equal(
    renderCancellationEmail(
      {
        ...DEFAULT_CANCELLATION_FLOW,
        partialCancellation: { ...DEFAULT_CANCELLATION_FLOW.partialCancellation, enabled: false },
      },
      "partial",
      { customerName: "Jan", orderNumber: "DN-1", refundAmountCents: 500 }
    ),
    null
  );
});
