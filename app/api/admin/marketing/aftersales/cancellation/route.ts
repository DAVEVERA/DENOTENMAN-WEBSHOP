import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "@/lib/admin-api-auth";
import { isSameOriginMutation } from "@/lib/admin-request-security";
import { cancellationFlowConfigSchema } from "@/lib/aftersales/cancellation-flow";
import {
  loadCancellationFlowConfig,
  saveCancellationFlowConfig,
} from "@/lib/aftersales/cancellation-service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const admin = await getAdminSession(request);
  if (!admin) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { config, updatedAt } = await loadCancellationFlowConfig();
  return NextResponse.json(
    {
      config,
      updatedAt: updatedAt?.toISOString() ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const admin = await getAdminSession(request);
  if (!admin) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  }

  const parsed = cancellationFlowConfigSchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const saved = await saveCancellationFlowConfig(parsed.data, admin);
  revalidatePath("/admin/marketing/aftersales");
  revalidatePath("/admin/marketing/aftersales/annulering");

  return NextResponse.json(
    {
      config: saved.config,
      updatedAt: saved.updatedAt.toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
