import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/lib/equipment/api-auth";
import { deleteCommissioningStage, getCommissioningStageBundle } from "@/lib/commissioning/repository";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ stageId: string }> };

export async function GET(_request: Request, { params }: Params) {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const { stageId } = await params;
  const bundle = await getCommissioningStageBundle(stageId);
  if (!bundle) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json(bundle);
}

export async function DELETE(_request: Request, { params }: Params) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { stageId } = await params;
  const result = await deleteCommissioningStage(stageId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}