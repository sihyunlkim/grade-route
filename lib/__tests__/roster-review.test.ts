import { describe, expect, it } from "vitest";
import { groupFaces } from "../bundle";
import type { OmrResult } from "../omr/measure";
import { buildReview, canExport, resolveStudent } from "../review";
import { missingStudents, parseRoster, rosterIssues, rosterToCsv, studentErrors, studentLabel } from "../roster";

const CSV = `번호,이름,학부모 이메일,카톡방 이름
101,김민준,p1@example.com,김민준 영어
102,김민준,p2@example.com,김민준(B) 영어
103,이서연,p3@example.com,이서연 영어`;

const roster = parseRoster(CSV).students;

describe("parseRoster", () => {
  it("reads the SPEC format with a header", () => {
    const r = parseRoster(CSV);
    expect(r.errors).toEqual([]);
    expect(r.students[1]).toEqual({ id: "102", name: "김민준", school: "", grade: "", parentEmail: "p2@example.com", chatRoom: "김민준(B) 영어" });
  });

  it("reads columns by header name, in any order", () => {
    const r = parseRoster("이름,학년,번호,학교,학부모 이메일\n김민준,3,101,가짜중,a@example.com");
    expect(r.students[0]).toMatchObject({ id: "101", name: "김민준", grade: "3", school: "가짜중", parentEmail: "a@example.com", chatRoom: "" });
  });

  it("handles quoted fields and round-trips through CSV", () => {
    const students = [{ id: "101", name: "김민준", school: "가짜중", grade: "2", parentEmail: "a@example.com", chatRoom: '김민준, 영어 "A"' }];
    expect(parseRoster(rosterToCsv(students)).students).toEqual(students);
  });

  it("needs id and name headers", () => {
    expect(parseRoster("학교,학년\n가짜중,2").errors).toHaveLength(1);
  });

  it("validates rows", () => {
    const a = { id: "101", name: "", school: "", grade: "", parentEmail: "nope", chatRoom: "" };
    const b = { ...a, name: "B", parentEmail: "" };
    expect(studentErrors(a, [a, b])).toHaveLength(3);
    expect(studentErrors({ ...b, id: "1O2" }, [b])).toHaveLength(1);
  });

  it("labels same-name students with school and grade", () => {
    const x = { id: "101", name: "김민준", school: "가짜중", grade: "2", parentEmail: "", chatRoom: "" };
    const y = { ...x, id: "102", school: "나무중", grade: "3" };
    const z = { ...x, id: "103", name: "이서연" };
    expect(studentLabel(x, [x, y, z])).toBe("101 김민준 (가짜중 2학년)");
    expect(studentLabel(z, [x, y, z])).toBe("103 이서연");
  });

  it("reports bad and duplicate IDs", () => {
    const r = parseRoster("101,A\n1O2,B\n101,C");
    expect(r.students).toHaveLength(1);
    expect(r.errors).toHaveLength(2);
  });
});

describe("rosterIssues", () => {
  it("flags IDs not in the roster", () => {
    expect(rosterIssues([{ bundleIndex: 1, id: "199" }], roster).get(1)).toEqual(["student ID 199 is not in the roster"]);
  });

  it("flags ALL bundles that share an ID", () => {
    const m = rosterIssues([{ bundleIndex: 1, id: "101" }, { bundleIndex: 2, id: "102" }, { bundleIndex: 3, id: "101" }], roster);
    expect(m.get(1)?.[0]).toContain("2 bundles (#1, #3)");
    expect(m.get(3)?.[0]).toContain("2 bundles (#1, #3)");
    expect(m.has(2)).toBe(false);
  });

  it("lists missing students", () => {
    expect(missingStudents(["101", null], roster).map((s) => s.id)).toEqual(["102", "103"]);
  });
});

function omrFor(id: string): OmrResult {
  const fills = [...id].map((d) => Array.from({ length: 10 }, (_, i) => (i === Number(d) ? 0.9 : 0.05)));
  return { ok: true, fills, orientation: "upright", marks: [], paperLuma: 250, inkLuma: 20, homography: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
}

describe("buildReview", () => {
  const grouped = groupFaces(
    ["GS|E2222|1|2", "GS|E2222|2|2", "GS|E2222|1|2", "GS|E2222|2|2", "GS|E2222|1|2"].map((qrText, pageIndex) => ({ pageIndex, qrText })),
  );
  const T = { fillThreshold: 0.5, margin: 0.2 };

  it("passes clean bundles and holds the rest for a human", () => {
    const omr = new Map<number, OmrResult>([
      [0, omrFor("101")],
      [2, omrFor("102")],
      [4, { ok: false, reason: "alignment mark not found (top-left)" }],
    ]);
    const items = buildReview(grouped, omr, roster, T);
    expect(items.map((i) => i.status)).toEqual(["ready", "ready", "needs_review"]);
    // Bundle 3 also misses face 2.
    expect(items[2].reasons.map((r) => r.source).sort()).toEqual(["faces", "omr"]);
    expect(resolveStudent(items[0], undefined)).toBe("101");
    expect(canExport(items[2], undefined)).toBe(false);
    expect(canExport(items[2], "103")).toBe(true);
  });

  it("holds every bundle while thresholds are unset", () => {
    const omr = new Map<number, OmrResult>([[0, omrFor("101")], [2, omrFor("102")], [4, omrFor("103")]]);
    expect(buildReview(grouped, omr, roster, null).every((i) => i.status === "needs_review")).toBe(true);
  });

  it("does not pick between two bundles with the same ID", () => {
    const omr = new Map<number, OmrResult>([[0, omrFor("101")], [2, omrFor("101")], [4, omrFor("103")]]);
    const items = buildReview(grouped, omr, roster, T);
    expect(items[0].status).toBe("needs_review");
    expect(items[1].status).toBe("needs_review");
    expect(resolveStudent(items[0], undefined)).toBeNull();
  });
});
