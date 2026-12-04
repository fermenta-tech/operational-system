import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { brand } from "@/lib/brand";
import type { ManualBlock, ManualContent, ManualPage, ManualQuizQuestion } from "@/lib/manual/types";
import { readLogo, readPublicBrand } from "@/lib/workspace/store";

const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

const MAX_EMBED_BYTES = 4_000_000;

type Assets = {
  companyName: string;
  logoDataUri: string | null;
  robotDataUri: string | null;
  cache: Map<string, string>;
};

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dataUri(bytes: Buffer, mime: string): string {
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

function embedJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function localPathname(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  try {
    const pathname = new URL(trimmed, "http://local").pathname;
    if (!pathname.startsWith("/") || pathname.includes("..")) return null;
    return pathname;
  } catch {
    return null;
  }
}

function isBrandLogoPath(pathname: string): boolean {
  return pathname === "/api/brand/logo" || pathname.startsWith("/api/brand/logo/");
}

function isRobotPath(pathname: string): boolean {
  return pathname === "/robot.png" || pathname === "/manual-asset/robot.png";
}

async function readPublicImage(pathname: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const root = path.resolve(process.cwd(), "public");
  const filePath = path.resolve(root, pathname.replace(/^\//, ""));
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) return null;
  const mime = IMAGE_MIME[path.extname(filePath).toLowerCase()];
  if (!mime) return null;
  try {
    const info = await stat(filePath);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_EMBED_BYTES) return null;
    return { bytes: await readFile(filePath), mime };
  } catch {
    return null;
  }
}

async function loadAssets(): Promise<Assets> {
  let companyName: string = brand.productName;
  let logoDataUri: string | null = null;
  try {
    const pub = await readPublicBrand();
    companyName = pub.companyName?.trim() || companyName;
    if (pub.logoUrl) {
      const logo = await readLogo();
      if (
        logo &&
        logo.mime.startsWith("image/") &&
        logo.bytes.length > 0 &&
        logo.bytes.length <= MAX_EMBED_BYTES
      ) {
        logoDataUri = dataUri(logo.bytes, logo.mime);
      }
    }
  } catch {
    logoDataUri = null;
  }

  let robotDataUri: string | null = null;
  try {
    const robotPath = path.join(process.cwd(), "robot.png");
    const info = await stat(robotPath);
    if (info.isFile() && info.size > 0 && info.size <= MAX_EMBED_BYTES) {
      robotDataUri = dataUri(await readFile(robotPath), "image/png");
    }
  } catch {
    robotDataUri = null;
  }

  return { companyName, logoDataUri, robotDataUri, cache: new Map() };
}

async function resolveUrl(url: string, assets: Assets): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:")) return trimmed;
  const cached = assets.cache.get(trimmed);
  if (cached) return cached;

  let resolved = trimmed;
  const pathname = localPathname(trimmed);
  if (pathname && isBrandLogoPath(pathname) && assets.logoDataUri) {
    resolved = assets.logoDataUri;
  } else if (pathname && isRobotPath(pathname) && assets.robotDataUri) {
    resolved = assets.robotDataUri;
  } else if (pathname) {
    const file = await readPublicImage(pathname);
    if (file) resolved = dataUri(file.bytes, file.mime);
  }

  assets.cache.set(trimmed, resolved);
  return resolved;
}

function sanitizeManualHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "");
}

async function rewriteHtmlAssets(html: string, assets: Assets): Promise<string> {
  const found = new Map<string, string>();
  for (const match of html.matchAll(/\bsrc\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const raw = match[2] ?? match[3] ?? "";
    if (!raw || raw.startsWith("data:") || found.has(raw)) continue;
    found.set(raw, await resolveUrl(raw, assets));
  }
  let out = html;
  const entries = [...found.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [raw, next] of entries) {
    if (next !== raw) out = out.split(raw).join(next);
  }
  return out;
}

function injectCoverLogo(html: string, logoDataUri: string | null): string {
  if (!logoDataUri || !html.includes("cover-brand")) return html;
  return html.replace(/<div class="cover-brand">([\s\S]*?)<\/div>/g, (full, inner: string) => {
    if (/<img\b/i.test(inner)) return full;
    return `<div class="cover-brand"><img class="install-cover-logo" alt="" src="${logoDataUri}">${inner}</div>`;
  });
}

function kindLabel(page: ManualPage): string {
  const kind = String(page.slideKind || "");
  if (page.id === "t01" || page.id === "cover" || kind === "cover") return "Carátula";
  if (page.id === "toc" || kind === "toc") return "Índice";
  if (kind === "summary") return "Resumen";
  if (kind === "quiz") return "Cuestionario";
  if (kind === "review") return "Resumen y evaluación";
  if (kind === "chapter" || page.sectionLevel === "chapter") return "Módulo";
  if (kind === "subchapter" || page.sectionLevel === "subchapter") return "Submódulo";
  if (kind === "content" || page.sectionLevel === "content") return "Contenido";
  return "Lámina";
}

function layoutClass(page: ManualPage): string {
  const kind = String(page.slideKind || "");
  if (page.id === "t01" || page.id === "cover" || kind === "cover") return "layout-cover";
  if (kind === "summary" || kind === "quiz" || kind === "review" || (page.quiz?.length ?? 0) > 0) {
    return "layout-recap";
  }
  return "layout-content";
}

function slideDomId(page: ManualPage, index: number): string {
  const raw = page.id?.trim();
  if (raw) return raw;
  return `lamina-${index + 1}`;
}

function bilingual(primary?: string, alternate?: string): { main: string; alt: string | null } {
  const first = (primary ?? "").trim();
  const second = (alternate ?? "").trim();
  const main = first || second;
  if (!main) return { main: "", alt: null };
  if (second && second !== main) return { main, alt: second };
  return { main, alt: null };
}

function textWithAlt(primary?: string, alternate?: string): string {
  const { main, alt } = bilingual(primary, alternate);
  if (!main) return "";
  if (!alt) return esc(main);
  return `${esc(main)}<span class="alt">${esc(alt)}</span>`;
}

function svgPreset(kind: string, caption: string): string {
  const label = esc(caption || kind);
  const presets: Record<string, string> = {
    pump: `<svg class="diagram-svg" viewBox="0 0 260 140" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet"><rect width="260" height="140" fill="#cfd8e6"/><rect x="30" y="78" width="200" height="14" fill="#8b96a8"/><rect x="58" y="50" width="70" height="46" rx="4" fill="#2c3d5c"/><circle cx="160" cy="72" r="28" fill="#3d5278"/><circle cx="160" cy="72" r="12" fill="#d9e4f2"/><rect x="186" y="64" width="40" height="16" fill="#c45c26"/><text x="20" y="24" fill="#1b2a4a" font-size="12" font-family="Segoe UI, sans-serif">${label}</text></svg>`,
    tower: `<svg class="diagram-svg" viewBox="0 0 260 140" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet"><rect width="260" height="140" fill="#c5d4c8"/><path d="M70 120 L90 30 H170 L190 120 Z" fill="#4d6a5a"/><rect x="100" y="18" width="60" height="12" fill="#2c3d5c"/><rect x="40" y="118" width="180" height="10" fill="#6b7c70"/><text x="20" y="24" fill="#1b2a4a" font-size="12" font-family="Segoe UI, sans-serif">${label}</text></svg>`,
    exchanger: `<svg class="diagram-svg" viewBox="0 0 260 140" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet"><rect width="260" height="140" fill="#d9d3c5"/><rect x="40" y="50" width="180" height="44" rx="22" fill="#5a6e86"/><rect x="55" y="58" width="150" height="28" rx="14" fill="#cfd8e6"/><rect x="20" y="64" width="22" height="16" fill="#c45c26"/><rect x="218" y="64" width="22" height="16" fill="#c45c26"/><text x="20" y="24" fill="#1b2a4a" font-size="12" font-family="Segoe UI, sans-serif">${label}</text></svg>`,
    hmi: `<svg class="diagram-svg" viewBox="0 0 260 140" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet"><rect width="260" height="140" fill="#1b2436"/><rect x="24" y="36" width="212" height="84" rx="6" fill="#243656"/><rect x="36" y="48" width="70" height="18" rx="3" fill="#1f7a4d"/><rect x="36" y="72" width="70" height="18" rx="3" fill="#1f7a4d"/><rect x="36" y="96" width="70" height="18" rx="3" fill="#9b2c2c"/><text x="116" y="61" fill="#d7e4f7" font-size="11" font-family="Segoe UI, sans-serif">LEVEL OK</text><text x="116" y="85" fill="#d7e4f7" font-size="11" font-family="Segoe UI, sans-serif">VALVES OPEN</text><text x="116" y="109" fill="#d7e4f7" font-size="11" font-family="Segoe UI, sans-serif">TRIP ACTIVE</text><text x="20" y="24" fill="#d7e4f7" font-size="12" font-family="Segoe UI, sans-serif">${label}</text></svg>`,
  };
  return presets[kind] || presets.pump;
}

function goHref(go: string): string {
  const value = go.trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("#")) return value;
  return `#${value}`;
}

