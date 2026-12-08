"use client";

import { useMemo, useState } from "react";
import type {
  EquipmentFieldDef,
  EquipmentItem,
  EquipmentStatus,
  EquipmentSystem,
} from "@/lib/equipment/types";
import { EQUIPMENT_STATUS_LABELS } from "@/lib/equipment/types";
import { confirmAction } from "@/components/dialogs";

type Props = {
  isAdmin: boolean;
  initialItems: EquipmentItem[];
  initialSystems: EquipmentSystem[];
  initialFieldDefs: EquipmentFieldDef[];
};

type FormState = {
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
};

function emptyForm(extraKeys: string[]): FormState {
  const extra: Record<string, string> = {};
  for (const key of extraKeys) extra[key] = "";
  return {
    code: "",
    name: "",
    subtitle: "",
    category: "",
    manufacturer: "",
    model: "",
    serialNumber: "",
    systemName: "",
    status: "activo",
    extra,
  };
}

function itemToForm(item: EquipmentItem, fieldDefs: EquipmentFieldDef[]): FormState {
  const extra: Record<string, string> = {};
  for (const def of fieldDefs) extra[def.fieldKey] = item.extra?.[def.fieldKey] ?? "";
  return {
    code: item.code,
    name: item.name,
    subtitle: item.subtitle,
    category: item.category,
    manufacturer: item.manufacturer,
    model: item.model,
    serialNumber: item.serialNumber,
    systemName: item.systemName,
    status: item.status,
    extra,
  };
}

