import { NextResponse } from "next/server";
import { requireSession } from "@/lib/equipment/api-auth";
import { createCommissioningRow } from "@/lib/commissioning/repository";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ tableId: string }> };

export async function POST(request: Request, { params }: Params) {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const { tableId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const cells = (body.cells && typeof body.cells === "object" ? body.cells : {}) as Record<string, string>;
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(cells)) normalized[key] = String(value ?? "");
  const result = await createCommissioningRow(tableId, normalized);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.row);
}