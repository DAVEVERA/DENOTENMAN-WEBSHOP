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
    logoUrl: "https://cdn.denotenman.com/logo.png",
    fullCancellation: {
      ...DEFAULT_CANCELLATION_FLOW.fullCancellation,
      locales: {
        ...DEFAULT_CANCELLATION_FLOW.fullCancellation.locales,
        nl: {
          ...DEFAULT_CANCELLATION_FLOW.fullCancellation.locales.nl,
          subject: "Geannuleerd: {{orderNumber}}",
        },
      },
    },
  };
  assert.deepEqual(parseCancellationFlowConfig(JSON.stringify(custom)), custom);
});

test("parseCancellationFlowConfig migrates the Dutch-only shape onto the canvas shape", () => {
  const legacy = {
    isActive: true,
    fullCancellation: {
      enabled: true,
      subject: "Bestelling {{orderNumber}} geannuleerd",
      heading: "Geannuleerd",
      intro: "Beste {{customerName}},",
      body: "We storten {{refundAmount}} terug.",
      footer: "Tot ziens bij de kraam.",
    },
    partialCancellation: {
      enabled: false,
      subject: "Deels geannuleerd",
      heading: "Deels geannuleerd",
      intro: "Beste {{customerName}},",
      body: "Een deel is geannuleerd.",
      footer: "",
    },
  };

  const parsed = parseCancellationFlowConfig(JSON.stringify(legacy));

  assert.equal(parsed.isActive, true);
  assert.equal(parsed.logoUrl, null);
  // The admin's own Dutch copy survives word for word...
  assert.equal(parsed.fullCancellation.locales.nl.subject, "Bestelling {{orderNumber}} geannuleerd");
  assert.equal(parsed.fullCancellation.locales.nl.blockText.body, "We storten {{refundAmount}} terug.");
  assert.equal(parsed.fullCancellation.design.footerText, "Tot ziens bij de kraam.");
  // ...while English and French get the translated defaults instead of Dutch.
  assert.match(parsed.fullCancellation.locales.en.heading, /cancelled/i);
  assert.match(parsed.fullCancellation.locales.fr.heading, /annul/i);
  // A canvas is always present, so the editor has blocks to work with.
  assert.ok(parsed.fullCancellation.canvas.rows.length > 0);
  assert.equal(parsed.partialCancellation.enabled, false);
});

test("renderCancellationEmail sends the English and French translation with the logo on top", () => {
  const config = { ...DEFAULT_CANCELLATION_FLOW, logoUrl: "https://cdn.denotenman.com/logo.png" };

  const english = renderCancellationEmail(config, "full", {
    customerName: "Jan",
    orderNumber: "DN-1",
    refundAmountCents: 1250,
    locale: "en",
  });
  assert.ok(english);
  assert.match(english.subject, /cancelled/i);
  assert.match(english.html, /cdn\.denotenman\.com\/logo\.png/);
  assert.match(english.html, /Refund/);

  const french = renderCancellationEmail(config, "partial", {
    customerName: "Jan",
    orderNumber: "DN-1",
    refundAmountCents: 1250,
    reason: "Rupture de stock",
    locale: "fr",
  });
  assert.ok(french);
  assert.match(french.subject, /annul/i);
  assert.match(french.html, /Motif : Rupture de stock\./);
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
