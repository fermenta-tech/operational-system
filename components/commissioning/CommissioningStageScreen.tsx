"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { confirmAction } from "@/components/dialogs";
import type {
  CommissioningColumnDef,
  CommissioningRow,
  CommissioningStageBundle,
} from "@/lib/commissioning/types";
import { ESTADO_LABELS, rowAvance, rowEstado } from "@/lib/commissioning/types";

type Props = {
  isAdmin: boolean;
  initialBundle: CommissioningStageBundle;
};

function formatDate(value: string): string {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

function emptyCells(columns: CommissioningColumnDef[]): Record<string, string> {
  const cells: Record<string, string> = {};
  for (const col of columns) {
    if (col.columnKey === "estado") cells[col.columnKey] = "pendiente";
    else if (col.columnKey === "avance") cells[col.columnKey] = "0";
    else cells[col.columnKey] = "";
  }
  return cells;
}

function cellInput(
  col: CommissioningColumnDef,
  value: string,
  onChange: (next: string) => void,
  readOnly: boolean,
) {
  if (col.fieldType === "select") {
    return (
      <select value={value} disabled={readOnly} onChange={(e) => onChange(e.target.value)}>
        {(col.options.length ? col.options : ["pendiente", "en_proceso", "finalizado"]).map((opt) => (
          <option key={opt} value={opt}>
            {ESTADO_LABELS[opt as keyof typeof ESTADO_LABELS] ?? opt}
          </option>
        ))}
      </select>
    );
  }
  if (col.fieldType === "textarea") {
    return (
      <textarea rows={2} readOnly={readOnly} value={value} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <input
      type={col.fieldType === "number" ? "number" : col.fieldType === "date" ? "date" : "text"}
      readOnly={readOnly}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function CommissioningStageScreen({ isAdmin, initialBundle }: Props) {
  const [bundle, setBundle] = useState(initialBundle);
  const [activeTableId, setActiveTableId] = useState(initialBundle.tables[0]?.table.id ?? "");
  const [query, setQuery] = useState("");
  const [tipoFilter, setTipoFilter] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [chipTipo, setChipTipo] = useState("");
  const [showColumns, setShowColumns] = useState(false);
  const [newColumnLabel, setNewColumnLabel] = useState("");
  const [newTableName, setNewTableName] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<CommissioningRow | null>(null);
  const [formCells, setFormCells] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const active = useMemo(
    () => bundle.tables.find((t) => t.table.id === activeTableId) ?? bundle.tables[0],
    [bundle.tables, activeTableId],
  );

  const tipos = useMemo(() => {
    if (!active) return [];
    const set = new Set<string>();
    for (const row of active.rows) {
      const t = row.cells.tipo?.trim();
      if (t) set.add(t);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [active]);

  const filteredRows = useMemo(() => {
    if (!active) return [];
    const q = query.trim().toLowerCase();
    const tipo = chipTipo || tipoFilter;
    return active.rows.filter((row) => {
      const estado = rowEstado(row.cells);
      if (tipo && (row.cells.tipo ?? "") !== tipo) return false;
      if (estadoFilter && estado !== estadoFilter) return false;
      if (!q) return true;
      return Object.values(row.cells).join(" ").toLowerCase().includes(q);
    });
  }, [active, query, tipoFilter, estadoFilter, chipTipo]);

  async function reload() {
    const res = await fetch(`/api/commissioning/stages/${bundle.stage.id}`, { credentials: "include" });
    if (!res.ok) return;
    const data = (await res.json()) as CommissioningStageBundle;
    setBundle(data);
    if (!data.tables.some((t) => t.table.id === activeTableId) && data.tables[0]) {
      setActiveTableId(data.tables[0].table.id);
    }
  }

  function openRow(row: CommissioningRow) {
    setEditingRow(row);
    setFormCells({ ...row.cells });
    setModalOpen(true);
  }

  function openCreate() {
    if (!active) return;
    setEditingRow(null);
    setFormCells(emptyCells(active.columns));
    setModalOpen(true);
  }

  async function saveRow() {
    if (!active) return;
    setSaving(true);
    try {
      const res = editingRow
        ? await fetch(`/api/commissioning/rows/${editingRow.id}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cells: formCells }),
          })
        : await fetch(`/api/commissioning/tables/${active.table.id}/rows`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cells: formCells }),
          });
      if (!res.ok) return;
      setModalOpen(false);
      await reload();
    } finally {
      setSaving(false);
    }
  }

  async function removeRow() {
    if (!editingRow) return;
    if (!(await confirmAction("Eliminar registro", "¿Quitar esta actividad de la tabla?", "Eliminar"))) return;
    await fetch(`/api/commissioning/rows/${editingRow.id}`, { method: "DELETE", credentials: "include" });
    setModalOpen(false);
    await reload();
  }

  async function addColumn() {
    if (!active) return;
    const label = newColumnLabel.trim();
    if (!label) return;
    const res = await fetch(`/api/commissioning/tables/${active.table.id}/columns`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    });
    if (!res.ok) return;
    setNewColumnLabel("");
    await reload();
  }

  async function addTable() {
    const label = newTableName.trim();
    if (!label) return;
    const res = await fetch(`/api/commissioning/stages/${bundle.stage.id}/tables`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: label }),
    });
    if (!res.ok) return;
    const table = await res.json();
    setNewTableName("");
    if (table?.id) setActiveTableId(table.id);
    await reload();
  }

  function renderCell(col: CommissioningColumnDef, row: CommissioningRow) {
    const value = row.cells[col.columnKey] ?? "";
    if (col.columnKey === "actividad") {
      const ref = row.cells.actividad_ref ?? "";
      return (
        <>
          <strong>{value || "—"}</strong>
          {ref ? <small>{ref}</small> : null}
        </>
      );
    }
    if (col.columnKey === "estado" || (col.fieldType === "select" && col.columnKey === "estado")) {
      const estado = rowEstado(row.cells);
      return <span className={`cx-estado cx-estado--${estado}`}>{ESTADO_LABELS[estado]}</span>;
    }
    if (col.columnKey === "avance" || col.fieldType === "number" && col.columnKey === "avance") {
      const pct = rowAvance(row.cells);
      return (
        <div className="cx-progress">
          <span style={{ width: `${pct}%` }} />
          <small>{pct}%</small>
        </div>
      );
    }
    if (col.fieldType === "date") return formatDate(value);
    return value || "—";
  }

  if (!active) {
    return (
      <p className="muted">
        Esta etapa no tiene tablas. {isAdmin ? "Añade una tabla abajo." : "Pide al administrador que configure los datos."}
      </p>
    );
  }

  return (
    <div className="commissioning-stage-screen">
      <p className="commissioning-back">
        <Link href="/operacion/comisionamiento">← Comisionamiento</Link>
      </p>

      {bundle.tables.length > 1 ? (
        <div className="cx-table-tabs">
          {bundle.tables.map(({ table }) => (
            <button
              key={table.id}
              type="button"
              className={table.id === active.table.id ? "on" : undefined}
              onClick={() => {
                setActiveTableId(table.id);
                setChipTipo("");
              }}
            >
              {table.name}
            </button>
          ))}
        </div>
      ) : null}

      {tipos.length > 0 ? (
        <div className="cx-chips" role="tablist" aria-label="Filtrar por tipo">
          <button type="button" className={!chipTipo ? "on" : undefined} onClick={() => setChipTipo("")}>
            Todos ({active.rows.length})
          </button>
          {tipos.map((tipo) => {
            const count = active.rows.filter((r) => r.cells.tipo === tipo).length;
            return (
              <button
                key={tipo}
                type="button"
                className={chipTipo === tipo ? "on" : undefined}
                onClick={() => setChipTipo(chipTipo === tipo ? "" : tipo)}
              >
                {tipo} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      <header className="equipment-toolbar">
        <input
          type="search"
          className="equipment-search cx-search-wide"
          placeholder="Buscar actividad, sistema, equipo o responsable…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="equipment-toolbar-actions">
          <select value={tipoFilter} onChange={(e) => setTipoFilter(e.target.value)} aria-label="Tipo">
            <option value="">Todos los tipos</option>
            {tipos.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select value={estadoFilter} onChange={(e) => setEstadoFilter(e.target.value)} aria-label="Estado">
            <option value="">Todos los estados</option>
            <option value="pendiente">Pendiente</option>
            <option value="en_proceso">En proceso</option>
            <option value="finalizado">Finalizado</option>
          </select>
          {isAdmin ? (
            <>
              <button type="button" className="btn ghost" onClick={() => setShowColumns((v) => !v)}>
                Columnas
              </button>
              <button type="button" className="btn primary" onClick={openCreate}>
                + Actividad
              </button>
            </>
          ) : null}
        </div>
      </header>

      <p className="cx-count muted">
        {filteredRows.length} de {active.rows.length} actividades
      </p>

      {isAdmin && showColumns ? (
        <section className="card commissioning-admin">
          <h3>Columnas de «{active.table.name}»</h3>
          <ul className="equipment-field-list">
            {active.columns.map((col) => (
              <li key={col.id}>
                <strong>{col.label}</strong>
                <span className="muted">{col.columnKey}</span>
              </li>
            ))}
          </ul>
          <div className="equipment-field-add">
            <input
              type="text"
              placeholder="Nueva columna"
              value={newColumnLabel}
              onChange={(e) => setNewColumnLabel(e.target.value)}
            />
            <button type="button" className="btn primary" onClick={() => void addColumn()}>
              Añadir columna
            </button>
          </div>
          <h3>Nueva tabla en esta etapa</h3>
          <div className="equipment-field-add">
            <input
              type="text"
              placeholder="Nombre de la tabla"
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
            />
            <button type="button" className="btn ghost" onClick={() => void addTable()}>
              Crear tabla
            </button>
          </div>
        </section>
      ) : null}

      <div className="equipment-table-wrap card">
        <table className="equipment-table commissioning-table">
          <thead>
            <tr>
              {active.columns.map((col) => (
                <th key={col.id}>{col.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => (
              <tr key={row.id} className="clickable" onClick={() => openRow(row)}>
                {active.columns.map((col) => (
                  <td key={col.id}>{renderCell(col, row)}</td>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={active.columns.length} className="muted">
                  No hay actividades que coincidan.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {modalOpen ? (
        <div className="eq-modal-backdrop" role="presentation" onClick={() => setModalOpen(false)}>
          <div className="eq-modal" role="dialog" aria-labelledby="cx-modal-title" onClick={(e) => e.stopPropagation()}>
            <header className="eq-modal-head">
              <div>
                <h2 id="cx-modal-title">{editingRow ? "Editar actividad" : "Nueva actividad"}</h2>
                <p>Completa los campos configurados para esta tabla.</p>
              </div>
              <button type="button" className="eq-modal-close" aria-label="Cerrar" onClick={() => setModalOpen(false)}>
                ×
              </button>
            </header>
            <div className="eq-form-grid">
              {active.columns.map((col) => (
                <label key={col.id} className={col.fieldType === "textarea" ? "eq-span-2" : undefined}>
                  {col.label}
                  {col.required ? " *" : ""}
                  {cellInput(col, formCells[col.columnKey] ?? "", (next) => {
                    setFormCells((prev) => {
                      const cells = { ...prev, [col.columnKey]: next };
                      if (col.columnKey === "estado" && next === "finalizado") cells.avance = "100";
                      return cells;
                    });
                  }, false)}
                </label>
              ))}
            </div>
            <footer className="eq-modal-foot">
              {isAdmin && editingRow ? (
                <button type="button" className="btn ghost danger" onClick={() => void removeRow()}>
                  Eliminar
                </button>
              ) : (
                <span />
              )}
              <div className="eq-modal-foot-actions">
                <button type="button" className="btn ghost" onClick={() => setModalOpen(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn primary" disabled={saving} onClick={() => void saveRow()}>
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