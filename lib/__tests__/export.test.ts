import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { groupFaces } from "../bundle";
import { FacePosition, planExports } from "../export-plan";
import type { OmrResult } from "../omr/measure";
import { buildReview } from "../review";
import { parseRoster } from "../roster";
import { faceOrientation } from "../scan/orientation";
import { buildStudentPdf, studentPdfFileName } from "../student-pdf";

const size = { width: 1000, height: 1400 };

describe("faceOrientation", () => {
  it("upright when the QR is where it was printed", () => {
    expect(faceOrientation({ x: 900, y: 1300 }, size, "bottom-right")).toBe("upright");
    expect(faceOrientation({ x: 900, y: 100 }, size, "cover")).toBe("upright");
  });
  it("upside down when the QR is in the opposite corner", () => {
    expect(faceOrientation({ x: 100, y: 100 }, size, "bottom-right")).toBe("upside-down");
    expect(faceOrientation({ x: 100, y: 1300 }, size, "cover")).toBe("upside-down");
  });
  it("unknown otherwise", () => {
    expect(faceOrientation({ x: 900, y: 100 }, size, "bottom-right")).toBe("unknown");
  });
});

describe("studentPdfFileName", () => {
  it("follows <번호>_<이름>_<시험 이름>.pdf", () => {
    expect(studentPdfFileName("102", "김민준", "FAKE 12월 영어")).toBe("102_김민준_FAKE 12월 영어.pdf");
  });
  it("strips characters that break file systems", () => {
    expect(studentPdfFileName("101", 'a/b:c*?"<>|', "x\\y")).toBe("101_abc_xy.pdf");
  });
});

describe("buildStudentPdf", () => {
  it("copies the chosen pages in order and turns flipped ones", async () => {
    const src = await PDFDocument.create();
    for (let i = 0; i < 4; i++) src.addPage([100 + i, 200]);
    const bytes = await buildStudentPdf(await src.save(), [
      { pageIndex: 2, rotate180: false },
      { pageIndex: 0, rotate180: true },
    ], "t");
    const out = await PDFDocument.load(bytes);
    expect(out.getPages().map((p) => p.getWidth())).toEqual([102, 100]);
    expect(out.getPage(1).getRotation().angle).toBe(180);
  });
});

describe("planExports", () => {
  const roster = parseRoster("101,김민준,a@example.com,방A\n102,김민준,b@example.com,방B").students;
  const grouped = groupFaces(["GS|E2222|1|2", "GS|E2222|2|2", "GS|E2222|1|2", "GS|E2222|2|2"].map((qrText, pageIndex) => ({ pageIndex, qrText })));
  const omr = (id: string): OmrResult => ({
    ok: true,
    fills: [...id].map((d) => Array.from({ length: 10 }, (_, i) => (i === Number(d) ? 0.9 : 0.05))),
    orientation: "upright",
    marks: [],
    paperLuma: 250,
    inkLuma: 20,
    homography: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  });
  const faces: FacePosition[] = [
    { pageIndex: 0, qrCenter: { x: 900, y: 100 }, ...size },
    { pageIndex: 1, qrCenter: { x: 900, y: 1300 }, ...size },
    { pageIndex: 2, qrCenter: { x: 100, y: 1300 }, ...size }, // cover upside down
    { pageIndex: 3, qrCenter: { x: 100, y: 100 }, ...size }, // page upside down
  ];
  const opts = { examName: "FAKE", includeCover: true, qrCorner: "bottom-right" as const };
  const T = { fillThreshold: 0.5, margin: 0.2 };
  const items = buildReview(grouped, new Map([[0, omr("101")], [2, omr("102")]]), roster, T);

  it("plans one PDF per student with upright pages", () => {
    const plan = planExports(items, {}, roster, faces, opts);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.exports.map((e) => e.fileName)).toEqual(["101_김민준_FAKE.pdf", "102_김민준_FAKE.pdf"]);
    expect(plan.exports[1].pages).toEqual([
      { pageIndex: 2, rotate180: true },
      { pageIndex: 3, rotate180: true },
    ]);
  });

  it("can leave the cover out", () => {
    const plan = planExports(items, {}, roster, faces, { ...opts, includeCover: false });
    expect(plan.ok && plan.exports[0].pages.map((p) => p.pageIndex)).toEqual([1]);
  });

  it("exports ready bundles and holds the one with no student", () => {
    const held = buildReview(grouped, new Map([[0, omr("101")], [2, omr("102")]]), roster, null);
    const plan = planExports(held, { 2: "102" }, roster, faces, opts);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.exports.map((e) => e.student.id)).toEqual(["102"]);
    expect(plan.held).toEqual([{ bundleIndex: 1, reason: "no student chosen yet" }]);
    const all = planExports(held, { 1: "101", 2: "102" }, roster, faces, opts);
    expect(all.ok && all.held).toEqual([]);
  });

  it("holds every bundle of a student assigned twice, picks none", () => {
    const plan = planExports(items, { 2: "101" }, roster, faces, opts);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.exports).toEqual([]);
    expect(plan.held.map((h) => h.bundleIndex)).toEqual([1, 2]);
    expect(plan.held[0].reason).toContain("student 101 is also assigned to bundle #2");
  });

  it("holds a student who is not in the roster", () => {
    const plan = planExports(items, { 2: "999" }, roster, faces, opts);
    expect(plan.ok && plan.held).toEqual([{ bundleIndex: 2, reason: "student 999 is not in the roster" }]);
    expect(plan.ok && plan.exports.map((e) => e.student.id)).toEqual(["101"]);
  });

  it("refuses with no exam name", () => {
    expect(planExports(items, {}, roster, faces, { ...opts, examName: " " })).toEqual({ ok: false, reasons: ["exam name is empty"] });
  });
});
