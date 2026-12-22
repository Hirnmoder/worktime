import { beforeEach, describe, expect, it } from "vitest";
import {
  ImportError,
  createEnvelope,
  loadLocal,
  parseEnvelope,
  removeLocal,
  saveLocal,
  type Parser,
} from "./storage";

interface Sample {
  hours: number;
}

const parseSample: Parser<Sample> = (input) => {
  if (typeof input === "object" && input !== null && typeof (input as Sample).hours === "number") {
    return input as Sample;
  }
  throw new Error("Invalid sample data.");
};

const exported = (data: unknown, version: number) =>
  JSON.stringify(createEnvelope(data, version, new Date("2026-01-02T03:04:05Z")));

const migrate = (data: unknown) => ({ hours: (data as { minutes: number }).minutes / 60 });

describe("local storage", () => {
  beforeEach(() => localStorage.clear());

  it("round-trips data under a namespaced key", () => {
    saveLocal("sample", { hours: 8 });
    expect(localStorage.getItem("worktime:sample")).toBe('{"hours":8}');
    expect(loadLocal("sample", parseSample)).toEqual({ hours: 8 });
  });

  it("returns undefined for missing keys and after removal", () => {
    expect(loadLocal("sample", parseSample)).toBeUndefined();
    saveLocal("sample", { hours: 1 });
    removeLocal("sample");
    expect(loadLocal("sample", parseSample)).toBeUndefined();
  });
});

describe("export envelope", () => {
  it("wraps data with app id, version and timestamp", () => {
    expect(JSON.parse(exported({ hours: 2 }, 1))).toEqual({
      app: "worktime",
      version: 1,
      exportedAt: "2026-01-02T03:04:05.000Z",
      data: { hours: 2 },
    });
  });

  it("parses a current-version export", () => {
    expect(parseEnvelope(exported({ hours: 2 }, 1), 1, parseSample)).toEqual({ hours: 2 });
  });

  it("migrates older versions", () => {
    expect(parseEnvelope(exported({ minutes: 90 }, 1), 2, parseSample, migrate)).toEqual({
      hours: 1.5,
    });
  });

  it.each([
    ["invalid JSON", "{nope", "notJson"],
    ["foreign JSON", '{"foo":1}', "notExport"],
    ["newer version", exported({ hours: 1 }, 9), "newerVersion"],
    ["invalid payload", exported({ hours: "x" }, 1), "invalidData"],
  ])("rejects %s", (_, text, problem) => {
    expect(() => parseEnvelope(text, 1, parseSample)).toThrow(
      expect.objectContaining({ name: ImportError.name, problem }),
    );
  });
});
