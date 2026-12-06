import { describe, expect, it } from "vitest";
import { MM_TO_PT } from "../layout";
import { PageBox, normalizeRotation, viewedPointToPdf, viewedRectToPdf, viewedSizeMm } from "../page-geometry";

const W = 210 * MM_TO_PT;
const H = 297 * MM_TO_PT;
const box = (rotation: PageBox["rotation"]): PageBox => ({ x: 0, y: 0, width: W, height: H, rotation });

describe("page geometry", () => {
  it("normalizes rotations", () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
  });

  it("swaps viewed size for sideways pages", () => {
    expect(viewedSizeMm(box(90)).widthMm).toBeCloseTo(297);
    expect(viewedSizeMm(box(180)).widthMm).toBeCloseTo(210);
  });

  // The viewed top-left corner must land on the unrotated corner that a
  // clockwise /Rotate brings to the top-left.
  it.each([
    [0, { x: 0, y: H }],
    [90, { x: 0, y: 0 }],
    [180, { x: W, y: 0 }],
    [270, { x: W, y: H }],
  ] as const)("rotation %i: viewed top-left maps to the right corner", (rot, expected) => {
    const p = viewedPointToPdf(box(rot), 0, 0);
    expect(p.x).toBeCloseTo(expected.x);
    expect(p.y).toBeCloseTo(expected.y);
  });

  it("keeps rectangles inside the page for every rotation", () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const b = box(rot);
      const { widthMm, heightMm } = viewedSizeMm(b);
      const r = viewedRectToPdf(b, widthMm - 20, heightMm - 20, 14, 14);
      expect(r.width).toBeCloseTo(14 * MM_TO_PT);
      expect(r.height).toBeCloseTo(14 * MM_TO_PT);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(W + 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(H + 1e-6);
    }
  });

  it("applies the crop box offset", () => {
    const p = viewedPointToPdf({ ...box(0), x: 10, y: 20 }, 0, 0);
    expect(p).toEqual({ x: 10, y: 20 + H });
  });
});
