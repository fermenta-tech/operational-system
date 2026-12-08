import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CommissioningColumnDef,
  CommissioningFieldType,
  CommissioningIconKey,
  CommissioningRow,
  CommissioningStage,
  CommissioningStageBundle,
  CommissioningTable,
} from "@/lib/commissioning/types";
import { parseCommissioningIcon, parseFieldType, rowEstado } from "@/lib/commissioning/types";

type StageRow = {
  id: string;
  name: string;
  summary: string;
  icon_key: CommissioningIconKey;
  sort_order: number;
};

type TableRow = {
  id: string;
  stage_id: string;
  name: string;
  sort_order: number;
};

type ColumnRow = {
  id: string;
  table_id: string;
  column_key: string;
  label: string;
  field_type: CommissioningFieldType;
  options: string[] | null;
  sort_order: number;
  required: boolean;
};

type DataRow = {
  id: string;
  table_id: string;
  cells: Record<string, string> | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

function toColumn(row: ColumnRow): CommissioningColumnDef {
  return {
    id: row.id,
    tableId: row.table_id,
    columnKey: row.column_key,
    label: row.label,
    fieldType: row.field_type,
    options: Array.isArray(row.options) ? row.options.map(String) : [],
    sortOrder: row.sort_order ?? 0,
    required: !!row.required,
  };
}

function toRow(row: DataRow): CommissioningRow {
  return {
    id: row.id,
    tableId: row.table_id,
    cells: (row.cells && typeof row.cells === "object" ? row.cells : {}) as Record<string, string>,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function slugKey(label: string): string {
  const base = label
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return base || "campo";
}

async function countStageRows(stageId: string): Promise<{ total: number; closed: number }> {
  const supabase = createSupabaseAdminClient();
  const { data: tables } = await supabase
    .from("commissioning_tables")
    .select("id")
    .eq("stage_id", stageId);
  const tableIds = (tables ?? []).map((t) => t.id as string);
  if (!tableIds.length) return { total: 0, closed: 0 };
  const { data: rows } = await supabase.from("commissioning_rows").select("cells").in("table_id", tableIds);
  const list = (rows ?? []) as { cells: Record<string, string> | null }[];
  let closed = 0;
  for (const r of list) {
    const cells = (r.cells ?? {}) as Record<string, string>;
    if (rowEstado(cells) === "finalizado") closed += 1;
  }
  return { total: list.length, closed };
}

export async function listCommissioningStages(): Promise<CommissioningStage[]> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("commissioning_stages")
    .select("id, name, summary, icon_key, sort_order")
    .order("sort_order", { ascending: true });
  if (error || !data) return [];
  const stages = data as StageRow[];
  const withCounts = await Promise.all(
    stages.map(async (stage) => {
      const { total, closed } = await countStageRows(stage.id);
      return {
        id: stage.id,
        name: stage.name,
        summary: stage.summary ?? "",
        iconKey: parseCommissioningIcon(stage.icon_key),
        sortOrder: stage.sort_order ?? 0,
        totalRows: total,
        closedRows: closed,
      };
    }),
  );
  return withCounts;
}

export async function getCommissioningStageBundle(stageId: string): Promise<CommissioningStageBundle | null> {
  const supabase = createSupabaseAdminClient();
  const { data: stageData, error: stageError } = await supabase
    .from("commissioning_stages")
    .select("id, name, summary, icon_key, sort_order")
    .eq("id", stageId)
    .maybeSingle();
  if (stageError || !stageData) return null;
  const stage = stageData as StageRow;

  const { data: tableData } = await supabase
    .from("commissioning_tables")
    .select("id, stage_id, name, sort_order")
    .eq("stage_id", stageId)
    .order("sort_order", { ascending: true });
  const tables = (tableData ?? []) as TableRow[];
  const tableIds = tables.map((t) => t.id);

  let columns: ColumnRow[] = [];
  let rows: DataRow[] = [];
  if (tableIds.length) {
    const { data: colData } = await supabase
      .from("commissioning_column_defs")
      .select("*")
      .in("table_id", tableIds)
      .order("sort_order", { ascending: true });
    columns = (colData ?? []) as ColumnRow[];
    const { data: rowData } = await supabase
      .from("commissioning_rows")
      .select("*")
      .in("table_id", tableIds)
      .order("sort_order", { ascending: true });
    rows = (rowData ?? []) as DataRow[];
  }

  return {
    stage: {
      id: stage.id,
      name: stage.name,
      summary: stage.summary ?? "",
      iconKey: parseCommissioningIcon(stage.icon_key),
      sortOrder: stage.sort_order ?? 0,
    },
    tables: tables.map((table) => ({
      table: {
        id: table.id,
        stageId: table.stage_id,
        name: table.name,
        sortOrder: table.sort_order ?? 0,
      },
      columns: columns.filter((c) => c.table_id === table.id).map(toColumn),
      rows: rows.filter((r) => r.table_id === table.id).map(toRow),
    })),
  };
}

export async function createCommissioningStage(input: {
  name: string;
  summary?: string;
  iconKey?: CommissioningIconKey;
}): Promise<{ ok: true; stage: CommissioningStage } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Nombre obligatorio" };
  const supabase = createSupabaseAdminClient();
  const { data: maxRow } = await supabase
    .from("commissioning_stages")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxRow?.sort_order ?? 0) + 1;
  const { data, error } = await supabase
    .from("commissioning_stages")
    .insert({
      name,
      summary: (input.summary ?? "").trim(),
      icon_key: parseCommissioningIcon(input.iconKey),
      sort_order: sortOrder,
    })
    .select("id, name, summary, icon_key, sort_order")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "No se pudo crear" };
  const row = data as StageRow;
  return {
    ok: true,
    stage: {
      id: row.id,
      name: row.name,
      summary: row.summary ?? "",
      iconKey: parseCommissioningIcon(row.icon_key),
      sortOrder: row.sort_order ?? 0,
      totalRows: 0,
      closedRows: 0,
    },
  };
}

