import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/equipment/api-auth";
import { deleteFieldDef } from "@/lib/equipment/repository";

type RouteContext = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { id } = await context.params;
  const result = await deleteFieldDef(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}