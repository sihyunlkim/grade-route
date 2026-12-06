import { describe, expect, it } from "vitest";
import { groupFaces } from "../bundle";
import type { OmrResult } from "../omr/measure";
import { buildReview } from "../review";
import { missingFaceNumbers, reviewText } from "../review-text";
import { parseRoster } from "../roster";

const roster = parseRoster("101,가짜A,a@example.com,방A\n102,가짜B,b@example.com,방B").students;
const T = { fillThreshold: 0.15, margin: 0.15 };

/** fills[col][digit]; each column picks `digits[col]` at 0.9, or two digits when given as [d1, d2]. */
function omr(cols: (number | [number, number] | null)[]): OmrResult {
  return {
    ok: true,
    fills: cols.map((c) =>
      Array.from({ length: 10 }, (_, d) => (c === null ? 0.02 : Array.isArray(c) ? (c.includes(d) ? 0.8 : 0.02) : d === c ? 0.9 : 0.02)),
    ),
    orientation: "upright",
    marks: [],
    paperLuma: 250,
    inkLuma: 20,
    homography: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  };
}

const faces = (qr: string[]) => qr.map((qrText, pageIndex) => ({ pageIndex, qrText }));

describe("reviewText", () => {
  it("says nothing for a clean bundle", () => {
    const g = groupFaces(faces(["GS|E2222|1|2", "GS|E2222|2|2"]));
    const items = buildReview(g, new Map([[0, omr([1, 0, 1])]]), roster, T);
    expect(reviewText(items[0], items, roster, T)).toEqual({ problems: [], hint: expect.any(String), flaggedColumns: [] });
  });

  it("names the ambiguous and the empty column", () => {
    const g = groupFaces(faces(["GS|E2222|1|2", "GS|E2222|2|2"]));
    const items = buildReview(g, new Map([[0, omr([1, [0, 2], null])]]), roster, T);
    const t = reviewText(items[0], items, roster, T);
    expect(t.problems).toEqual(["십의 자리에 두 칸이 비슷하게 칠해져 있어요", "일의 자리가 너무 연하거나 비어 있어요"]);
    expect(t.flaggedColumns).toEqual([1, 2]);
  });

  it("reports missing and doubled faces", () => {
    const g = groupFaces(faces(["GS|E2222|1|4", "GS|E2222|2|4", "GS|E2222|2|4", "GS|E2222|4|4"]));
    const items = buildReview(g, new Map([[0, omr([1, 0, 1])]]), roster, T);
    expect(missingFaceNumbers(items[0])).toEqual([3]);
    const t = reviewText(items[0], items, roster, T);
    expect(t.problems).toEqual(["3면이 없어요", "2면이 두 번 스캔됐어요"]);
    expect(t.hint).toContain("다시 스캔");
  });

  it("reports an ID not in the roster and one read twice", () => {
    const g = groupFaces(faces(["GS|E2222|1|1", "GS|E2222|1|1", "GS|E2222|1|1"]));
    const items = buildReview(g, new Map([[0, omr([1, 0, 4])], [1, omr([1, 0, 2])], [2, omr([1, 0, 2])]]), roster, T);
    expect(reviewText(items[0], items, roster, T).problems).toEqual(["번호 104는 명단에 없어요"]);
    expect(reviewText(items[1], items, roster, T).problems).toEqual(["번호 102가 다른 묶음에도 있어요"]);
  });

  it("reports a copy with no cover", () => {
    const g = groupFaces(faces(["GS|E2222|001|1|2", "GS|E2222|001|2|2", "GS|E2222|002|2|2"]));
    const items = buildReview(g, new Map([[0, omr([1, 0, 1])]]), roster, T);
    const noCover = items.find((i) => i.bundle.coverPageIndex === null)!;
    expect(reviewText(noCover, items, roster, T).problems[0]).toBe("표지가 없는 사본이에요");
  });
});
