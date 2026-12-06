import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decideId } from "../omr/decide";
import { OMR_THRESHOLDS } from "../omr/thresholds";

/** Regression on the hand-filled covers the thresholds were chosen from. */
function load(file = "test-data/fake_omr_fills_2026-12-06.csv"): Map<string, number[][]> {
  const covers = new Map<string, number[][]>();
  const cols = ["hundreds", "tens", "ones"];
  for (const line of readFileSync(file, "utf8").trim().split("\n").slice(1)) {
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

  it("read the second batch (erasures, light marks) without review", () => {
    const covers = load("test-data/fake_omr_fills_2026-12-06_b.csv");
    const ids = [...covers].map(([, fills]) => {
      const d = decideId(fills, OMR_THRESHOLDS);
      return d.status === "ok" ? d.id : d.reasons.join("; ");
    });
    expect(ids).toEqual(["012", "101", "102", "027", "103", "104", "105", "106", "107", "201", "202", "203"]);
  });

  it("sends the real double mark in the third batch to review and reads the rest", () => {
    const covers = load("test-data/fake_omr_fills_2026-12-06_c.csv");
    const out = [...covers].map(([cover, fills]) => {
      const d = decideId(fills, OMR_THRESHOLDS);
      return [cover, d.status === "ok" ? d.id : d.status, d.columns[1].darkestDigit] as const;
    });
    // p.1: tens 1 and 5 both filled (1.000 vs 0.989), never auto-picked.
    expect(out[0]).toEqual(["p.1", "needs_review", 1]);
    expect(out.slice(1).map(([, id]) => id)).toEqual(["101", "102", "027", "103", "104", "105", "106", "107", "201", "202", "203"]);
  });
});
