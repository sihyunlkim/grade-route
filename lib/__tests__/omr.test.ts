import { describe, expect, it } from "vitest";
import { applyHomography, fitHomography } from "../omr/homography";
import { decideId } from "../omr/decide";
import { otsuThreshold, findMark } from "../omr/marks";

const T = { fillThreshold: 0.5, margin: 0.2 };

/** fills for ID "abc" with optional overrides: [column, digit, value]. */
function fills(id: string, overrides: [number, number, number][] = []): number[][] {
  const f: number[][] = [...id].map((d) => Array.from({ length: 10 }, (_, i) => (i === Number(d) ? 0.9 : 0.05)));
  for (const [c, d, v] of overrides) f[c][d] = v;
  return f;
}

describe("homography", () => {
  it("recovers a known perspective mapping", () => {
    const h = [1.1, 0.05, 12, -0.03, 0.98, 30, 0.0002, 0.0001, 1];
    const map = (p: { x: number; y: number }) => {
      const w = h[6] * p.x + h[7] * p.y + 1;
      return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
    };
    const src = [{ x: 14, y: 14 }, { x: 196, y: 14 }, { x: 14, y: 283 }, { x: 196, y: 283 }];
    const fitted = fitHomography(src, src.map(map));
    const p = applyHomography(fitted, { x: 60, y: 146 });
    const q = map({ x: 60, y: 146 });
    expect(p.x).toBeCloseTo(q.x, 6);
    expect(p.y).toBeCloseTo(q.y, 6);
  });

  it("rejects degenerate points", () => {
    const line = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
    expect(() => fitHomography(line, line)).toThrow();
  });
});

describe("decideId", () => {
  it("never decides while thresholds are unset", () => {
    const d = decideId(fills("107"), null);
    expect(d.status).toBe("needs_review");
    expect(d.reasons[0]).toContain("not set");
  });

  it("reads a clean ID", () => {
    expect(decideId(fills("107"), T)).toMatchObject({ status: "ok", id: "107" });
  });

  it("rule 1: blank or too light column", () => {
    const d = decideId(fills("107", [[1, 0, 0.3]]), T);
    expect(d.status).toBe("needs_review");
    expect(d.reasons).toEqual([expect.stringContaining("tens column: no bubble filled enough")]);
  });

  it("rule 2: two similar bubbles are never auto-picked", () => {
    const d = decideId(fills("107", [[2, 1, 0.8]]), T);
    expect(d.status).toBe("needs_review");
    expect(d.reasons).toEqual([expect.stringContaining("ones column: two bubbles similarly dark")]);
    expect(d).not.toHaveProperty("id");
  });

  it("an erasure smudge far below the real mark passes", () => {
    expect(decideId(fills("107", [[0, 3, 0.4]]), T)).toMatchObject({ status: "ok", id: "107" });
  });

  it("reports every failing column", () => {
    const d = decideId(fills("107", [[0, 1, 0.1], [2, 3, 0.85]]), T);
    expect(d.reasons).toHaveLength(2);
  });
});

describe("mark finding", () => {
  function page(w: number, h: number) {
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    const box = (x0: number, y0: number, s: number, hollow = false) => {
      for (let y = y0; y < y0 + s; y++)
        for (let x = x0; x < x0 + s; x++) {
          const edge = x - x0 < 2 || y - y0 < 2 || x0 + s - x <= 2 || y0 + s - y <= 2;
          if (!hollow || edge) data.set([0, 0, 0], (y * w + x) * 4);
        }
    };
    return { img: { data, width: w, height: h }, box };
  }

  it("finds the solid square and ignores a hollow ring of the same size", () => {
    const { img, box } = page(200, 200);
    box(20, 20, 30, true);
    box(120, 120, 30);
    const t = otsuThreshold(img);
    const m = findMark(img, { x: 0, y: 0, width: 200, height: 200 }, 30, t);
    expect(m?.center.x).toBeCloseTo(134.5);
    expect(m?.center.y).toBeCloseTo(134.5);
  });

  it("returns null when nothing fits", () => {
    const { img, box } = page(100, 100);
    box(10, 10, 5);
    expect(findMark(img, { x: 0, y: 0, width: 100, height: 100 }, 30, otsuThreshold(img))).toBeNull();
  });
});
