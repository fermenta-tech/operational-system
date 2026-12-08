import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

export async function requireSession() {
  const session = await getSession();
  if (!session) {
    return { session: null, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session, response: null as null };
}

export async function requireAdmin() {
  const auth = await requireSession();
  if (auth.response) return auth;
  if (auth.session!.role !== "admin") {
    return { session: null, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return auth;
}