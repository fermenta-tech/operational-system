import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  EquipmentFieldDef,
  EquipmentFieldType,
  EquipmentItem,
  EquipmentStatus,
  EquipmentSystem,
} from "@/lib/equipment/types";

type FieldDefRow = {
  id: string;
  field_key: string;
  label: string;
  field_type: EquipmentFieldType;
  placeholder: string;
  sort_order: number;
  required: boolean;
  active: boolean;
};

type ItemRow = {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  category: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  system_name: string;
  status: EquipmentStatus;
  extra: Record<string, string> | null;
  photo_urls: string[] | null;
  created_at: string;
  updated_at: string;
};

type SystemRow = {
  id: string;
  name: string;
  sort_order: number;
};

function toFieldDef(row: FieldDefRow): EquipmentFieldDef {
  return {
    id: row.id,
    fieldKey: row.field_key,
    label: row.label,
    fieldType: row.field_type,
    placeholder: row.placeholder ?? "",
    sortOrder: row.sort_order ?? 0,
    required: !!row.required,
    active: row.active !== false,
  };
}

function toItem(row: ItemRow): EquipmentItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    subtitle: row.subtitle ?? "",
    category: row.category ?? "",
    manufacturer: row.manufacturer ?? "",
    model: row.model ?? "",
    serialNumber: row.serial_number ?? "",
    systemName: row.system_name ?? "",
    status: row.status,
    extra: (row.extra && typeof row.extra === "object" ? row.extra : {}) as Record<string, string>,
    photoUrls: row.photo_urls ?? [],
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

export async function listEquipmentSystems(): Promise<EquipmentSystem[]> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("equipment_systems")
    .select("id, name, sort_order")
    .order("sort_order", { ascending: true });
  if (error || !data) return [];
  return (data as SystemRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
  }));
}

export async function listFieldDefs(includeInactive = false): Promise<EquipmentFieldDef[]> {
  const supabase = createSupabaseAdminClient();
  let query = supabase.from("equipment_field_defs").select("*").order("sort_order", { ascending: true });
  if (!includeInactive) query = query.eq("active", true);
  const { data, error } = await query;
  if (error || !data) return [];
  return (data as FieldDefRow[]).map(toFieldDef);
}

export async function listEquipmentItems(): Promise<EquipmentItem[]> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("equipment_items")
    .select("*")
    .order("code", { ascending: true });
  if (error || !data) return [];
  return (data as ItemRow[]).map(toItem);
}

export async function getEquipmentItem(id: string): Promise<EquipmentItem | null> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("equipment_items").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return toItem(data as ItemRow);
}

export type UpsertEquipmentInput = {
  code: string;
  name: string;
  subtitle?: string;
  category: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  systemName: string;
  status: EquipmentStatus;
  extra?: Record<string, string>;
  photoUrls?: string[];
};

export async function createEquipmentItem(
  input: UpsertEquipmentInput,
): Promise<{ ok: true; item: EquipmentItem } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const payload = {
    code: input.code.trim(),
    name: input.name.trim(),
    subtitle: input.subtitle?.trim() || "",
    category: input.category.trim(),
    manufacturer: input.manufacturer?.trim() || "",
    model: input.model?.trim() || "",
    serial_number: input.serialNumber?.trim() || "",
    system_name: input.systemName.trim(),
    status: input.status,
    extra: input.extra ?? {},
    photo_urls: input.photoUrls ?? [],
    updated_at: now,
  };
  const { data, error } = await supabase.from("equipment_items").insert(payload).select("*").single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, item: toItem(data as ItemRow) };
}

export async function updateEquipmentItem(
  id: string,
  input: UpsertEquipmentInput,
): Promise<{ ok: true; item: EquipmentItem } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const payload = {
    code: input.code.trim(),
    name: input.name.trim(),
    subtitle: input.subtitle?.trim() || "",
    category: input.category.trim(),
    manufacturer: input.manufacturer?.trim() || "",
    model: input.model?.trim() || "",
    serial_number: input.serialNumber?.trim() || "",
    system_name: input.systemName.trim(),
    status: input.status,
    extra: input.extra ?? {},
    photo_urls: input.photoUrls ?? [],
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase.from("equipment_items").update(payload).eq("id", id).select("*").single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, item: toItem(data as ItemRow) };
}

export async function deleteEquipmentItem(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("equipment_items").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function createFieldDef(input: {
  label: string;
  fieldType?: EquipmentFieldType;
  placeholder?: string;
  required?: boolean;
}): Promise<{ ok: true; def: EquipmentFieldDef } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const label = input.label.trim();
  if (!label) return { ok: false, error: "Etiqueta requerida" };
  const { data: existing } = await supabase.from("equipment_field_defs").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  const sortOrder = existing?.length ? Number((existing[0] as { sort_order: number }).sort_order) + 1 : 0;
  let fieldKey = slugKey(label);
  const { data: clash } = await supabase.from("equipment_field_defs").select("field_key").eq("field_key", fieldKey).maybeSingle();
  if (clash) fieldKey = `${fieldKey}_${sortOrder}`;
  const { data, error } = await supabase
    .from("equipment_field_defs")
    .insert({
      field_key: fieldKey,
      label,
      field_type: input.fieldType ?? "text",
      placeholder: input.placeholder?.trim() || "",
      sort_order: sortOrder,
      required: !!input.required,
      active: true,
    })
    .select("*")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, def: toFieldDef(data as FieldDefRow) };
}

export async function deleteFieldDef(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("equipment_field_defs").update({ active: false }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function ensureSystemName(name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  const supabase = createSupabaseAdminClient();
  await supabase.from("equipment_systems").upsert({ name: trimmed }, { onConflict: "name" });
}