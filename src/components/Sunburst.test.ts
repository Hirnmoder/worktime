import { describe, expect, it } from "vitest";
import { easeSectors, layout, roundedSector, type Sector, type SunburstGroup } from "./Sunburst";

const sector = (f0: number, f1: number, r0 = 84, r1 = 152): Sector => ({
  id: "x",
  group: "x",
  color: "red",
  f0,
  f1,
  r0,
  r1,
});

describe("roundedSector", () => {
  it("rounds corners with a stroke that grows the inset shape back to size", () => {
    const { d, stroke } = roundedSector(sector(0, 0.25));
    expect(d).toMatch(/^M .* A .* L .* A .* Z$/);
    expect(stroke).toBe(10); // 2 × corner radius
  });

  it("shrinks the corner radius for thin slices", () => {
    const thin = roundedSector(sector(0, 0.004)); // ~2.1 px wide at the inner radius
    expect(thin.stroke).toBeLessThan(10);
    expect(thin.stroke).toBeGreaterThanOrEqual(0);
  });

  it("draws nothing for empty slices", () => {
    expect(roundedSector(sector(0.3, 0.3)).d).toBe("");
  });
});

describe("easeSectors", () => {
  const group = (id: string, share: number, children: number[] = []): SunburstGroup => ({
    id,
    share,
    color: id,
    children: children.map((c, i) => ({ id: `${id}${i}`, share: c, color: id })),
  });
  const gross = layout([
    group("taxes", 0.4, [0.25, 0.15]),
    group("recurring", 0.3, [0.2, 0.1]),
    group("free", 0.3),
  ]);
  const net = layout([group("recurring", 0.5, [1 / 3, 1 / 6]), group("free", 0.5)]);

  /** Sectors of one ring level never overlap, nor do children and their group. */
  function expectNoOverlap(sectors: Sector[]) {
    const levels = new Map<string, Sector[]>();
    for (const s of sectors) {
      const key = s.id === s.group ? "groups" : s.group;
      levels.set(key, [...(levels.get(key) ?? []), s]);
    }
    const overGroup = sectors.filter((s) =>
      sectors.some((x) => x !== s && x.id === s.group && Math.abs(s.r0 - x.r1) > 1e-9),
    );
    expect(overGroup).toEqual([]);
    for (const level of levels.values()) {
      const sorted = level.toSorted((a, b) => a.f0 - b.f0 || a.f1 - b.f1);
      for (let i = 1; i < sorted.length; i++) {
        expect(sorted[i].f0).toBeGreaterThanOrEqual(sorted[i - 1].f1 - 1e-9);
      }
    }
  }

  function animate(from: Sector[], to: Sector[]) {
    let shown = from;
    for (let frame = 0; frame < 200; frame++) {
      const next = easeSectors(shown, to);
      if (!next) return shown;
      expectNoOverlap(next);
      shown = next;
    }
    throw new Error("animation did not settle");
  }

  it("closes removed sectors where their gap disappears, without overlaps", () => {
    const end = animate(gross, net);
    expect(end.map((s) => s.id).toSorted()).toEqual(net.map((s) => s.id).toSorted());
  });

  it("opens added sectors where their gap appears, without overlaps", () => {
    const end = animate(net, gross);
    expect(end.map((s) => [s.id, s.f0, s.f1])).toEqual(
      expect.arrayContaining(gross.map((s) => [s.id, s.f0, s.f1])),
    );
  });

  it("closes a removed middle group onto its predecessor's new end", () => {
    const without = layout([group("taxes", 0.5, [0.3, 0.2]), group("free", 0.5)]);
    const first = easeSectors(gross, without) ?? [];
    const recurring = first.find((s) => s.id === "recurring");
    // Moves towards 0.5 (end of taxes in the new layout), not its own midpoint 0.55.
    expect(recurring?.f0).toBeGreaterThan(0.4);
    expect(recurring?.f1).toBeLessThan(0.7);
    expect(first.find((s) => s.id === "taxes")?.f1).toBeCloseTo(recurring?.f0 ?? 0, 9);
  });

  describe("when all children of a group come or go at once", () => {
    // As with German taxes switched on or off, while the group itself changes, too.
    const whole = layout([group("recurring", 0.3), group("taxes", 0.5), group("free", 0.2)]);
    const parts = layout([
      group("recurring", 0.3),
      group("taxes", 0.4, [0.2, 0.1, 0.1]),
      group("free", 0.3),
    ]);
    const childrenOf = (sectors: Sector[]) =>
      sectors.filter((s) => s.group === "taxes" && s.id !== "taxes");
    /** Middles of the children within their group, from 0 to 1. */
    const middles = (sectors: Sector[]) => {
      const { f0, f1 } = sectors.find((s) => s.id === "taxes")!;
      return childrenOf(sectors).map((s) => ((s.f0 + s.f1) / 2 - f0) / (f1 - f0));
    };

    it.each([
      ["opens", whole, parts],
      ["closes", parts, whole],
    ])("%s each in its own middle", (_, from, to) => {
      let shown = from;
      let frames = 0;
      for (let next = easeSectors(shown, to); next; next = easeSectors(shown, to)) {
        shown = next;
        expectNoOverlap(shown);
        if (childrenOf(shown).length < 3) continue; // the smallest are gone first
        frames++;
        // In from the rim, and out to it again.
        for (const c of childrenOf(shown)) {
          expect(c.r1).toBe(152);
          expect(c.r0).toBeGreaterThanOrEqual(113);
          expect(c.r0).toBeLessThanOrEqual(152);
        }
        [0.25, 0.625, 0.875].forEach((m, i) => expect(middles(shown)[i]).toBeCloseTo(m, 2));
      }
      expect(frames).toBeGreaterThan(10);
      expect(childrenOf(shown)).toHaveLength(childrenOf(to).length);
    });

    it("still does when it is reversed half-way", () => {
      let shown = whole;
      for (let i = 0; i < 4; i++) shown = easeSectors(shown, parts)!;
      const size = (s: Sector[]) => childrenOf(s).reduce((sum, c) => sum + c.f1 - c.f0, 0);
      const opened = size(shown);
      shown = easeSectors(shown, whole)!;
      expect(size(shown)).toBeLessThan(opened);
      expectNoOverlap(shown);
      [0.25, 0.625, 0.875].forEach((m, i) => expect(middles(shown)[i]).toBeCloseTo(m, 6));
      expect(childrenOf(animate(shown, parts))).toHaveLength(3);
    });
  });
});