export function EquipmentScreen({ isAdmin, initialItems, initialSystems, initialFieldDefs }: Props) {
  const [items, setItems] = useState(initialItems);
  const [systems, setSystems] = useState(initialSystems);
  const [fieldDefs, setFieldDefs] = useState(initialFieldDefs);
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(initialFieldDefs.map((d) => d.fieldKey)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showFieldAdmin, setShowFieldAdmin] = useState(false);
  const [newFieldLabel, setNewFieldLabel] = useState("");

  const systemNames = useMemo(() => {
    const fromItems = items.map((i) => i.systemName).filter(Boolean);
    const fromCatalog = systems.map((s) => s.name);
    return [...new Set([...fromCatalog, ...fromItems])].sort((a, b) => a.localeCompare(b, "es"));
  }, [items, systems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [item.code, item.name, item.category, item.manufacturer, item.systemName, item.subtitle]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [items, query]);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm(fieldDefs.map((d) => d.fieldKey)));
    setError("");
    setModalOpen(true);
  }

  function openEdit(item: EquipmentItem) {
    if (!isAdmin) return;
    setEditingId(item.id);
    setForm(itemToForm(item, fieldDefs));
    setError("");
    setModalOpen(true);
  }

  async function reload() {
    const res = await fetch("/api/equipment", { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.items ?? []);
    setSystems(data.systems ?? []);
    setFieldDefs(data.fieldDefs ?? []);
  }

  async function saveEquipment() {
    setSaving(true);
    setError("");
    const payload = { ...form };
    try {
      const res = await fetch(editingId ? `/api/equipment/${editingId}` : "/api/equipment", {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "No se pudo guardar");
        return;
      }
      setModalOpen(false);
      await reload();
    } finally {
      setSaving(false);
    }
  }

  async function removeEquipment(id: string) {
    if (!(await confirmAction("Eliminar equipo", "¿Quitar este registro del inventario?", "Eliminar"))) return;
    const res = await fetch(`/api/equipment/${id}`, { method: "DELETE", credentials: "include" });
    if (res.ok) await reload();
  }

  async function addFieldDef() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const res = await fetch("/api/equipment/field-defs", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    });
    if (!res.ok) return;
    const created = await res.json();
    setNewFieldLabel("");
    if (created?.fieldKey) {
      setForm((prev) => ({ ...prev, extra: { ...prev.extra, [created.fieldKey]: "" } }));
    }
    await reload();
  }

  async function removeFieldDef(id: string) {
    if (!(await confirmAction("Quitar campo", "El campo dejará de mostrarse en formularios nuevos.", "Quitar"))) return;
    await fetch(`/api/equipment/field-defs/${id}`, { method: "DELETE", credentials: "include" });
    await reload();
  }

  return (
    <div className="equipment-screen">
      <header className="equipment-toolbar">
        <input
          type="search"
          className="equipment-search"
          placeholder="Buscar por código, nombre, categoría…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="equipment-toolbar-actions">
          {isAdmin ? (
            <>
              <button type="button" className="btn ghost" onClick={() => setShowFieldAdmin((v) => !v)}>
                {showFieldAdmin ? "Ocultar campos" : "Campos dinámicos"}
              </button>
              <button type="button" className="btn primary" onClick={openCreate}>
                + Nuevo equipo
              </button>
            </>
          ) : null}
        </div>
      </header>

      {isAdmin && showFieldAdmin ? (
        <section className="equipment-field-admin card">
          <h2>Campos técnicos adicionales</h2>
          <p className="hint">
            El administrador define aquí los atributos extra (capacidad, presión, etc.). Aparecen en el formulario de
            cada equipo.
          </p>
          <ul className="equipment-field-list">
            {fieldDefs.map((def) => (
              <li key={def.id}>
                <strong>{def.label}</strong>
                <span className="muted">{def.fieldKey}</span>
                <button type="button" className="btn ghost btn-sm" onClick={() => void removeFieldDef(def.id)}>
                  Quitar
                </button>
              </li>
            ))}
            {fieldDefs.length === 0 ? <li className="muted">Aún no hay campos dinámicos.</li> : null}
          </ul>
          <h3>Nuevo campo</h3>
          <div className="equipment-field-add">
            <input
              type="text"
              placeholder="Ej. Capacidad, Presión succión…"
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
            />
            <button type="button" className="btn primary" onClick={() => void addFieldDef()}>
              Añadir campo
            </button>
          </div>
        </section>
      ) : null}

      <div className="equipment-table-wrap card">
        <table className="equipment-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Equipo</th>
              <th>Categoría</th>
              <th>Fabricante</th>
              <th>Sistema</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr
                key={item.id}
                className={isAdmin ? "clickable" : undefined}
                onClick={() => openEdit(item)}
              >
                <td className="eq-code">{item.code}</td>
                <td>
                  <strong>{item.name}</strong>
                  {item.subtitle ? <small>{item.subtitle}</small> : null}
                </td>
                <td>{item.category}</td>
                <td>{item.manufacturer || "—"}</td>
                <td>{item.systemName}</td>
                <td>
                  <span className={`eq-status eq-status--${item.status}`}>
                    {EQUIPMENT_STATUS_LABELS[item.status]}
                  </span>
                </td>
              </tr>
            ))}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No hay equipos que coincidan.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {modalOpen ? (
        <div className="eq-modal-backdrop" role="presentation" onClick={() => setModalOpen(false)}>
          <div className="eq-modal" role="dialog" aria-labelledby="eq-modal-title" onClick={(e) => e.stopPropagation()}>
            <header className="eq-modal-head">
              <div>
                <h2 id="eq-modal-title">{editingId ? "Editar equipo" : "Nuevo equipo"}</h2>
                <p>Campos básicos fijos + atributos que defina el administrador.</p>
              </div>
              <button type="button" className="eq-modal-close" aria-label="Cerrar" onClick={() => setModalOpen(false)}>
                ×
              </button>
            </header>
            <div className="eq-form-grid">
              <label className="eq-span-2">
                Sistema *
                <input
                  list="eq-systems"
                  value={form.systemName}
                  onChange={(e) => setForm((f) => ({ ...f, systemName: e.target.value }))}
                  placeholder="Seleccionar o escribir sistema…"
                />
              </label>
              <datalist id="eq-systems">
                {systemNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <label>
                Nombre *
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Nombre del equipo"
                />
              </label>
              <label>
                Código *
                <input
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="Ej. P-101A"
                />
              </label>
              <label>
                Categoría *
                <input
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  placeholder="Ej. Bombas"
                />
              </label>
              <label>
                Subtítulo
                <input
                  value={form.subtitle}
                  onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
                  placeholder="Modelo o dato corto bajo el nombre"
                />
              </label>
              <label>
                Fabricante
                <input value={form.manufacturer} onChange={(e) => setForm((f) => ({ ...f, manufacturer: e.target.value }))} />
              </label>
              <label>
                Modelo
                <input value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} />
              </label>
              <label>
                No. serie
                <input value={form.serialNumber} onChange={(e) => setForm((f) => ({ ...f, serialNumber: e.target.value }))} />
              </label>
              <label>
                Estado *
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as EquipmentStatus }))}>
                  <option value="activo">Activo</option>
                  <option value="en_proceso">En proceso</option>
                  <option value="inactivo">Inactivo</option>
                </select>
              </label>
            </div>

            {fieldDefs.length > 0 ? (
              <section className="eq-dynamic-fields">
                <h3>Datos técnicos (dinámicos)</h3>
                <div className="eq-form-grid">
                  {fieldDefs.map((def) => (
                    <label key={def.id} className={def.fieldType === "textarea" ? "eq-span-2" : undefined}>
                      {def.label}
                      {def.required ? " *" : ""}
                      {def.fieldType === "textarea" ? (
                        <textarea
                          rows={2}
                          placeholder={def.placeholder}
                          value={form.extra[def.fieldKey] ?? ""}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, extra: { ...f.extra, [def.fieldKey]: e.target.value } }))
                          }
                        />
                      ) : (
                        <input
                          type={def.fieldType === "number" ? "number" : "text"}
                          placeholder={def.placeholder}
                          value={form.extra[def.fieldKey] ?? ""}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, extra: { ...f.extra, [def.fieldKey]: e.target.value } }))
                          }
                        />
                      )}
                    </label>
                  ))}
                </div>
              </section>
            ) : isAdmin ? (
              <p className="hint">Añade campos dinámicos con el botón «Campos dinámicos» en la barra superior.</p>
            ) : null}

            {error ? <p className="eq-form-error">{error}</p> : null}

            <footer className="eq-modal-foot">
              {editingId ? (
                <button type="button" className="btn ghost danger" onClick={() => void removeEquipment(editingId)}>
                  Eliminar
                </button>
              ) : (
                <span />
              )}
              <div className="eq-modal-foot-actions">
                <button type="button" className="btn ghost" onClick={() => setModalOpen(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn primary" disabled={saving} onClick={() => void saveEquipment()}>
                  {saving ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}