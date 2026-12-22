import { describe, expect, it } from "vitest";
import { encodeShare } from "@/lib/share";
import { DATA_VERSION, createDefaultState } from "./model";
import { decodeSharedState, encodeSharedState, toSharedState } from "./sharing";

const sender = () => {
  const s = createDefaultState("de-DE", new Date("2026-06-01T12:00:00Z"));
  s.earnings[0].yearlyGross = 72_000;
  s.view.chartBasis = "net";
  return s;
};
const receiver = { language: "fr", collapsed: ["time"] } as const;

describe("sharing state", () => {
  it("leaves out ids, language and collapsed sections", () => {
    const shared = toSharedState(sender());
    expect(JSON.stringify(shared)).not.toMatch(/"id"|"language"|"collapsed"/);
  });

  it("round-trips the figures with the receiver's preferences and fresh ids", async () => {
    const original = sender();
    const result = await decodeSharedState(await encodeSharedState(original), {
      ...receiver,
      collapsed: [...receiver.collapsed],
    });
    expect(result.earnings).toEqual([{ ...original.earnings[0], id: result.earnings[0].id }]);
    expect(result.earnings[0].id).not.toBe(original.earnings[0].id);
    expect(result.view.chartBasis).toBe("net");
    expect(result.settings.language).toBe("fr");
    expect(result.view.collapsed).toEqual(["time"]);
    expect(result.expenses.recurring.map((e) => e.name)).toEqual(
      original.expenses.recurring.map((e) => e.name),
    );
    const ids = Object.values(result.expenses).flatMap((list) => list.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(original.expenses.recurring[0].id);
  });

  it("opens links made by the first version (one salary, no purchase dates)", async () => {
    const s = createDefaultState("en-US");
    const { earnings, germanTax, taxAuto, ...old } = toSharedState(s);
    const data = {
      ...old,
      money: { ...earnings[0], yearlyGross: 48_000, taxAuto, germanTax },
      expenses: {
        ...old.expenses,
        oneOff: old.expenses.oneOff.map(({ purchased: _purchased, ...item }) => item),
      },
    };
    const opened = await decodeSharedState(await encodeShare(data, 1), {
      language: "en",
      collapsed: [],
    });
    expect(opened.expenses.oneOff.map((e) => e.purchased)).toEqual([null, null]);
    expect(opened.earnings).toMatchObject([{ type: "job", yearlyGross: 48_000 }]);
  });

  it("refuses invalid or newer data", async () => {
    const collapsed = [...receiver.collapsed];
    await expect(
      decodeSharedState(await encodeShare({ money: 1 }, DATA_VERSION), { ...receiver, collapsed }),
    ).rejects.toThrow(/invalid/);
    await expect(
      decodeSharedState(await encodeShare({}, DATA_VERSION + 1), { ...receiver, collapsed }),
    ).rejects.toThrow(/newer/);
  });
});
