import { describe, expect, it } from "vitest";
import { ScannedFace, groupFaces } from "../bundle";

/** "3:1/4" = copy 3, face 1 of 4; "-" = blank; "1/4" = no copy number. */
function scan(script: string): ScannedFace[] {
  return script.split(" ").map((tok, pageIndex) => {
    if (tok === "-") return { pageIndex, qrText: null };
    if (!tok.includes(":")) {
      const [n, t] = tok.split("/");
      return { pageIndex, qrText: `GS|E2222|${n}|${t}` };
    }
    const [copy, ft] = tok.split(":");
    const [n, t] = ft.split("/");
    return { pageIndex, qrText: `GS|E2222|${copy}|${n}|${t}` };
  });
}
const codes = (xs: { code: string }[]) => xs.map((x) => x.code);

describe("groupFaces with numbered copies", () => {
  it("groups by copy number", () => {
    const r = groupFaces(scan("1:1/3 - 1:2/3 1:3/3 2:1/3 - 2:2/3 2:3/3"));
    expect(r.bundles.map((b) => [b.copy, b.status, b.orderedPageIndices])).toEqual([
      [1, "ready", [0, 2, 3]],
      [2, "ready", [4, 6, 7]],
    ]);
  });

  it("catches a lost cover exactly instead of merging into the previous student", () => {
    const r = groupFaces(scan("1:1/3 1:2/3 1:3/3 2:2/3 2:3/3"));
    expect(r.bundles).toHaveLength(2);
    expect(r.bundles[0].status).toBe("ready");
    expect(r.bundles[1]).toMatchObject({ copy: 2, coverPageIndex: null, status: "needs_review" });
    expect(codes(r.bundles[1].issues)).toEqual(["no_cover"]);
  });

  it("untangles sheets of two copies that got mixed", () => {
    const r = groupFaces(scan("1:1/3 2:1/3 1:2/3 2:2/3 2:3/3 1:3/3"));
    expect(r.bundles.map((b) => b.orderedPageIndices)).toEqual([[0, 2, 5], [1, 3, 4]]);
    expect(r.bundles.every((b) => b.status === "ready")).toBe(true);
    expect(codes(r.bundles[0].issues)).toEqual(["copies_mixed"]);
  });

  it("still reports missing and duplicate faces per copy", () => {
    const r = groupFaces(scan("1:1/4 1:2/4 1:2/4 1:4/4"));
    expect(codes(r.bundles[0].issues)).toEqual(["missing_faces", "duplicate_face"]);
    expect(r.bundles[0].issues[1].reason).not.toContain("without their cover");
  });

  it("flags faces without a copy number in a numbered scan", () => {
    const r = groupFaces(scan("1:1/2 1:2/2 1/2"));
    expect(codes(r.issues)).toEqual(["mixed_qr_format"]);
  });
});
