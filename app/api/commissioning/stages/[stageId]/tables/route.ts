import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/equipment/api-auth";
import { createCommissioningTable } from "@/lib/commissioning/repository";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ stageId: string }> };

export async function POST(request: Request, { params }: Params) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { stageId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const result = await createCommissioningTable(stageId, String(body.name ?? ""));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.table);
}