export async function deleteCommissioningStage(stageId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("commissioning_stages").delete().eq("id", stageId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function createCommissioningTable(
  stageId: string,
  name: string,
): Promise<{ ok: true; table: CommissioningTable } | { ok: false; error: string }> {
  const label = name.trim();
  if (!label) return { ok: false, error: "Nombre obligatorio" };
  const supabase = createSupabaseAdminClient();
  const { data: maxRow } = await supabase
    .from("commissioning_tables")
    .select("sort_order")
    .eq("stage_id", stageId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxRow?.sort_order ?? 0) + 1;
  const { data, error } = await supabase
    .from("commissioning_tables")
    .insert({ stage_id: stageId, name: label, sort_order: sortOrder })
    .select("id, stage_id, name, sort_order")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "No se pudo crear tabla" };
  const row = data as TableRow;
  return {
    ok: true,
    table: { id: row.id, stageId: row.stage_id, name: row.name, sortOrder: row.sort_order ?? 0 },
  };
}

export async function createColumnDef(
  tableId: string,
  input: { label: string; fieldType?: CommissioningFieldType; options?: string[] },
): Promise<{ ok: true; column: CommissioningColumnDef } | { ok: false; error: string }> {
  const label = input.label.trim();
  if (!label) return { ok: false, error: "Etiqueta obligatoria" };
  const supabase = createSupabaseAdminClient();
  const baseKey = slugKey(label);
  let columnKey = baseKey;
  for (let i = 0; i < 20; i += 1) {
    const { data: existing } = await supabase
      .from("commissioning_column_defs")
      .select("id")
      .eq("table_id", tableId)
      .eq("column_key", columnKey)
      .maybeSingle();
    if (!existing) break;
    columnKey = `${baseKey}_${i + 1}`;
  }
  const { data: maxRow } = await supabase
    .from("commissioning_column_defs")
    .select("sort_order")
    .eq("table_id", tableId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxRow?.sort_order ?? 0) + 1;
  const fieldType = parseFieldType(input.fieldType);
  const options = fieldType === "select" ? input.options ?? ["pendiente", "en_proceso", "finalizado"] : [];
  const { data, error } = await supabase
    .from("commissioning_column_defs")
    .insert({
      table_id: tableId,
      column_key: columnKey,
      label,
      field_type: fieldType,
      options,
      sort_order: sortOrder,
    })
    .select("*")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "No se pudo crear columna" };
  return { ok: true, column: toColumn(data as ColumnRow) };
}

export async function deleteColumnDef(columnId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("commissioning_column_defs").delete().eq("id", columnId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function createCommissioningRow(
  tableId: string,
  cells: Record<string, string>,
): Promise<{ ok: true; row: CommissioningRow } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const { data: maxRow } = await supabase
    .from("commissioning_rows")
    .select("sort_order")
    .eq("table_id", tableId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxRow?.sort_order ?? 0) + 1;
  const { data, error } = await supabase
    .from("commissioning_rows")
    .insert({ table_id: tableId, cells, sort_order: sortOrder })
    .select("*")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "No se pudo crear registro" };
  return { ok: true, row: toRow(data as DataRow) };
}

export async function updateCommissioningRow(
  rowId: string,
  cells: Record<string, string>,
): Promise<{ ok: true; row: CommissioningRow } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("commissioning_rows")
    .update({ cells, updated_at: new Date().toISOString() })
    .eq("id", rowId)
    .select("*")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "No se pudo guardar" };
  return { ok: true, row: toRow(data as DataRow) };
}

export async function deleteCommissioningRow(rowId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("commissioning_rows").delete().eq("id", rowId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}