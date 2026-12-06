import { describe, expect, it } from "vitest";
import { ScannedFace, groupFaces } from "../bundle";

/** Builds scanned faces from a compact script: "1/4" = face 1 of 4, "-" = blank, "X:<text>" = raw QR. */
function scan(script: string, code = "E2222"): ScannedFace[] {
  return script.split(" ").map((tok, pageIndex) => {
    if (tok === "-") return { pageIndex, qrText: null, inkRatio: 0.001 };
    if (tok.startsWith("X:")) return { pageIndex, qrText: tok.slice(2) };
    const [faceCode, face] = tok.includes(":") ? tok.split(":") : [code, tok];
    const [n, total] = face.split("/");
    return { pageIndex, qrText: `GS|${faceCode}|${n}|${total}` };
  });
}

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe("groupFaces", () => {
  it("splits at each cover and passes clean bundles", () => {
    const r = groupFaces(scan("1/3 2/3 3/3 1/3 2/3 3/3"));
    expect(r.examCode).toBe("E2222");
    expect(r.bundles).toHaveLength(2);
    expect(r.bundles.map((b) => b.status)).toEqual(["ready", "ready"]);
    expect(r.bundles[1].orderedPageIndices).toEqual([3, 4, 5]);
    expect(r.issues).toEqual([]);
  });

  it("skips duplex blanks and keeps their ink ratio", () => {
    const r = groupFaces(scan("1/3 - 2/3 3/3 1/3 - 2/3 3/3"));
    expect(r.bundles.map((b) => b.status)).toEqual(["ready", "ready"]);
    expect(r.blankFaces).toEqual([
      { pageIndex: 1, inkRatio: 0.001 },
      { pageIndex: 5, inkRatio: 0.001 },
    ]);
  });

  it("reports a missing face", () => {
    const b = groupFaces(scan("1/4 2/4 4/4")).bundles[0];
    expect(b.status).toBe("needs_review");
    expect(b.issues[0]).toMatchObject({ code: "missing_faces", reason: "face 3 of 4 not found" });
  });

  it("reports a face scanned twice", () => {
    const b = groupFaces(scan("1/3 2/3 2/3 3/3")).bundles[0];
    expect(codes(b.issues)).toEqual(["duplicate_face"]);
    expect(b.issues[0].pageIndices).toEqual([1, 2]);
    expect(b.orderedPageIndices).toEqual([0, 1, 3]);
  });

  it("hints at a lost cover when several faces repeat", () => {
    // Second student's cover is missing: their faces 2,3 land in the first bundle.
    const b = groupFaces(scan("1/3 2/3 3/3 2/3 3/3")).bundles[0];
    expect(codes(b.issues)).toEqual(["duplicate_face", "duplicate_face", "reordered"]);
    expect(b.issues[0].reason).toContain("without their cover");
  });

  it("reorders shuffled faces without asking for review", () => {
    const b = groupFaces(scan("1/4 3/4 2/4 4/4")).bundles[0];
    expect(b.status).toBe("ready");
    expect(codes(b.issues)).toEqual(["reordered"]);
    expect(b.orderedPageIndices).toEqual([0, 2, 1, 3]);
  });

  it("flags and excludes a sheet from another exam", () => {
    const r = groupFaces(scan("1/3 2/3 EZZZZ:2/2 3/3"));
    expect(r.bundles[0].status).toBe("ready");
    expect(r.issues).toMatchObject([{ code: "foreign_exam", pageIndices: [2] }]);
  });

  it("uses the expected exam code when given", () => {
    const r = groupFaces(scan("EZZZZ:1/2 EZZZZ:2/2 1/2"), "E2222");
    expect(r.bundles).toHaveLength(1);
    expect(codes(r.issues)).toEqual(["foreign_exam", "foreign_exam"]);
  });

  it("flags faces that come before the first cover", () => {
    const r = groupFaces(scan("2/3 3/3 1/3 2/3 3/3"));
    expect(r.bundles).toHaveLength(1);
    expect(r.issues).toMatchObject([{ code: "face_before_first_cover", pageIndices: [0, 1] }]);
  });

  it("flags QR codes that are not ours", () => {
    const r = groupFaces(scan("1/2 X:https://example.com 2/2"));
    expect(r.issues).toMatchObject([{ code: "unparseable_qr", pageIndices: [1] }]);
    expect(r.bundles[0].status).toBe("ready");
  });

  it("flags a face whose total disagrees with its cover", () => {
    const b = groupFaces(scan("1/3 2/3 3/4")).bundles[0];
    expect(codes(b.issues)).toEqual(["total_mismatch"]);
  });

  it("handles an empty scan", () => {
    expect(groupFaces([])).toEqual({ examCode: null, bundles: [], blankFaces: [], issues: [] });
  });
});
