import { describe, expect, it } from "vitest";
import { ShareError, decodeShare, encodeShare, shareTokenOf, shareUrl } from "./share";

describe("share links", () => {
  it("round-trips data through a compressed, URL-safe token", async () => {
    const data = {
      text: "Grüße · 1 000 €",
      list: Array.from({ length: 20 }, () => ({ name: "Rent", amount: 1100 })),
    };
    const token = await encodeShare(data, 3);
    expect(token).toMatch(/^[\w-]+$/);
    expect(token.length).toBeLessThan(JSON.stringify(data).length);
    await expect(decodeShare(token)).resolves.toEqual({ version: 3, data });
  });

  it("rejects broken tokens", async () => {
    await expect(decodeShare("not-a-token")).rejects.toBeInstanceOf(ShareError);
    await expect(decodeShare("")).rejects.toBeInstanceOf(ShareError);
  });

  it("does not unpack endlessly", async () => {
    const bomb = await encodeShare("0".repeat(6_000_000), 1);
    expect(bomb.length).toBeLessThan(10_000);
    await expect(decodeShare(bomb)).rejects.toBeInstanceOf(ShareError);
  });

  it("puts the token in the fragment and reads it back", () => {
    const url = shareUrl("abc", { href: "https://example.org/app/?x=1#old" });
    expect(url).toBe("https://example.org/app/?x=1#s=abc");
    expect(shareTokenOf(new URL(url).hash)).toBe("abc");
    expect(shareTokenOf("#other")).toBeUndefined();
  });
});
