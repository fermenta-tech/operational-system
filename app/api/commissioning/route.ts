import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/lib/equipment/api-auth";
import { createCommissioningStage, listCommissioningStages } from "@/lib/commissioning/repository";
import { parseCommissioningIcon } from "@/lib/commissioning/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireSession();
  if (auth.response) return auth.response;
  const stages = await listCommissioningStages();
  return NextResponse.json({ stages });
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
  const result = await createCommissioningStage({
    name: String(body.name ?? ""),
    summary: String(body.summary ?? ""),
    iconKey: parseCommissioningIcon(body.iconKey),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result.stage);
}