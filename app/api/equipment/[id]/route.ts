import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/equipment/api-auth";
import { deleteEquipmentItem, ensureSystemName, updateEquipmentItem } from "@/lib/equipment/repository";
import { parseEquipmentStatus } from "@/lib/equipment/types";

type RouteContext = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const input = {
    code: String(body.code ?? ""),
    name: String(body.name ?? ""),
    subtitle: String(body.subtitle ?? ""),
    category: String(body.category ?? ""),
    manufacturer: String(body.manufacturer ?? ""),
    model: String(body.model ?? ""),
    serialNumber: String(body.serialNumber ?? ""),
    systemName: String(body.systemName ?? ""),
    status: parseEquipmentStatus(body.status),
    extra: (body.extra && typeof body.extra === "object" ? body.extra : {}) as Record<string, string>,
    photoUrls: Array.isArray(body.photoUrls) ? body.photoUrls.map(String) : [],
  };
  await ensureSystemName(input.systemName);
  const result = await updateEquipmentItem(id, input);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.item);
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;
  const { id } = await context.params;
  const result = await deleteEquipmentItem(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}