"use client";

import Link from "next/link";
import { useState } from "react";
import type { CommissioningIconKey, CommissioningStage } from "@/lib/commissioning/types";

type Props = {
  isAdmin: boolean;
  initialStages: CommissioningStage[];
};

const ICON_GLYPH: Record<CommissioningIconKey, string> = {
  checklist: "☑",
  tools: "🛠",
  shield: "🛡",
  gauge: "⏱",
};

function progressLabel(stage: CommissioningStage): string {
  if (!stage.totalRows) return "Sin registros";
  return `${stage.closedRows}/${stage.totalRows} finalizados`;
}

export function CommissioningStagesScreen({ isAdmin, initialStages }: Props) {
  const [stages, setStages] = useState(initialStages);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);

  async function reload() {
    const res = await fetch("/api/commissioning", { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    setStages(data.stages ?? []);
  }

  async function addStage() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const res = await fetch("/api/commissioning", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, summary, iconKey: "checklist" }),
      });
      if (res.ok) {
        setName("");
        setSummary("");
        await reload();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="commissioning-stages">
      {isAdmin ? (
        <section className="card commissioning-admin">
          <h2>Nueva etapa de comisionamiento</h2>
          <p className="hint">Cada etapa puede tener una o varias tablas con columnas configurables.</p>
          <div className="commissioning-admin-row">
            <input
              type="text"
              placeholder="Nombre de la etapa"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              type="text"
              placeholder="Descripción breve (opcional)"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <button type="button" className="btn primary" disabled={saving} onClick={() => void addStage()}>
              Añadir etapa
            </button>
          </div>
        </section>
      ) : null}

      <div className="commissioning-stage-list">
        {stages.map((stage) => (
          <Link key={stage.id} className="commissioning-stage-card" href={`/operacion/comisionamiento/${stage.id}`}>
            <span className="commissioning-stage-icon" aria-hidden>
              {ICON_GLYPH[stage.iconKey]}
            </span>
            <span className="commissioning-stage-body">
              <strong>{stage.name}</strong>
              <span>{progressLabel(stage)}</span>
              {stage.summary ? <small>{stage.summary}</small> : null}
            </span>
            <span className="commissioning-stage-arrow" aria-hidden>
              ↗
            </span>
          </Link>
        ))}
        {stages.length === 0 ? (
          <p className="muted">
            No hay etapas todavía. {isAdmin ? "Crea la primera arriba o aplica la migración 006 en Supabase." : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}