async function renderBlock(block: ManualBlock, assets: Assets): Promise<string> {
  switch (block.type) {
    case "manual-html": {
      const clean = sanitizeManualHtml(block.html || "");
      const withAssets = await rewriteHtmlAssets(clean, assets);
      const withLogo = injectCoverLogo(withAssets, assets.logoDataUri);
      return `<section class="manual-document">${withLogo}</section>`;
    }
    case "text":
      return `<p>${esc(block.text)}</p>`;
    case "heading": {
      const tag = block.level === 2 ? "h2" : block.level === 4 ? "h4" : "h3";
      return `<${tag} class="block-heading">${esc(block.text)}</${tag}>`;
    }
    case "callout":
      return `<div class="callout">${esc(block.text)}</div>`;
    case "warn":
      return `<div class="warn">${esc(block.text)}</div>`;
    case "ok":
      return `<div class="ok">${esc(block.text)}</div>`;
    case "columns": {
      const cols = (block.columns || [])
        .map(
          (column) => `<div class="column-card">${
            column.title ? `<strong>${esc(column.title)}</strong>` : ""
          }<p>${esc(column.body || "")}</p></div>`,
        )
        .join("");
      return `<div class="column-grid">${cols}</div>`;
    }
    case "list": {
      const items = (block.items || []).map((item) => `<li>${esc(item)}</li>`).join("");
      const listTitle =
        block.showTitle === false || !block.title?.trim()
          ? ""
          : `<strong>${esc(block.title)}</strong>`;
      return `<div class="card">${listTitle}<ul>${items}</ul></div>`;
    }
    case "steps": {
      const items = (block.items || []).map((item) => `<li>${esc(item)}</li>`).join("");
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ""}<ol class="steps">${items}</ol>`;
    }
    case "table": {
      const head = (block.headers || []).map((header) => `<th>${esc(header)}</th>`).join("");
      const rows = (block.rows || [])
        .map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`)
        .join("");
      return `<div class="card"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    case "inline-image": {
      const align = block.align || "center";
      const maxH = Math.min(720, Math.max(120, Number(block.mediaMaxHeight) || 320));
      const src = block.src ? await resolveUrl(block.src, assets) : "";
      if (!src) return "";
      const cap = block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : "";
      return `<figure class="inline-paste-figure align-${esc(align)}" style="--media-max-h:${maxH}px"><img src="${esc(src)}" alt="${esc(block.caption || "Imagen")}" style="--media-max-h:${maxH}px" />${cap}</figure>`;
    }
    case "chart": {
      const labels = block.labels || [];
      const values = block.values || [];
      const max = Math.max(1, ...values.map((value) => Number(value) || 0));
      const bars = labels
        .map((label, index) => {
          const value = Number(values[index]) || 0;
          const height = Math.round((value / max) * 100);
          return `<div class="chart-bar"><span>${esc(label)}</span><i style="height:${height}%"></i><em>${esc(value)}</em></div>`;
        })
        .join("");
      return `<div class="card chart-block"><strong>${esc(block.title || "Gráfico")}</strong><div class="chart-bars">${bars}</div></div>`;
    }
    case "photos": {
      const figures = await Promise.all(
        (block.items || []).map(async (item) => {
          const photo = item;
          const caption = photo.caption || "Imagen";
          const src = photo.src || photo.url || "";
          const maxH = Math.min(720, Math.max(120, Number(photo.mediaMaxHeight) || 320));
          const sizeStyle = `--media-max-h:${maxH}px`;
          if (src) {
            const resolved = await resolveUrl(src, assets);
            return `<figure class="photo" style="${sizeStyle}"><img src="${esc(resolved)}" alt="${esc(caption)}" style="${sizeStyle}" /><figcaption>${esc(caption)}</figcaption></figure>`;
          }
          return `<figure class="photo photo-diagram" style="${sizeStyle}"><div class="diagram-frame">${svgPreset(photo.kind || "pump", caption)}</div><figcaption>${esc(caption)}</figcaption></figure>`;
        }),
      );
      return `<div class="media-grid">${figures.join("")}</div>`;
    }
    case "videos": {
      const figures = (block.items || [])
        .map((item) => {
          const steps = (item.steps || []).map((step) => `<li>${esc(step)}</li>`).join("");
          const url = item.url?.trim() || "";
          const link = /^https?:\/\//i.test(url)
            ? `<a href="${esc(url)}">Ver video</a>`
            : "";
          return `<figure class="video"><figcaption>${esc(item.title || "Video")}</figcaption>${link}${
            steps ? `<ol>${steps}</ol>` : ""
          }</figure>`;
        })
        .join("");
      return `<div class="media-grid">${figures}</div>`;
    }
    case "nav-cards": {
      const cards = (block.items || [])
        .map(
          (card) => `<article class="toc-card"><span>${esc(card.tag)}</span><strong>${esc(card.title)}</strong><p>${esc(card.text)}</p><a href="${esc(goHref(card.go))}">Ver lámina</a></article>`,
        )
        .join("");
      return `<div class="toc-grid">${cards}</div>`;
    }
    case "flow": {
      const nodes = block.nodes || [];
      const row = nodes
        .map((node, index) => {
          const arrow = index ? `<span class="arrow" aria-hidden="true">→</span>` : "";
          return `${arrow}<div class="flow-node"><strong>${esc(node.label)}</strong><small>${esc(node.sub || "")}</small></div>`;
        })
        .join("");
      const details = nodes
        .map(
          (node) => `<li><strong>${esc(node.label)}</strong>${
            node.sub ? ` <small>${esc(node.sub)}</small>` : ""
          }<p>${esc(node.detail)}</p></li>`,
        )
        .join("");
      return `<div class="flow-board"><p class="flow-label">Flujo</p><div class="flow-row">${row}</div><ol class="flow-details">${details}</ol></div>`;
    }
    case "checklist": {
      const items = (block.items || [])
        .map((item) => `<li><span class="box" aria-hidden="true"></span><span>${esc(item)}</span></li>`)
        .join("");
      return `<div class="card"><strong>${esc(block.title || "Lista de verificación")}</strong><ul class="checks">${items}</ul></div>`;
    }
    case "reveal": {
      const items = (block.items || [])
        .map(
          (item) => `<div class="reveal-card"><strong>${esc(item.label)}</strong><p>${esc(item.detail)}</p></div>`,
        )
        .join("");
      return `<div class="card">${block.title ? `<strong>${esc(block.title)}</strong>` : ""}${items}</div>`;
    }
    case "simulator": {
      const items = (block.items || []).map((item) => `<li>${esc(item)}</li>`).join("");
      return `<div class="card"><strong>${esc(block.title || "Simulador")}</strong><p class="hint">Solo lectura.</p><ul>${items}</ul><p class="ok">${esc(block.success)}</p><p class="warn">${esc(block.fail)}</p></div>`;
    }
    default:
      return "";
  }
}

function shouldRenderSummaryBlock(page: ManualPage): boolean {
  if (page.slideKind === "quiz") return false;
  if ((page.quiz?.length ?? 0) > 0 && page.slideKind !== "summary") return false;
  return page.slideKind === "summary" || page.slideKind === "review";
}

function summaryParts(page: ManualPage): { label: string; text: string }[] {
  const es = page.summary?.es?.trim() || "";
  const en = page.summary?.en?.trim() || "";
  const parts: { label: string; text: string }[] = [];
  if (es) parts.push({ label: "Español", text: es });
  if (en && en !== es) parts.push({ label: "English", text: en });
  if (!parts.length && page.audio?.trim()) parts.push({ label: "", text: page.audio.trim() });
  return parts;
}

function summarySpeakTexts(page: ManualPage): { en: string; es: string } {
  const es = page.summary?.es?.trim() || "";
  const en = page.summary?.en?.trim() || "";
  const legacy = page.audio?.trim() || "";
  return {
    en: en || (!es ? legacy : ""),
    es: es || legacy,
  };
}

function renderSummary(page: ManualPage, slideId: string, assets: Assets): string {
  const parts = summaryParts(page);
  const speak = summarySpeakTexts(page);
  if (!parts.length && !speak.en && !speak.es) return "";
  const avatar = assets.robotDataUri
    ? `<img class="robot-coach" src="${assets.robotDataUri}" alt="Avatar del resumen" />`
    : "";
  const copy = parts
    .map((part) => `<p>${part.label ? `<span class="lang">${esc(part.label)}</span>` : ""}${esc(part.text)}</p>`)
    .join("");
  const bilingual = !!(speak.en && speak.es && speak.en !== speak.es);
  const defaultLang = bilingual ? (speak.es && !speak.en ? "es" : "en") : speak.es && !speak.en ? "es" : "en";
  const langButtons = bilingual
    ? `<div class="summary-language" role="group" aria-label="Idioma del resumen">
        <button type="button" class="${defaultLang === "en" ? "on" : ""}" data-summary-lang="en">English</button>
        <button type="button" class="${defaultLang === "es" ? "on" : ""}" data-summary-lang="es">Español</button>
      </div>`
    : "";
  const scriptBlocks =
    speak.en && (bilingual || defaultLang === "en")
      ? `<p class="coach-script" data-coach-script="en"${defaultLang !== "en" && bilingual ? " hidden" : ""}>${esc(speak.en)}</p>`
      : "";
  const scriptBlocksEs =
    speak.es && (bilingual || defaultLang === "es")
      ? `<p class="coach-script" data-coach-script="es"${defaultLang !== "es" && bilingual ? " hidden" : ""}>${esc(speak.es)}</p>`
      : "";
  const playLabel = defaultLang === "es" ? "Narrar resumen" : "Play summary";
  const stopLabel = defaultLang === "es" ? "Detener" : "Stop";
  const audioBar =
    speak.en || speak.es
      ? `<div class="coach-audio-bar">
          <button type="button" class="btn-coach primary" data-speak data-lang="${defaultLang}">${playLabel}</button>
          <button type="button" class="btn-coach ghost" data-stop-speak>${stopLabel}</button>
          <small class="coach-hint" data-coach-hint></small>
        </div>`
      : "";
  const readable = speak.en || speak.es ? `${langButtons}${scriptBlocks}${scriptBlocksEs}` : copy;
  return `<section class="coach coach-interactive" data-coach-slide="${esc(slideId)}" data-default-lang="${defaultLang}" aria-label="Resumen">${
    avatar ? `<div class="coach-avatar">${avatar}</div>` : ""
  }<div class="coach-body"><span class="tag">Resumen</span><h3>Resumen del capítulo</h3>${readable}${audioBar}</div></section>`;
}

const QUIZ_PASS_PERCENT = 70;

function isPlaceholderQuizText(text: string): boolean {
  return /^(new question\?|¿nueva pregunta\?)$/i.test(text.trim());
}

function isDraftQuizQuestion(item: ManualQuizQuestion): boolean {
  const en = String(item.q || "").trim();
  const es = String(item.qEs || "").trim();
  if (!en && !es) return true;
  if (isPlaceholderQuizText(en) && (!es || isPlaceholderQuizText(es))) return true;
  if (isPlaceholderQuizText(es) && !en) return true;
  return false;
}

function quizQuestionText(item: ManualQuizQuestion, lang: "en" | "es"): string {
  const en = String(item.q || "").trim();
  const es = String(item.qEs || "").trim();
  if (lang === "es") return es || en;
  return en || es;
}

function quizOptionText(item: ManualQuizQuestion, index: number, lang: "en" | "es"): string {
  const en = String((item.options || [])[index] ?? "").trim();
  const es = String((item.optionsEs || [])[index] ?? "").trim();
  if (lang === "es") return es || en;
  return en || es;
}

function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

function renderQuiz(page: ManualPage): string {
  const all = page.quiz || [];
  const visible = all.filter((item) => !isDraftQuizQuestion(item));
  if (!visible.length) return "";
  let displayNum = 0;
  const items = all
    .map((item, index) => {
      if (isDraftQuizQuestion(item)) return "";
      displayNum += 1;
      const askEn = quizQuestionText(item, "en") || "Untitled question";
      const askEs = quizQuestionText(item, "es") || "Pregunta sin texto";
      const options = item.options || [];
      const optButtons = options
        .map((_, optionIndex) => {
          const labelEn = quizOptionText(item, optionIndex, "en") || `Option ${optionLetter(optionIndex)}`;
          const labelEs = quizOptionText(item, optionIndex, "es") || `Opción ${optionLetter(optionIndex)}`;
          return `<button class="opt" type="button" data-choice="${optionIndex}" data-label-en="${esc(labelEn)}" data-label-es="${esc(labelEs)}"><span class="opt-letter">${optionLetter(optionIndex)}.</span> <span class="opt-label">${esc(labelEn)}</span></button>`;
        })
        .join("");
      return `<div class="q" data-qid="${esc(page.id)}-${index}" data-ask-en="${esc(askEn)}" data-ask-es="${esc(askEs)}">
        <p class="q-ask"><strong>${displayNum}.</strong> <span class="q-text">${esc(askEn)}</span></p>
        ${optButtons}
        <div class="feedback" data-fb></div>
      </div>`;
    })
    .join("");
  const count = visible.length;
  return `<section class="quiz card" data-quiz-live data-quiz-page-id="${esc(page.id)}" aria-label="Cuestionario">
    <div class="quiz-lang" role="group" aria-label="Idioma del cuestionario">
      <button type="button" class="on" data-quiz-lang="en">English</button>
      <button type="button" data-quiz-lang="es">Español</button>
    </div>
    <h3>Evaluación · ${count} ${count === 1 ? "pregunta" : "preguntas"} · ${QUIZ_PASS_PERCENT}%</h3>
    <p class="quiz-intro" data-quiz-intro-en="Select one answer per question, then check your answers." data-quiz-intro-es="Selecciona una respuesta por pregunta y pulsa Revisar respuestas.">Select one answer per question, then check your answers.</p>
    ${items}
    <div class="actions">
      <button type="button" class="btn-quiz primary" data-submit="${esc(page.id)}" data-label-en="Check answers" data-label-es="Revisar respuestas">Check answers</button>
      <button type="button" class="btn-quiz ghost" data-retry="${esc(page.id)}" data-label-en="Try again" data-label-es="Reintentar">Try again</button>
    </div>
    <div class="score" data-score></div>
  </section>`;
}

async function renderSlide(page: ManualPage, index: number, total: number, assets: Assets): Promise<string> {
  const id = slideDomId(page, index);
  const blocks = await Promise.all((page.blocks || []).map((block) => renderBlock(block, assets)));
  const chapter = page.chapter?.trim();
  const meta = [`Lámina ${index + 1} de ${total}`, kindLabel(page), chapter].filter(Boolean).join(" · ");
  return `<article class="slide-board ${layoutClass(page)}" id="${esc(id)}" data-slide-index="${index}" aria-hidden="true">
    <div class="slide-body">
      <p class="hello slide-meta">${esc(meta)}</p>
      ${page.kicker ? `<p class="kicker">${esc(page.kicker)}</p>` : ""}
      ${page.showTitle !== false && page.title?.trim() ? `<h2>${esc(page.title)}</h2>` : ""}
      ${page.showLead !== false && page.lead?.trim() ? `<p class="lead">${esc(page.lead)}</p>` : ""}
      ${blocks.join("\n")}
      ${shouldRenderSummaryBlock(page) ? renderSummary(page, id, assets) : ""}
      ${renderQuiz(page)}
    </div>
  </article>`;
}

const EXPORT_DECK_SCRIPT = `
(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll(".slide-board"));
  if (!slides.length) return;
  var idx = 0;
  var countEl = document.querySelector("[data-deck-count]");
  var dotsEl = document.querySelector("[data-deck-dots]");
  var indexPanel = document.getElementById("deck-index");
  function renderDots() {
    if (!dotsEl) return;
    dotsEl.innerHTML = slides
      .map(function (_, i) {
        return '<button type="button" class="deck-dot' + (i === idx ? " on" : "") + '" data-deck-goto="' + i + '" aria-label="Lámina ' + (i + 1) + '"></button>';
      })
      .join("");
  }
  function show(next) {
    idx = Math.max(0, Math.min(slides.length - 1, next));
    for (var i = 0; i < slides.length; i++) {
      var on = i === idx;
      slides[i].classList.toggle("is-active", on);
      slides[i].setAttribute("aria-hidden", on ? "false" : "true");
    }
    if (countEl) countEl.textContent = (idx + 1) + " / " + slides.length;
    renderDots();
    try {
      if (slides[idx] && slides[idx].id) history.replaceState(null, "", "#" + slides[idx].id);
    } catch (e) {}
  }
  function openIndex() {
    if (!indexPanel) return;
    indexPanel.classList.add("open");
    indexPanel.setAttribute("aria-hidden", "false");
  }
  function closeIndex() {
    if (!indexPanel) return;
    indexPanel.classList.remove("open");
    indexPanel.setAttribute("aria-hidden", "true");
  }
  document.addEventListener("click", function (e) {
    var prev = e.target.closest("[data-deck-prev]");
    if (prev) { e.preventDefault(); show(idx - 1); return; }
    var next = e.target.closest("[data-deck-next]");
    if (next) { e.preventDefault(); show(idx + 1); return; }
    var dot = e.target.closest("[data-deck-goto]");
    if (dot) { e.preventDefault(); show(Number(dot.getAttribute("data-deck-goto")) || 0); return; }
    if (e.target.closest("[data-deck-index-open]")) { e.preventDefault(); openIndex(); return; }
    if (e.target.closest("[data-deck-index-close]") || e.target.closest("#deck-index-backdrop")) {
      e.preventDefault();
      closeIndex();
      return;
    }
    var jump = e.target.closest("#deck-index a[href^='#']");
    if (jump) {
      e.preventDefault();
      var id = jump.getAttribute("href").slice(1);
      var found = slides.findIndex(function (s) { return s.id === id; });
      if (found >= 0) show(found);
      closeIndex();
    }
  });
  document.addEventListener("keydown", function (e) {
    if (indexPanel && indexPanel.classList.contains("open")) {
      if (e.key === "Escape") { e.preventDefault(); closeIndex(); }
      return;
    }
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || e.target.isContentEditable) return;
    if (e.target.closest && e.target.closest(".quiz, .coach-interactive")) return;
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
      e.preventDefault();
      show(idx + 1);
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      show(idx - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      show(0);
    } else if (e.key === "End") {
      e.preventDefault();
      show(slides.length - 1);
    }
  });
  var hash = (location.hash || "").replace(/^#/, "");
  if (hash) {
    var fromHash = slides.findIndex(function (s) { return s.id === hash; });
    if (fromHash >= 0) idx = fromHash;
  }
  show(idx);
})();
`;

const EXPORT_QUIZ_SCRIPT = `
(function () {
  var PASS = ${QUIZ_PASS_PERCENT};
  var jsonEl = document.getElementById("manual-json");
  var content = null;
  try { content = jsonEl ? JSON.parse(jsonEl.textContent || "") : null; } catch (e) { content = null; }
  var pagesById = {};
  if (content && content.pages) {
    for (var i = 0; i < content.pages.length; i++) {
      var p = content.pages[i];
      if (p && p.id) pagesById[p.id] = p;
    }
  }
  var quizLang = "en";
  try {
    quizLang = sessionStorage.getItem("export-quiz-lang") === "es" ? "es" : "en";
  } catch (e) {}
  function letter(i) { return String.fromCharCode(65 + i); }
  function whyText(item, lang) {
    if (!item) return "";
  var en = String(item.why || "").trim();
    var es = String(item.whyEs || "").trim();
    if (lang === "es") return es || en;
    return en || es;
  }
  function applyQuizLang(lang) {
    quizLang = lang === "es" ? "es" : "en";
    try { sessionStorage.setItem("export-quiz-lang", quizLang); } catch (e) {}
    document.querySelectorAll(".quiz-lang button").forEach(function (btn) {
      btn.classList.toggle("on", btn.getAttribute("data-quiz-lang") === quizLang);
    });
    document.querySelectorAll(".q").forEach(function (box) {
      var ask = quizLang === "es" ? box.getAttribute("data-ask-es") : box.getAttribute("data-ask-en");
      var textEl = box.querySelector(".q-text");
      if (textEl && ask) textEl.textContent = ask;
      box.querySelectorAll(".opt").forEach(function (btn) {
        var label = quizLang === "es" ? btn.getAttribute("data-label-es") : btn.getAttribute("data-label-en");
        var span = btn.querySelector(".opt-label");
        if (span && label) span.textContent = label;
      });
    });
    document.querySelectorAll(".quiz-intro").forEach(function (el) {
      var msg = quizLang === "es" ? el.getAttribute("data-quiz-intro-es") : el.getAttribute("data-quiz-intro-en");
      if (msg) el.textContent = msg;
    });
    document.querySelectorAll("[data-submit][data-label-en]").forEach(function (btn) {
      btn.textContent = quizLang === "es" ? btn.getAttribute("data-label-es") : btn.getAttribute("data-label-en");
    });
    document.querySelectorAll("[data-retry][data-label-en]").forEach(function (btn) {
      btn.textContent = quizLang === "es" ? btn.getAttribute("data-label-es") : btn.getAttribute("data-label-en");
    });
  }
  function resetQuiz(pageId) {
    var section = document.querySelector('[data-quiz-page-id="' + pageId + '"]');
    if (!section) return;
    section.querySelectorAll(".q").forEach(function (box) {
      box.classList.remove("locked");
      box.querySelectorAll(".opt").forEach(function (btn) {
        btn.classList.remove("picked", "right", "wrong");
      });
      var fb = box.querySelector("[data-fb]");
      if (fb) { fb.className = "feedback"; fb.textContent = ""; }
    });
    var score = section.querySelector("[data-score]");
    if (score) score.textContent = "";
  }
  function grade(pageId) {
    var page = pagesById[pageId];
    if (!page || !page.quiz) return;
    var section = document.querySelector('[data-quiz-page-id="' + pageId + '"]');
    if (!section) return;
    var right = 0;
    var total = 0;
    page.quiz.forEach(function (item, i) {
      var box = section.querySelector('[data-qid="' + pageId + "-" + i + '"]');
      if (!box) return;
      total += 1;
      var picked = box.querySelector(".opt.picked");
      var choice = picked ? Number(picked.getAttribute("data-choice")) : -1;
      var fb = box.querySelector("[data-fb]");
      box.classList.add("locked");
      box.querySelectorAll(".opt").forEach(function (btn, j) {
        if (j === item.a) btn.classList.add("right");
        if (choice === j && j !== item.a) btn.classList.add("wrong");
      });
      var why = whyText(item, quizLang);
      if (choice === item.a) {
        right += 1;
        if (fb) {
          fb.className = "feedback show good";
          fb.textContent = quizLang === "es"
            ? "Correcto." + (why ? " " + why : "")
            : "Correct." + (why ? " " + why : "");
        }
      } else if (fb) {
        fb.className = "feedback show bad";
        fb.textContent = quizLang === "es"
          ? "Incorrecto. La opción correcta es " + letter(item.a) + "." + (why ? " " + why : "")
          : "Incorrect. The correct option is " + letter(item.a) + "." + (why ? " " + why : "");
      }
    });
    var pct = total ? Math.round(right / total * 100) : 0;
    var pass = pct >= PASS;
    var score = section.querySelector("[data-score]");
    if (score) {
      score.textContent = quizLang === "es"
        ? (pass ? "Resultado " + pct + "%. Capítulo completado." : "Resultado " + pct + "%. Revisa el resumen e inténtalo de nuevo.")
        : (pass ? "Score " + pct + "%. Chapter complete." : "Score " + pct + "%. Review the summary and try again.");
    }
  }
  document.addEventListener("click", function (e) {
    var langBtn = e.target.closest("[data-quiz-lang]");
    if (langBtn) {
      e.preventDefault();
      applyQuizLang(langBtn.getAttribute("data-quiz-lang"));
      return;
    }
    var opt = e.target.closest(".quiz .opt");
    if (opt && !opt.closest(".q").classList.contains("locked")) {
      e.preventDefault();
      opt.parentElement.querySelectorAll(".opt").forEach(function (x) { x.classList.remove("picked"); });
      opt.classList.add("picked");
      return;
    }
    var sub = e.target.closest("[data-submit]");
    if (sub) {
      e.preventDefault();
      grade(sub.getAttribute("data-submit"));
      return;
    }
    var retry = e.target.closest("[data-retry]");
    if (retry) {
      e.preventDefault();
      resetQuiz(retry.getAttribute("data-retry"));
    }
  });
  applyQuizLang(quizLang);
})();
`;

const EXPORT_SUMMARY_SCRIPT = `
(function () {
  var jsonEl = document.getElementById("manual-json");
  if (!jsonEl || !window.speechSynthesis) return;
  var content;
  try { content = JSON.parse(jsonEl.textContent || ""); } catch (e) { return; }
  var pages = content && content.pages ? content.pages : [];
  var byId = {};
  for (var i = 0; i < pages.length; i++) {
    if (pages[i] && pages[i].id) byId[pages[i].id] = pages[i];
  }
  function voices() { return window.speechSynthesis.getVoices(); }
  window.speechSynthesis.onvoiceschanged = function () {};
  function summaryText(page, lang) {
    if (!page) return "";
    var es = (page.summary && page.summary.es ? page.summary.es : "").trim();
    var en = (page.summary && page.summary.en ? page.summary.en : "").trim();
    var legacy = (page.audio || "").trim();
    if (lang === "es") return es || legacy;
    return en || legacy || (!es ? legacy : "");
  }
  function pickVoice(lang) {
    var list = voices();
    if (!list.length) return null;
    var pat = lang === "es" ? /^es/i : /^en/i;
    for (var i = 0; i < list.length; i++) {
      if (pat.test(list[i].lang) && /google|microsoft|premium|enhanced/i.test(list[i].name)) return list[i];
    }
    for (var j = 0; j < list.length; j++) {
      if (pat.test(list[j].lang)) return list[j];
    }
    return list[0];
  }
  var activeCoach = null;
  function setTalking(coach, on) {
    if (!coach) return;
    coach.classList.toggle("talking", !!on);
    var play = coach.querySelector("[data-speak]");
    if (play) {
      var lang = play.getAttribute("data-lang") || "en";
      play.textContent = on
        ? (lang === "es" ? "Narrando…" : "Playing…")
        : (lang === "es" ? "Narrar resumen" : "Play summary");
    }
  }
  function stopAll() {
    window.speechSynthesis.cancel();
    document.querySelectorAll(".coach-interactive.talking").forEach(function (el) {
      setTalking(el, false);
    });
    activeCoach = null;
  }
  function speakCoach(coach) {
    var slideId = coach.getAttribute("data-coach-slide");
    var article = slideId ? document.getElementById(slideId) : coach.closest("article.slide-board");
    var pageId = slideId || (article ? article.id : "");
    var page = pageId ? byId[pageId] : null;
    var playBtn = coach.querySelector("[data-speak]");
    var lang = (playBtn && playBtn.getAttribute("data-lang")) || coach.getAttribute("data-default-lang") || "en";
    var text = summaryText(page, lang === "es" ? "es" : "en");
    var hint = coach.querySelector("[data-coach-hint]");
    if (!text) {
      if (hint) hint.textContent = lang === "es" ? "No hay texto de resumen." : "No summary text.";
      return;
    }
  if (!voices().length) {
      if (hint) {
        hint.textContent = lang === "es"
          ? "Sin voces del sistema. Usa Chrome/Edge o instala voces del idioma."
          : "No system voices. Use Chrome/Edge or install language voices.";
      }
      return;
    }
    if (hint) hint.textContent = "";
    stopAll();
    activeCoach = coach;
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "es" ? "es-MX" : "en-US";
    utter.rate = 0.95;
    utter.pitch = 0.9;
    var voice = pickVoice(lang === "es" ? "es" : "en");
    if (voice) utter.voice = voice;
    utter.onstart = function () { setTalking(coach, true); };
    utter.onend = function () { setTalking(coach, false); activeCoach = null; };
    utter.onerror = function () { setTalking(coach, false); activeCoach = null; };
    window.speechSynthesis.speak(utter);
  }
  function setCoachLang(coach, lang) {
    coach.setAttribute("data-default-lang", lang);
    coach.querySelectorAll("[data-summary-lang]").forEach(function (btn) {
      btn.classList.toggle("on", btn.getAttribute("data-summary-lang") === lang);
    });
    coach.querySelectorAll("[data-coach-script]").forEach(function (p) {
      p.hidden = p.getAttribute("data-coach-script") !== lang;
    });
    var play = coach.querySelector("[data-speak]");
    if (play) {
      play.setAttribute("data-lang", lang);
      play.textContent = lang === "es" ? "Narrar resumen" : "Play summary";
    }
    var stop = coach.querySelector("[data-stop-speak]");
    if (stop) stop.textContent = lang === "es" ? "Detener" : "Stop";
  }
  document.querySelectorAll(".coach-interactive").forEach(function (coach) {
    coach.querySelectorAll("[data-summary-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setCoachLang(coach, btn.getAttribute("data-summary-lang") || "en");
        stopAll();
      });
    });
    var playBtn = coach.querySelector("[data-speak]");
    if (playBtn) {
      playBtn.addEventListener("click", function () { speakCoach(coach); });
    }
    var stopBtn = coach.querySelector("[data-stop-speak]");
    if (stopBtn) stopBtn.addEventListener("click", stopAll);
  });
  voices();
})();
`;

const EXPORT_CSS = `
:root {
  --accent: #c45c26;
  --ink: #1c2333;
  --muted: #5b6578;
  --line: #d7dde8;
  --card: #fff;
  --bg: #f4f7fb;
  --navy: #1b2a4a;
  --ok: #1f7a4d;
  --ok-bg: #e7f6ee;
  --warn: #8a5a00;
  --warn-bg: #fff4d6;
  --bad: #9b2c2c;
  --media-max-h: 320px;
}
* { box-sizing: border-box; }
html { color-scheme: light; }
body {
  margin: 0;
  min-height: 100vh;
  font-family: "Segoe UI", system-ui, sans-serif;
  color: var(--ink);
  background:
    radial-gradient(900px 420px at 90% -10%, rgba(224, 122, 61, 0.14), transparent 50%),
    radial-gradient(700px 360px at 0% 100%, rgba(42, 157, 143, 0.1), transparent 45%),
    var(--bg);
  line-height: 1.5;
}
a { color: #2b6cb0; }
.deck {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 12px 12px 16px;
  gap: 10px;
}
.deck-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  max-width: 1280px;
  width: 100%;
  margin: 0 auto;
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 42px;
  flex: 1 1 auto;
  min-width: 0;
}
.brand img {
  height: 42px;
  width: auto;
  max-width: 180px;
  object-fit: contain;
}
.brand strong { font-size: 0.95rem; letter-spacing: 0.02em; }
.deck-title-wrap { flex: 2 1 240px; min-width: 0; }
.deck-title-wrap h1 {
  margin: 0;
  color: var(--navy);
  font-size: clamp(1rem, 2.2vw, 1.35rem);
  line-height: 1.15;
  letter-spacing: -0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.deck-title-wrap .sub {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.deck-actions { display: flex; gap: 8px; flex: none; }
.btn-deck {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  color: var(--ink);
  font-size: 0.82rem;
  font-weight: 700;
  padding: 8px 14px;
  cursor: pointer;
  font-family: inherit;
}
.btn-deck:hover { border-color: #c9d2e0; background: #f8fafc; }
.deck-stage {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
}
.deck-viewport {
  position: relative;
  width: min(calc(100vw - 24px), calc((100vh - 152px) * 16 / 9), 1280px);
  aspect-ratio: 16 / 9;
}
.deck-slides {
  position: absolute;
  inset: 0;
}
.slide-board {
  position: absolute;
  inset: 0;
  display: none;
  flex-direction: column;
  overflow: hidden;
  padding: clamp(18px, 2.8vw, 40px) clamp(22px, 3.5vw, 52px);
  border-radius: 22px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 18px 50px rgba(15, 23, 42, 0.14);
  background: #fff;
  color: var(--ink);
}
.slide-board.is-active { display: flex; }
.slide-board.layout-cover,
.slide-board.layout-recap {
  background:
    radial-gradient(ellipse at 85% 12%, rgba(224, 122, 61, 0.22), transparent 42%),
    linear-gradient(165deg, #1c2d4a 0%, #101827 100%);
  color: #e8eef7;
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: 0 22px 55px rgba(0, 0, 0, 0.35);
}
.slide-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  gap: 0;
}
.hello.slide-meta, .slide-meta, .kicker {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.layout-cover .hello,
.layout-cover .slide-meta,
.layout-recap .hello,
.layout-recap .slide-meta { color: rgba(232, 238, 247, 0.72); }
.kicker {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 99px;
  background: #ece6da;
}
.layout-cover .kicker,
.layout-recap .kicker {
  background: rgba(255, 255, 255, 0.1);
  color: #f0b27a;
}
.slide-board h2 {
  margin: 0 0 clamp(8px, 1.5vh, 16px);
  color: var(--navy);
  font-size: clamp(1.35rem, 3.8vw, 2.55rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
}
.layout-cover h2,
.layout-recap h2 {
  color: #fff;
  font-size: clamp(1.6rem, 4.8vw, 3rem);
  max-width: 16ch;
}
.lead { margin: 0 0 14px; color: #3a4456; font-size: clamp(0.92rem, 1.6vw, 1.05rem); }
.layout-cover .lead,
.layout-recap .lead { color: rgba(232, 238, 247, 0.85); }
.slide-board p,
.slide-board li { font-size: clamp(0.88rem, 1.5vw, 1rem); }
.slide-board.layout-recap .quiz.card,
.slide-board.layout-recap .quiz.card p,
.slide-board.layout-recap .quiz.card h3,
.slide-board.layout-recap .quiz.card button.opt {
  color: var(--ink);
}
.slide-board.layout-recap .coach,
.slide-board.layout-recap .coach .coach-body,
.slide-board.layout-recap .coach .coach-script {
  color: var(--ink);
}
.deck-chrome {
  max-width: 1280px;
  width: 100%;
  margin: 0 auto;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 4px 0;
  border-top: 1px solid var(--line);
}
.deck-nav { display: flex; gap: 8px; }
.deck-count {
  justify-self: center;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--muted);
}
.deck-dots {
  justify-self: end;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  justify-content: flex-end;
  max-width: 220px;
}
.deck-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #c5cdd9;
  cursor: pointer;
}
.deck-dot.on {
  background: var(--accent);
  transform: scale(1.2);
}
.deck-index {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: none;
  align-items: stretch;
  justify-content: flex-end;
  pointer-events: none;
}
.deck-index.open {
  display: flex;
  pointer-events: auto;
}
#deck-index-backdrop {
  flex: 1;
  border: 0;
  margin: 0;
  padding: 0;
  background: rgba(15, 23, 42, 0.45);
  cursor: pointer;
}
.deck-index-panel {
  width: min(380px, 92vw);
  height: 100%;
  overflow: auto;
  background: #fff;
  box-shadow: -12px 0 40px rgba(15, 23, 42, 0.18);
  padding: 18px 20px 28px;
}
.deck-index-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.deck-index-head h2 {
  margin: 0;
  font-size: 1.1rem;
  color: var(--navy);
}
.jump { margin: 0; }
.jump ol { margin: 0; padding-left: 1.2rem; }
.jump li { margin: 6px 0; }
.jump a { color: inherit; text-decoration: none; display: block; padding: 4px 0; }
.jump a:hover { color: var(--accent); }
.jump small { color: var(--muted); margin-right: 6px; }
.card, .quiz, .coach, .flow-board {
  margin: 16px 0;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
}
.callout, .warn, .ok {
  margin: 16px 0;
  padding: 14px 16px;
  border-radius: 0 12px 12px 0;
}
.callout { border-left: 4px solid var(--accent); background: #fff4ec; }
.warn { border-left: 4px solid var(--warn); background: var(--warn-bg); color: var(--warn); }
.ok { border-left: 4px solid var(--ok); background: var(--ok-bg); color: var(--ok); }
.card > strong, .quiz h3, .coach h3 { display: block; margin: 0 0 8px; }
ol.steps { margin: 8px 0 0; padding: 0; list-style: none; counter-reset: step; }
ol.steps li {
  position: relative;
  margin: 8px 0;
  padding: 10px 12px 10px 48px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fff;
}
ol.steps li::before {
  counter-increment: step;
  content: counter(step);
  position: absolute;
  left: 10px;
  top: 10px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--navy);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
th, td { border-bottom: 1px solid #ece6da; text-align: left; padding: 9px 8px; vertical-align: top; }
th { font-size: 0.72rem; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.media-grid, .toc-grid, .column-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.photo, .video, .column-card, .toc-card, .reveal-card {
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #f8fafc;
  overflow: hidden;
}
.photo img,
.video img,
.video video {
  width: auto;
  max-width: 100%;
  height: auto;
  display: block;
  margin: 0 auto;
  max-height: var(--media-max-h, 320px);
  object-fit: contain;
  background: #e8edf5;
}
.diagram-frame {
  display: flex;
  align-items: center;
  justify-content: center;
  max-height: var(--media-max-h, 320px);
  padding: 8px;
  background: #e8edf5;
}
.diagram-svg {
  width: 100%;
  max-width: 100%;
  height: auto;
  max-height: var(--media-max-h, 320px);
  display: block;
}
.photo figcaption,
.video figcaption,
.video { padding: 8px 10px 10px; color: var(--muted); font-size: 0.85rem; }
.inline-paste-figure {
  margin: 10px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
}
.inline-paste-figure.align-left { align-items: flex-start; }
.inline-paste-figure.align-center { align-items: center; }
.inline-paste-figure.align-right { align-items: flex-end; }
.inline-paste-figure img {
  display: block;
  max-width: 100%;
  width: auto;
  height: auto;
  max-height: var(--media-max-h, 320px);
  object-fit: contain;
  border-radius: 8px;
  border: 1px solid var(--line);
}
.inline-paste-figure figcaption {
  margin: 0;
  color: var(--muted);
  font-size: 0.82rem;
}
.column-card, .toc-card, .reveal-card { padding: 14px 16px; }
.toc-card { display: flex; min-height: 120px; flex-direction: column; gap: 8px; color: inherit; text-decoration: none; background: #fff; }
.toc-card span, .manual-document .toc-card span { color: #b95022; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
.toc-card strong { color: #17233a; }
.toc-card i, .toc-card a { color: #64748b; font-style: normal; font-weight: 700; font-size: 0.85rem; }
.flow-board {
  background: #0f1c33;
  color: #d7e4f7;
  border-radius: 12px;
  padding: 14px 16px;
}
.flow-label { margin: 0 0 8px; color: #9db0cc; font-size: 0.78rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.flow-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.flow-node {
  min-width: 120px;
  padding: 10px 12px;
  border: 1px solid #7ea2d0;
  border-radius: 10px;
  background: #1f3b5c;
  color: #fff;
}
.flow-node small, .flow-details small { display: block; color: #9db0cc; }
.flow-details { color: #d7e4f7; }
.arrow { color: var(--ok); font-weight: 700; }
.flow-details { margin: 12px 0 0; padding-left: 1.1rem; }
.flow-details p { margin: 4px 0 0; }
.checks { list-style: none; margin: 10px 0 0; padding: 0; }
.checks li { display: flex; gap: 10px; align-items: flex-start; margin: 8px 0; }
.box { width: 16px; height: 16px; margin-top: 3px; border: 1.5px solid #747775; border-radius: 4px; flex: none; }
.chart-bars { display: flex; align-items: flex-end; gap: 12px; min-height: 140px; margin-top: 12px; }
.chart-bar { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; min-height: 140px; color: var(--muted); font-size: 0.75rem; }
.chart-bar i { display: block; width: 100%; max-width: 48px; background: var(--accent); border-radius: 4px 4px 0 0; }
.chart-bar em { font-style: normal; font-weight: 700; color: var(--ink); }
.coach {
  margin-top: 20px;
  padding: 18px 20px;
  border: 1px solid var(--line);
  border-radius: 16px;
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: 16px;
  align-items: start;
  background: #f8fafc;
}
.coach-avatar { width: 140px; height: 140px; overflow: hidden; border-radius: 28px; background: #fff; box-shadow: 0 12px 26px rgba(15, 23, 42, 0.12); }
.coach-interactive.talking .coach-avatar { box-shadow: 0 0 0 3px rgba(196, 92, 38, 0.35), 0 12px 26px rgba(15, 23, 42, 0.12); }
.robot-coach { width: 100%; height: 100%; object-fit: cover; object-position: 50% 17%; }
.coach-body { min-width: 0; }
.coach-body h3 { margin: 6px 0 10px; font-size: 1.15rem; color: var(--navy); }
.coach-script {
  margin: 0 0 10px;
  padding: 12px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #fff;
  color: #334155;
  font-size: 0.95rem;
  line-height: 1.55;
}
.summary-language { display: flex; gap: 8px; margin: 0 0 10px; }
.summary-language button {
  border: 1px solid var(--line);
  border-radius: 99px;
  background: #fff;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 700;
  padding: 6px 12px;
  cursor: pointer;
}
.summary-language button.on {
  border-color: #f0c9b0;
  background: #fff4ec;
  color: #9a431e;
}
.coach-audio-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 12px; }
.btn-coach {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 10px 16px;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
}
.btn-coach.primary { background: var(--navy); color: #fff; }
.btn-coach.primary:hover { filter: brightness(1.06); }
.btn-coach.ghost { border-color: var(--line); background: #fff; color: var(--ink); }
.coach-hint { color: var(--muted); font-size: 0.82rem; flex: 1 1 100%; }
.tag, .lang {
  display: inline-block;
  margin: 0 8px 8px 0;
  padding: 3px 8px;
  border-radius: 99px;
  background: #fff4ec;
  color: #9a431e;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
}
.lang { letter-spacing: 0.08em; text-transform: uppercase; }
.alt { display: block; margin-top: 4px; color: var(--muted); }
.hint { color: var(--muted); font-size: 0.92rem; }
.quiz.card { margin-top: 12px; }
.quiz-lang {
  display: flex;
  gap: 8px;
  margin: 0 0 12px;
}
.quiz-lang button {
  border: 1px solid var(--line);
  border-radius: 99px;
  background: #fff;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 700;
  padding: 6px 12px;
  cursor: pointer;
  font-family: inherit;
}
.quiz-lang button.on {
  border-color: #f0c9b0;
  background: #fff4ec;
  color: #9a431e;
}
.quiz-intro { margin: 0 0 12px; color: #3a4456; font-size: 0.92rem; }
.q {
  margin: 0 0 14px;
  padding: 12px 0 0;
  border-top: 1px solid #edf1f5;
}
.q:first-of-type { border-top: 0; padding-top: 0; }
.q-ask { margin: 0 0 10px; color: var(--ink); font-size: 1rem; line-height: 1.45; }
.q-ask strong { color: var(--navy); }
.quiz .opt {
  display: block;
  width: 100%;
  text-align: left;
  margin: 6px 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  background: #f8fafc;
  color: var(--ink);
  border-radius: 8px;
  cursor: pointer;
  font-size: 0.95rem;
  font-family: inherit;
  line-height: 1.35;
}
.quiz .opt:hover { border-color: #94a3b8; background: #fff; }
.quiz .opt.picked { border-color: var(--navy); background: #e8eef7; }
.quiz .opt.right { border-color: var(--ok); background: var(--ok-bg); }
.quiz .opt.wrong { border-color: var(--bad); background: #fdecec; }
.quiz .opt-letter { font-weight: 800; color: var(--navy); }
.q.locked .opt { cursor: default; }
.feedback {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 0.92rem;
  display: none;
  color: var(--ink);
}
.feedback.show { display: block; }
.feedback.good { background: var(--ok-bg); color: #145c38; }
.feedback.bad { background: #fdecec; color: var(--bad); }
.quiz .actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.btn-quiz {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 10px 16px;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
}
.btn-quiz.primary { background: var(--navy); color: #fff; }
.btn-quiz.ghost { border-color: var(--line); background: #fff; color: var(--ink); }
.quiz .score { font-weight: 700; margin-top: 10px; color: var(--navy); }
.manual-document { min-width: 0; }
.cover-hero {
  display: flex;
  flex-direction: column;
  min-height: 52vh;
  padding: clamp(32px, 4.5vw, 56px) clamp(36px, 5.5vw, 72px);
  border: 1px solid #e2e8f0;
  border-radius: 24px;
  background:
    radial-gradient(circle at 92% 8%, rgba(196, 92, 38, 0.14), transparent 28%),
    linear-gradient(145deg, #ffffff 0%, #f8fafc 62%, #eef3f8 100%);
}
.cover-hero h2,
.cover-hero h3 {
  max-width: min(100%, 34ch);
  margin-top: auto;
  font-size: clamp(36px, 5.2vw, 76px);
  line-height: 1.02;
  letter-spacing: -0.035em;
}
.cover-brand { display: flex; align-items: center; justify-content: space-between; gap: 16px; color: var(--muted); font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.cover-brand img, .install-cover-logo { width: 132px; height: auto; object-fit: contain; }
.cover-eyebrow { margin-top: 28px; color: var(--accent); font-size: 0.75rem; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; }
.cover-equipment { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-top: 18px; }
.cover-equipment div { padding: 14px; border: 1px solid #e2e8f0; border-radius: 14px; background: rgba(255, 255, 255, 0.8); }
.cover-equipment strong, .cover-equipment span { display: block; }
.cover-equipment span { margin-top: 4px; color: #64748b; font-size: 0.85rem; font-weight: 400; letter-spacing: 0; text-transform: none; }
.cover-start { margin-top: clamp(24px, 4vh, 40px); padding: 12px 14px; border-radius: 12px; background: var(--navy); color: #fff; font-size: 0.92rem; }
.manual-document { min-width: 0; overflow-wrap: anywhere; }
.manual-document img {
  display: block;
  width: auto !important;
  height: auto !important;
  max-width: min(100%, 100%);
  max-height: min(52vh, 420px);
  margin: 12px auto;
  object-fit: contain;
  border-radius: 10px;
  background: #fff;
}
.manual-document .cover-brand img,
.manual-document .install-cover-logo {
  width: auto !important;
  max-width: 132px;
  max-height: 48px;
  margin: 0;
  background: transparent;
}
.manual-document .cover-hero {
  min-height: auto;
  padding: clamp(16px, 2.5vw, 32px);
}
.manual-document .cover-hero h2,
.manual-document .cover-hero h3 {
  font-size: clamp(1.4rem, 4vw, 2.4rem);
  max-width: 100%;
}
.deck-foot {
  max-width: 1280px;
  width: 100%;
  margin: 4px auto 0;
  color: var(--muted);
  font-size: 0.78rem;
  text-align: center;
}
@media (max-width: 700px) {
  .slide-board { padding: 16px 14px; border-radius: 16px; }
  .deck-chrome { grid-template-columns: 1fr; }
  .deck-dots { justify-self: center; max-width: none; }
  .deck-count { order: -1; }
  .coach { grid-template-columns: 1fr; }
  .cover-brand { align-items: flex-start; flex-direction: column; }
}
@media print {
  body { background: #fff; }
  .deck-top, .deck-chrome, .deck-index, .deck-foot { display: none !important; }
  .deck-viewport { width: 100%; aspect-ratio: auto; height: auto; position: static; }
  .deck-slides { position: static; }
  .slide-board {
    position: relative;
    display: flex !important;
    page-break-after: always;
    break-after: page;
    min-height: 100vh;
    box-shadow: none;
  }
}
`;

export async function buildManualExportHtml(content: ManualContent, fallbackTitle: string): Promise<string> {
  const assets = await loadAssets();
  const pages = Array.isArray(content.pages) ? content.pages : [];
  const title = content.meta?.title?.trim() || fallbackTitle.trim() || "Manual";
  const subtitle = content.meta?.subtitle?.trim() || "";
  const slides = await Promise.all(pages.map((page, index) => renderSlide(page, index, pages.length, assets)));
  const jump = pages
    .map((page, index) => {
      const id = slideDomId(page, index);
      return `<li><a href="#${esc(id)}"><small>${esc(kindLabel(page))}</small> ${esc(page.title || "Sin título")}</a></li>`;
    })
    .join("");
  const brandMark = assets.logoDataUri
    ? `<img src="${assets.logoDataUri}" alt="" /><strong>${esc(assets.companyName)}</strong>`
    : `<strong>${esc(assets.companyName)}</strong>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <style>${EXPORT_CSS}</style>
</head>
<body>
  <div class="deck">
    <header class="deck-top">
      <div class="brand">${brandMark}</div>
      <div class="deck-title-wrap">
        <h1>${esc(title)}</h1>
        ${subtitle ? `<p class="sub">${esc(subtitle)}</p>` : ""}
      </div>
      <div class="deck-actions">
        <button type="button" class="btn-deck" data-deck-index-open>Índice</button>
      </div>
    </header>
    <div class="deck-stage">
      <div class="deck-viewport">
        <main class="deck-slides" aria-live="polite">${slides.join("\n")}</main>
      </div>
    </div>
    <footer class="deck-chrome" aria-label="Navegación">
      <div class="deck-nav">
        <button type="button" class="btn-deck" data-deck-prev>Anterior</button>
        <button type="button" class="btn-deck" data-deck-next>Siguiente</button>
      </div>
      <span class="deck-count" data-deck-count>1 / ${pages.length}</span>
      <div class="deck-dots" data-deck-dots aria-hidden="true"></div>
    </footer>
    <p class="deck-foot">${esc(assets.companyName)} · ${pages.length} ${pages.length === 1 ? "lámina" : "láminas"} · ← → o espacio para avanzar</p>
  </div>
  <aside class="deck-index" id="deck-index" aria-hidden="true">
    <button type="button" id="deck-index-backdrop" aria-label="Cerrar índice"></button>
    <div class="deck-index-panel">
      <div class="deck-index-head">
        <h2>Índice de láminas</h2>
        <button type="button" class="btn-deck" data-deck-index-close>Cerrar</button>
      </div>
      ${jump ? `<nav class="jump" aria-label="Láminas"><ol>${jump}</ol></nav>` : ""}
    </div>
  </aside>
  <script type="application/json" id="manual-json">${embedJson(content)}</script>
  <script>${EXPORT_DECK_SCRIPT}</script>
  <script>${EXPORT_QUIZ_SCRIPT}</script>
  <script>${EXPORT_SUMMARY_SCRIPT}</script>
</body>
</html>`;
}
