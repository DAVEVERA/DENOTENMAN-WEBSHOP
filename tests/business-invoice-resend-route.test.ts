import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as resendInvoiceEmail } from "../app/api/admin/business-accounts/[id]/orders/[orderId]/resend-invoice-email/route";

async function main() {
  const response = await resendInvoiceEmail(
    new NextRequest(
      "http://localhost/api/admin/business-accounts/missing/orders/missing/resend-invoice-email",
      { method: "POST" },
    ),
    { params: Promise.resolve({ id: "missing", orderId: "missing" }) },
  );

  assert.equal(response.status, 401, "resending an invoice email requires an authenticated admin");
  console.log("business invoice resend route auth test passed");
}

void main();
