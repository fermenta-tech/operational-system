#!/usr/bin/env node
/**
 * Aplica supabase/migrations/006_commissioning.sql en el proyecto remoto.
 *
 *   SUPABASE_ACCESS_TOKEN=... node scripts/apply-commissioning-migration.mjs
 *   DATABASE_URL='postgresql://...' node scripts/apply-commissioning-migration.mjs --pg
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const projectRef = "xyuhembqovjwivtzxaqm";
const sqlPath = path.join(root, "supabase/migrations/006_commissioning.sql");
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
    console.log(`Migración 006 aplicada vía ${result.reason}.`);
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
    console.log(`Migración 006 aplicada vía ${fallback.reason}.`);
    return;
  }
  console.error(
    [
      "No se pudo aplicar la migración 006 automáticamente.",
      "",
      "En Supabase Dashboard → SQL Editor, ejecuta:",
      sqlPath,
    ].join("\n"),
  );
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});