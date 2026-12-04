import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "@/lib/admin-api-auth";
import { isSameOriginMutation } from "@/lib/admin-request-security";
import { prisma } from "@/lib/prisma";
import { resendBusinessInvoiceToCustomer } from "@/lib/business-invoice";

export const runtime = "nodejs";

/**
 * Re-sends ONLY the customer's copy of an already-issued business invoice,
 * leaving Fedor's internal copy alone. For the case where the invoice was
 * issued but the customer email bounced / was suppressed / was never accepted
 * (and so silently never arrived). An existing failed delivery is retried in
 * place; correcting a wrong address on the account first makes this a fresh
 * send to the new address.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; orderId: string }> }
) {
  const admin = await getAdminSession(request);
  if (!admin) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (admin.role === "STAFF") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  }

  const { id, orderId } = await context.params;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { businessOrderList: true },
  });
  if (!order || !order.businessOrderList || order.businessOrderList.businessAccountId !== id) {
    return NextResponse.json({ error: "ORDER_NOT_FOUND" }, { status: 404 });
  }
  if (order.status !== "PAID" && order.status !== "FULFILLED") {
    return NextResponse.json({ error: "ORDER_NOT_PAID" }, { status: 409 });
  }

  try {
    const result = await resendBusinessInvoiceToCustomer(orderId);
    if (!result.accepted) {
      return NextResponse.json(
        { error: "INVOICE_EMAIL_NOT_ACCEPTED", reason: result.reason, recipientEmail: result.recipientEmail },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, recipientEmail: result.recipientEmail });
  } catch (error) {
    console.error(`Failed to resend business invoice email for order ${orderId}`, error);
    return NextResponse.json(
      { error: "INVOICE_EMAIL_RESEND_FAILED", message: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
