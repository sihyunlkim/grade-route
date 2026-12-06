import { describe, expect, it } from "vitest";
import { planFaces } from "../face-plan";

const kinds = (n: number, duplex: boolean) => planFaces(n, duplex).faces.map((f) => f.kind);

describe("planFaces", () => {
  it("simplex: cover then pages, faces 1..n+1", () => {
    const plan = planFaces(3, false);
    expect(plan.totalFaces).toBe(4);
    expect(plan.faces.map((f) => ("face" in f ? f.face : null))).toEqual([1, 2, 3, 4]);
  });

  it("duplex, odd page count: blank behind cover and at the end", () => {
    expect(kinds(3, true)).toEqual(["cover", "blank", "original", "original", "original", "blank"]);
    expect(planFaces(3, true).totalFaces).toBe(4);
  });

  it("duplex, even page count: no trailing blank", () => {
    expect(kinds(2, true)).toEqual(["cover", "blank", "original", "original"]);
  });

  it("duplex packets always have an even number of physical faces", () => {
    for (let n = 0; n <= 9; n++) expect(planFaces(n, true).faces.length % 2).toBe(0);
  });

  it("cover-only packet", () => {
    expect(kinds(0, false)).toEqual(["cover"]);
  });
});
