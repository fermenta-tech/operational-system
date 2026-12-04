import type { ManualPage, ManualSlideKind } from "./types";
import { MANUAL_COVER_ID, MANUAL_TOC_ID } from "./template";

export function inferSlideKind(page: ManualPage): ManualSlideKind {
  if (page.slideKind) return page.slideKind;
  if (page.id === MANUAL_COVER_ID || page.id === "cover") return "cover";
  if (page.id === MANUAL_TOC_ID) return "toc";
  if (page.id.startsWith("review-")) return "review";
  if (page.sectionLevel === "subchapter") return "subchapter";
  if (page.continuationOf) return "continuation";
  if (page.sectionLevel === "content") return "content";
  if ((page.quiz?.length ?? 0) > 0) return "quiz";
  if (page.summary?.en?.trim() || page.summary?.es?.trim()) return "summary";
  return "chapter";
}

export function isReviewPage(page: ManualPage): boolean {
  return inferSlideKind(page) === "review";
}

export function isStructuralSlideKind(kind: ManualSlideKind): boolean {
  return kind === "cover" || kind === "toc";
}

export function slideKindLabel(kind: ManualSlideKind): string {
  const labels: Record<ManualSlideKind, string> = {
    cover: "Carátula",
    toc: "Índice",
    chapter: "Capítulo",
    subchapter: "Subcapítulo",
    content: "Contenido",
    continuation: "Continuación",
    summary: "Resumen",
    quiz: "Cuestionario",
    review: "Resumen y evaluación",
  };
  return labels[kind];
}
