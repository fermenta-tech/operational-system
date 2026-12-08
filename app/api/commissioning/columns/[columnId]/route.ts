import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/equipment/api-auth";
import { deleteColumnDef } from "@/lib/commissioning/repository";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ columnId: string }> };

export async function DELETE(_request: Request, { params }: Params) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { columnId } = await params;
  const result = await deleteColumnDef(columnId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}