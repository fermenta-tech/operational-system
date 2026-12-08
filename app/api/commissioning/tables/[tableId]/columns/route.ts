import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/equipment/api-auth";
import { createColumnDef } from "@/lib/commissioning/repository";
import { parseFieldType } from "@/lib/commissioning/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ tableId: string }> };

export async function POST(request: Request, { params }: Params) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { tableId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const options = Array.isArray(body.options) ? body.options.map(String) : undefined;
  const result = await createColumnDef(tableId, {
    label: String(body.label ?? ""),
    fieldType: parseFieldType(body.fieldType),
    options,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.column);
}