#!/usr/bin/env node
/**
 * Aplica supabase/migrations/005_equipment.sql en el proyecto remoto.
 *
 * Opción A — token de Supabase CLI / cuenta (recomendado en CI):
 *   SUPABASE_ACCESS_TOKEN=... node scripts/apply-equipment-migration.mjs
 *
 * Opción B — conexión Postgres directa (Settings → Database → connection string):
 *   DATABASE_URL='postgresql://...' node scripts/apply-equipment-migration.mjs --pg
 *
 * Sin credenciales de base: pegar el SQL en Dashboard → SQL Editor.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const projectRef = "xyuhembqovjwivtzxaqm";
const sqlPath = path.join(root, "supabase/migrations/005_equipment.sql");
const sql = fs.readFileSync(sqlPath, "utf8");

async function applyViaManagementApi() {
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (!token) return { ok: false, reason: "no SUPABASE_ACCESS_TOKEN" };
  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: sql }),
  });
  const body = await res.text();
  if (!res.ok) return { ok: false, reason: `API ${res.status}: ${body.slice(0, 400)}` };
  return { ok: true, reason: "management-api" };
}

async function applyViaPg() {
  const url = (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "").trim();
  if (!url) return { ok: false, reason: "no DATABASE_URL" };
  const pg = await import("pg");
  const client = new pg.default.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(sql);
    return { ok: true, reason: "postgres" };
  } finally {
    await client.end();
  }
}

async function main() {
  const usePg = process.argv.includes("--pg");
  const result = usePg ? await applyViaPg() : await applyViaManagementApi();
  if (result.ok) {
    console.log(`Migración 005 aplicada vía ${result.reason}.`);
    return;
  }
  if (!usePg && process.env.SUPABASE_ACCESS_TOKEN) {
    console.error(result.reason);
    process.exit(1);
  }
  if (usePg) {
    console.error(result.reason);
    process.exit(1);
  }
  const fallback = await applyViaPg();
  if (fallback.ok) {
    console.log(`Migración 005 aplicada vía ${fallback.reason}.`);
    return;
  }
  console.error(
    [
      "No se pudo aplicar la migración de forma automática (falta SUPABASE_ACCESS_TOKEN o DATABASE_URL).",
      "",
      "En Supabase Dashboard → SQL Editor, ejecuta:",
      sqlPath,
      "",
      "O define una de:",
      "  SUPABASE_ACCESS_TOKEN  (Personal Access Token en supabase.com/dashboard/account/tokens)",
      "  DATABASE_URL           (cadena Postgres del proyecto) + flag --pg",
    ].join("\n"),
  );
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});