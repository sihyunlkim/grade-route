import { describe, expect, it } from "vitest";
import { A4, COVER, ORIGINAL_PAGE, alignmentMarkOrigins, omrBubbleCenter, originalPageQrOrigin } from "../layout";
import { generateExamCode } from "../exam-code";

describe("layout", () => {
  it("places cover marks 10 mm in from each corner", () => {
    const marks = alignmentMarkOrigins(A4.widthMm, A4.heightMm, COVER.alignmentMark);
    expect(marks).toEqual([
      { xMm: 10, yMm: 10 },
      { xMm: 192, yMm: 10 },
      { xMm: 10, yMm: 279 },
      { xMm: 192, yMm: 279 },
    ]);
  });

  it("puts OMR digit d at y = 74 + 8d", () => {
    expect(omrBubbleCenter(0, 0)).toEqual({ xMm: 30, yMm: 74 });
    expect(omrBubbleCenter(2, 9)).toEqual({ xMm: 60, yMm: 146 });
  });

  it("keeps the page QR 13 mm from the edges", () => {
    const { sizeMm } = ORIGINAL_PAGE.qr;
    expect(originalPageQrOrigin(210, 297, "bottom-right")).toEqual({ xMm: 210 - 13 - sizeMm, yMm: 297 - 13 - sizeMm });
    expect(originalPageQrOrigin(210, 297, "top-right")).toEqual({ xMm: 210 - 13 - sizeMm, yMm: 13 });
    expect(originalPageQrOrigin(210, 297, "bottom-left")).toEqual({ xMm: 13, yMm: 297 - 13 - sizeMm });
  });
});

describe("generateExamCode", () => {
  it("is E + 4 characters from the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) expect(generateExamCode()).toMatch(/^E[2-9A-HJKMNP-Z]{4}$/);
  });

  it("is deterministic given a random source", () => {
    expect(generateExamCode(() => 0)).toBe("E2222");
  });
});
