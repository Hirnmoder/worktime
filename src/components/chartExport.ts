/**
 * Chart export: composes a standalone SVG "card" (title, sunburst with centre
 * text, legend, footer) from the breakdown data, and rasterises it to PNG via
 * a canvas. Colours must be resolved to concrete values (no CSS variables), and
 * the fonts are embedded, because an SVG rendered as an image cannot reach the
 * page's stylesheets or web fonts.
 */
import geistMonoUrl from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import geistUrl from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { toHexColor } from "@/lib/color";
import { GLYPH } from "./chartData";
import { INCOME_RING, SUNBURST_SIZE, roundedSector, type Sector } from "./Sunburst";

export interface ExportRow {
  label: string;
  color: string;
  percent: string;
  money: string;
  /** Empty for income, which is earned all along. */
  time: string;
  /** 0 = group, 1 = child item. */
  level: 0 | 1;
}

export interface ExportTheme {
  background: string;
  border: string;
  foreground: string;
  muted: string;
}

export interface ChartExportSpec {
  title: string;
  subtitle: string;
  footer: string;
  centerTop: string;
  centerBottom: string;
  /** Sunburst sectors with resolved colours. */
  sectors: Sector[];
  rows: ExportRow[];
  theme: ExportTheme;
  /** @font-face rules (with data URLs) to embed; empty for system fonts. */
  fontCss?: string;
}

const WIDTH = 820;
const PAD = 36;
const CHART = SUNBURST_SIZE;
const HEADER = 96;
const LEGEND_X = PAD + CHART + 40;
const LEGEND_W = WIDTH - LEGEND_X - PAD;
const GROUP_ROW = 42;
const CHILD_ROW = 22;
const FOOTER = 48;
const SANS = "'Geist Variable', ui-sans-serif, system-ui, sans-serif";
const MONO = "'Geist Mono Variable', ui-monospace, monospace";

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** SVG has no text-overflow; shorten long labels by character count. */
function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Height of the exported card for a number of legend rows. */
export function exportHeight(rows: readonly ExportRow[]): number {
  const legend = rows.reduce((h, r) => h + (r.level === 0 ? GROUP_ROW : CHILD_ROW), 0);
  return HEADER + Math.max(CHART, legend) + FOOTER + PAD;
}

export function buildChartSvg(spec: ChartExportSpec): string {
  const { theme } = spec;
  const height = exportHeight(spec.rows);
  const text = (
    x: number,
    y: number,
    content: string,
    attrs: { size: number; fill: string; weight?: number; anchor?: string; mono?: boolean },
  ) =>
    `<text x="${x}" y="${y}" font-family="${attrs.mono ? MONO : SANS}" font-size="${attrs.size}"` +
    ` font-weight="${attrs.weight ?? 400}" fill="${attrs.fill}"` +
    (attrs.anchor ? ` text-anchor="${attrs.anchor}"` : "") +
    `>${escapeXml(content)}</text>`;

  const sectors = spec.sectors
    .map((s) => {
      const { d, stroke } = roundedSector(s);
      return d
        ? `<path d="${d}" fill="${s.color}" stroke="${s.color}" stroke-width="${stroke}" stroke-linejoin="round"/>`
        : "";
    })
    .join("");

  const cx = PAD + CHART / 2;
  const cy = HEADER + CHART / 2;
  const right = LEGEND_X + LEGEND_W;
  let y = HEADER;
  const legend = spec.rows
    .map((r) => {
      if (r.level === 0) {
        const top = y;
        y += GROUP_ROW;
        return (
          `<circle cx="${LEGEND_X + 5}" cy="${top + 12}" r="5" fill="${r.color}"/>` +
          text(LEGEND_X + 18, top + 17, truncate(r.label, 30), {
            size: 14,
            fill: theme.foreground,
            weight: 600,
          }) +
          text(right, top + 17, r.money, {
            size: 14,
            fill: theme.foreground,
            weight: 600,
            anchor: "end",
            mono: true,
          }) +
          text(LEGEND_X + 18, top + 34, [r.percent, r.time].filter(Boolean).join(" · "), {
            size: 11.5,
            fill: theme.muted,
            mono: true,
          })
        );
      }
      const top = y;
      y += CHILD_ROW;
      return (
        `<circle cx="${LEGEND_X + 22}" cy="${top + 8}" r="3.5" fill="${r.color}"/>` +
        text(LEGEND_X + 32, top + 12, truncate(r.label, 26), { size: 12, fill: theme.foreground }) +
        text(right - 92, top + 12, r.percent, {
          size: 11.5,
          fill: theme.muted,
          anchor: "end",
          mono: true,
        }) +
        text(right, top + 12, r.money, {
          size: 12,
          fill: theme.foreground,
          anchor: "end",
          mono: true,
        })
      );
    })
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">`,
    spec.fontCss ? `<style>${spec.fontCss}</style>` : "",
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${height - 1}" rx="20" fill="${theme.background}" stroke="${theme.border}"/>`,
    text(PAD, 50, spec.title, { size: 22, fill: theme.foreground, weight: 600 }),
    text(PAD, 74, spec.subtitle, { size: 13, fill: theme.muted }),
    `<g transform="translate(${PAD} ${HEADER})">${sectors}</g>`,
    // As on the screen: what the circle stands for, and the amount in the very centre.
    text(cx, cy - 17, spec.centerTop, {
      size: 13,
      fill: theme.muted,
      weight: 500,
      anchor: "middle",
    }),
    text(cx, cy + 7, spec.centerBottom, {
      // The income ring takes some of the room in the middle.
      size: Math.min(
        20,
        (spec.sectors.some((s) => s.group === INCOME_RING) ? 125 : 155) /
          (spec.centerBottom.length * GLYPH),
      ),
      fill: theme.foreground,
      weight: 600,
      anchor: "middle",
      mono: true,
    }),
    legend,
    text(PAD, height - PAD + 8, spec.footer, { size: 11, fill: theme.muted }),
    `</svg>`,
  ].join("");
}

/* ------------------------------------------------------------ browser side */

let fontCssCache: Promise<string> | undefined;

async function dataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Font could not be read"));
    });
    reader.addEventListener("error", () =>
      reject(reader.error ?? new Error("Font could not be read")),
    );
    reader.readAsDataURL(blob);
  });
}

/** @font-face rules for Geist and Geist Mono as data URLs (fetched once). */
export function embeddedFontCss(): Promise<string> {
  fontCssCache ??= Promise.all([dataUrl(geistUrl), dataUrl(geistMonoUrl)])
    .then(
      ([sans, mono]) =>
        `@font-face{font-family:'Geist Variable';font-weight:100 900;src:url(${sans}) format('woff2')}` +
        `@font-face{font-family:'Geist Mono Variable';font-weight:100 900;src:url(${mono}) format('woff2')}`,
    )
    // Without embedded fonts the export falls back to system fonts.
    .catch(() => "");
  return fontCssCache;
}

function computedColor(css: string): string {
  const probe = document.createElement("span");
  probe.style.color = css;
  probe.style.display = "none";
  document.body.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved || css;
}

/**
 * Resolves any CSS colour (variables, relative colour syntax) to a hex value, so
 * it can live in a standalone SVG; translucent colours are blended onto `backdrop`.
 */
export function resolveColor(css: string, backdrop = "var(--card)"): string {
  return toHexColor(computedColor(css), computedColor(backdrop));
}

/** Rasterises an SVG string to a PNG blob at `scale` × its size. */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(image.naturalWidth * scale);
    canvas.height = Math.ceil(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    context.scale(scale, scale);
    context.drawImage(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
