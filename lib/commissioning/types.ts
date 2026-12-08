export type CommissioningIconKey = "checklist" | "tools" | "shield" | "gauge";

export type CommissioningFieldType = "text" | "textarea" | "number" | "date" | "select";

export type CommissioningEstado = "pendiente" | "en_proceso" | "finalizado";

export type CommissioningStage = {
  id: string;
  name: string;
  summary: string;
  iconKey: CommissioningIconKey;
  sortOrder: number;
  totalRows: number;
  closedRows: number;
};

export type CommissioningTable = {
  id: string;
  stageId: string;
  name: string;
  sortOrder: number;
};

export type CommissioningColumnDef = {
  id: string;
  tableId: string;
  columnKey: string;
  label: string;
  fieldType: CommissioningFieldType;
  options: string[];
  sortOrder: number;
  required: boolean;
};

export type CommissioningRow = {
  id: string;
  tableId: string;
  cells: Record<string, string>;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CommissioningStageBundle = {
  stage: Omit<CommissioningStage, "totalRows" | "closedRows">;
  tables: Array<{
    table: CommissioningTable;
    columns: CommissioningColumnDef[];
    rows: CommissioningRow[];
  }>;
};

export const ESTADO_LABELS: Record<CommissioningEstado, string> = {
  pendiente: "PENDIENTE",
  en_proceso: "EN PROCESO",
  finalizado: "FINALIZADO",
};

export function parseCommissioningIcon(value: unknown): CommissioningIconKey {
  if (value === "tools" || value === "shield" || value === "gauge") return value;
  return "checklist";
}

export function parseFieldType(value: unknown): CommissioningFieldType {
  if (value === "textarea" || value === "number" || value === "date" || value === "select") return value;
  return "text";
}

export function rowEstado(cells: Record<string, string>): CommissioningEstado {
  const raw = (cells.estado ?? "").toLowerCase();
  if (raw === "finalizado" || raw === "en_proceso") return raw;
  return "pendiente";
}

export function rowAvance(cells: Record<string, string>): number {
  const n = Number(cells.avance);
  if (!Number.isFinite(n)) return rowEstado(cells) === "finalizado" ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}