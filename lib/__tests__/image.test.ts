import { describe, expect, it } from "vitest";
import { cornerRegions, crop, inkRatio } from "../scan/image";

function solid(width: number, height: number, v: number) {
  const data = new Uint8ClampedArray(width * height * 4).fill(v);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width, height };
}

describe("image helpers", () => {
  it("crops the right pixels", () => {
    const img = solid(4, 4, 255);
    img.data.set([0, 0, 0, 255], (2 * 4 + 3) * 4); // pixel (3,2) black
    const c = crop(img, { x: 2, y: 2, width: 2, height: 2 });
    expect(c.width).toBe(2);
    expect(Array.from(c.data.slice(4, 8))).toEqual([0, 0, 0, 255]);
  });

  it("clamps crops to the image", () => {
    const c = crop(solid(10, 10, 0), { x: 8, y: 8, width: 5, height: 5 });
    expect([c.width, c.height]).toEqual([2, 2]);
  });

  it("measures ink", () => {
    expect(inkRatio(solid(10, 10, 255))).toBe(0);
    expect(inkRatio(solid(10, 10, 0))).toBe(1);
  });

  it("corner regions stay inside the page and cover all four corners", () => {
    const rs = cornerRegions(1000, 1400);
    for (const r of rs) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(1000);
      expect(r.y + r.height).toBeLessThanOrEqual(1400);
    }
    const corners = rs.map((r) => `${r.x === 0 ? "L" : "R"}${r.y === 0 ? "T" : "B"}`).sort();
    expect(corners).toEqual(["LB", "LT", "RB", "RT"]);
  });
});
