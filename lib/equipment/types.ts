export type EquipmentStatus = "activo" | "en_proceso" | "inactivo";

export type EquipmentFieldType = "text" | "number" | "textarea";

export type EquipmentFieldDef = {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: EquipmentFieldType;
  placeholder: string;
  sortOrder: number;
  required: boolean;
  active: boolean;
};

export type EquipmentItem = {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  category: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  systemName: string;
  status: EquipmentStatus;
  extra: Record<string, string>;
  photoUrls: string[];
  createdAt: string;
  updatedAt: string;
};

export type EquipmentSystem = {
  id: string;
  name: string;
  sortOrder: number;
};

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  activo: "ACTIVO",
  en_proceso: "EN PROCESO",
  inactivo: "INACTIVO",
};

export function parseEquipmentStatus(value: unknown): EquipmentStatus {
  if (value === "en_proceso" || value === "inactivo") return value;
  return "activo";
}