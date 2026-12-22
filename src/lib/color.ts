/** Converts computed CSS colours to hex, which every SVG viewer understands. */

type Rgb = [number, number, number];

const OKLCH =
  /^oklch\(\s*([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+|none)\s*(?:\/\s*([\d.e+-]+)\s*)?\)$/i;
const RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)\s*)?\)$/i;

/** OKLCH → sRGB (0…1 per channel), clipped to the sRGB gamut. */
function oklchToRgb(l: number, c: number, hue: number): Rgb {
  const h = (hue * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear: Rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
  const encode = (x: number) =>
    Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  return [encode(linear[0]), encode(linear[1]), encode(linear[2])];
}

function parse(css: string): { rgb: Rgb; alpha: number } | undefined {
  const oklch = OKLCH.exec(css);
  if (oklch) {
    const hue = oklch[3] === "none" ? 0 : Number(oklch[3]);
    return {
      rgb: oklchToRgb(Number(oklch[1]), Number(oklch[2]), hue),
      alpha: Number(oklch[4] ?? 1),
    };
  }
  const rgb = RGB.exec(css);
  if (!rgb) return undefined;
  return {
    rgb: [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255],
    alpha: Number(rgb[4] ?? 1),
  };
}

/**
 * A computed CSS colour ("oklch(…)" or "rgb(…)") as "#rrggbb"; translucent
 * colours are blended onto `backdrop`. Other notations are returned unchanged.
 */
export function toHexColor(css: string, backdrop = "rgb(0, 0, 0)"): string {
  const color = parse(css);
  if (!color) return css;
  const behind = parse(backdrop)?.rgb ?? [0, 0, 0];
  const channel = (x: number, i: number) =>
    Math.round((x * color.alpha + behind[i] * (1 - color.alpha)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${color.rgb.map(channel).join("")}`;
}
