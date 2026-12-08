import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/lib/equipment/api-auth";
import {
  createEquipmentItem,
  ensureSystemName,
  listEquipmentItems,
  listEquipmentSystems,
  listFieldDefs,
} from "@/lib/equipment/repository";
import { parseEquipmentStatus } from "@/lib/equipment/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const [items, systems, fieldDefs] = await Promise.all([
    listEquipmentItems(),
    listEquipmentSystems(),
    listFieldDefs(false),
  ]);
  return NextResponse.json({ items, systems, fieldDefs });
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
  if (!input.code.trim() || !input.name.trim() || !input.category.trim() || !input.systemName.trim()) {
    return NextResponse.json({ error: "Código, nombre, categoría y sistema son obligatorios" }, { status: 400 });
  }
  await ensureSystemName(input.systemName);
  const result = await createEquipmentItem(input);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.item);
}