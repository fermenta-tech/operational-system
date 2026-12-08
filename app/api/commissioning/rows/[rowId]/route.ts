import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/lib/equipment/api-auth";
import { deleteCommissioningRow, updateCommissioningRow } from "@/lib/commissioning/repository";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ rowId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const { rowId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const cells = (body.cells && typeof body.cells === "object" ? body.cells : {}) as Record<string, string>;
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(cells)) normalized[key] = String(value ?? "");
  const result = await updateCommissioningRow(rowId, normalized);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.row);
}

export async function DELETE(_request: Request, { params }: Params) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { rowId } = await params;
  const result = await deleteCommissioningRow(rowId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}