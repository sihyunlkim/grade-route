import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decideId } from "../omr/decide";
import { OMR_THRESHOLDS } from "../omr/thresholds";

/** Regression on the hand-filled covers the thresholds were chosen from. */
function load(): Map<string, number[][]> {
  const covers = new Map<string, number[][]>();
  const cols = ["hundreds", "tens", "ones"];
  for (const line of readFileSync("test-data/fake_omr_fills_2026-12-06.csv", "utf8").trim().split("\n").slice(1)) {
    const [cover, column, digit, fill] = line.split(",");
    if (!covers.has(cover)) covers.set(cover, [[], [], []]);
    covers.get(cover)![cols.indexOf(column)][Number(digit)] = Number(fill);
  }
  return covers;
}

describe("OMR thresholds on measured hand-filled covers", () => {
  it("are set", () => {
    expect(OMR_THRESHOLDS).not.toBeNull();
  });

  it("read every measured cover without review", () => {
    const ids = [...load()].map(([cover, fills]) => [cover, decideId(fills, OMR_THRESHOLDS)] as const);
    expect(ids.map(([c, d]) => [c, d.status === "ok" ? d.id : d.reasons])).toEqual([
      ["p.1", "621"],
      ["p.5", "012"],
      ["p.9", "501"],
      ["p.13", "898"],
      ["p.17", "345"],
    ]);
  });
});
