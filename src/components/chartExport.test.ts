import { describe, expect, it } from "vitest";
import { buildChartSvg, exportHeight, type ChartExportSpec } from "./chartExport";
import { layout } from "./Sunburst";

const spec: ChartExportSpec = {
  title: "Where your salary goes",
  subtitle: "2026 · per month · Gross",
  footer: "Made with WorkTime",
  centerTop: "per year",
  centerBottom: "64,000 €",
  sectors: layout([
    { id: "taxes", share: 0.4, color: "rgb(140, 94, 232)", children: [] },
    {
      id: "recurring",
      share: 0.6,
      color: "rgb(245, 128, 40)",
      children: [
        { id: "rent", share: 0.4, color: "rgb(245, 128, 40)" },
        { id: "food", share: 0.2, color: "rgb(200, 100, 30)" },
      ],
    },
  ]),
  rows: [
    {
      label: "Taxes",
      color: "#8c5ee8",
      percent: "40%",
      money: "25,600 €",
      time: "Feb 26",
      level: 0,
    },
    {
      label: "Rent & <utilities>",
      color: "#f58028",
      percent: "40%",
      money: "25,600 €",
      time: "Jul 12",
      level: 1,
    },
  ],
  theme: { background: "#111", border: "#333", foreground: "#eee", muted: "#999" },
};

describe("chart export", () => {
  it("builds a standalone SVG card with chart, legend and escaped text", () => {
    const svg = buildChartSvg(spec);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain(`height="${exportHeight(spec.rows)}"`);
    expect(svg).toContain("2026 · per month · Gross");
    expect(svg).toContain("Rent &amp; &lt;utilities&gt;");
    expect(svg).not.toContain("<utilities>");
    expect(svg.match(/<path /g)?.length).toBeGreaterThanOrEqual(spec.sectors.length);
    expect(
      new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror"),
    ).toBeNull();
  });

  it("embeds font CSS when given", () => {
    const svg = buildChartSvg({ ...spec, fontCss: "@font-face{font-family:'X'}" });
    expect(svg).toContain("@font-face{font-family:'X'}");
  });
});
