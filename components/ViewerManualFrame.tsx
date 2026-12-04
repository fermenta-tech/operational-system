"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type PreviewMode = "operator" | "admin";

type Props = {
  manualId: string;
  edit: boolean;
};

export function ViewerManualFrame({ manualId, edit }: Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("admin");

  const src = `/ejemplos/manual-interactivo/index.html?draft=${encodeURIComponent(manualId)}${
    edit ? "&edit=1" : "&published=1"
  }`;

  const postMode = useCallback((mode: PreviewMode) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "iom-view-mode", mode },
      window.location.origin,
    );
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== "iom-view-mode-changed") return;
      const mode = event.data.mode === "operator" ? "operator" : "admin";
      setPreviewMode(mode);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!edit) return;
    postMode(previewMode);
  }, [edit, previewMode, postMode, src]);

  return (
    <div className="desk" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div className="viewer-bar">
        <div className="viewer-bar-start">
          <div>
            <strong>{edit ? "Visor" : "Manual publicado"}</strong>
            <span className="hint" style={{ marginLeft: 12 }}>
              {edit ? "Cambia entre vista operador y edición" : "Solo lectura"}
            </span>
          </div>
          {edit ? (
            <div
              className={`viewer-mode-switch is-${previewMode}`}
              role="group"
              aria-label="Modo de vista"
            >
              <button
                type="button"
                className={`viewer-mode-btn${previewMode === "operator" ? " is-active" : ""}`}
                aria-pressed={previewMode === "operator"}
                onClick={() => setPreviewMode("operator")}
              >
                Operador
              </button>
              <button
                type="button"
                className={`viewer-mode-btn${previewMode === "admin" ? " is-active" : ""}`}
                aria-pressed={previewMode === "admin"}
                onClick={() => setPreviewMode("admin")}
              >
                Administrador
              </button>
            </div>
          ) : null}
        </div>
        <Link className="desk-btn quiet" href="/manuals">
          Manuales
        </Link>
      </div>
      <iframe
        ref={iframeRef}
        className="manual-frame"
        title={`Manual ${manualId}`}
        src={src}
        onLoad={() => {
          if (edit) postMode(previewMode);
        }}
      />
    </div>
  );
}