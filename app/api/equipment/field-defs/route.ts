import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/lib/equipment/api-auth";
import { createFieldDef, listFieldDefs } from "@/lib/equipment/repository";
import type { EquipmentFieldType } from "@/lib/equipment/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const fieldDefs = await listFieldDefs(auth.session!.role === "admin");
  return NextResponse.json({ fieldDefs });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const fieldType = String(body.fieldType ?? "text") as EquipmentFieldType;
  const result = await createFieldDef({
    label: String(body.label ?? ""),
    fieldType: fieldType === "number" || fieldType === "textarea" ? fieldType : "text",
    placeholder: String(body.placeholder ?? ""),
    required: !!body.required,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.def);
}