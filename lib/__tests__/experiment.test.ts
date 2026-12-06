import { describe, expect, it } from "vitest";
import { groupFaces } from "../bundle";
import { coverMarks, experimentPlan, scoreA, scoreB } from "../experiment";
import type { OmrResult } from "../omr/measure";
import { buildReview } from "../review";
import { missingStudents } from "../roster";

const plan = experimentPlan();
const roster = plan.roster.map((s) => ({ ...s, school: "", grade: "", parentEmail: "", chatRoom: "" }));

/** Ideal reading of the planted stack: every QR read, bubbles measured as planned. */
function idealB() {
  const faces = plan.stack.map((p, pageIndex) => ({
    pageIndex,
    qrText: p.kind === "foreign" ? "GS|EFRGN|2|4" : `GS|EXPRM|${p.kind === "cover" ? 1 : p.face}|4`,
  }));
  const omr = new Map<number, OmrResult>();
  plan.stack.forEach((p, i) => {
    if (p.kind !== "cover") return;
    const s = plan.roster.find((r) => r.id === p.student)!;
    const fills = [0, 1, 2].map(() => Array(10).fill(0.01));
    for (const m of coverMarks(s)) fills[m.col][m.digit] = m.strength === "full" ? 0.9 : m.strength === "light" ? 0.35 : 0.08;
    omr.set(i, { ok: true, fills, orientation: "upright", marks: [], paperLuma: 250, inkLuma: 20, homography: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  });
  const grouped = groupFaces(faces);
  const items = buildReview(grouped, omr, roster, { fillThreshold: 0.15, margin: 0.15 });
  const missing = missingStudents(items.map((i) => i.readId), roster).map((s) => s.id);
  return scoreB(plan, grouped, items, missing);
}

describe("experiment plan", () => {
  it("has 20 students, 19 in the stack, one foreign page", () => {
    expect(plan.roster).toHaveLength(20);
    expect(plan.stack.filter((p) => p.kind === "cover")).toHaveLength(19);
    expect(plan.stack.filter((p) => p.kind === "foreign")).toHaveLength(1);
    expect(plan.stack).toHaveLength(19 * 4 - 1 + 1 + 1); // 105 minus one face, 106 plus one, + foreign
  });

  it("marks a double and an erased bubble only where planned", () => {
    expect(coverMarks(plan.roster[2])).toHaveLength(4); // 103 double
    expect(coverMarks(plan.roster[0])).toHaveLength(3);
  });
});

describe("scoring", () => {
  it("B on an ideal reading: nothing wrong passes, every anomaly caught", () => {
    const b = idealB();
    expect(b.wrongPassed).toEqual([]);
    expect(b.anomalies.filter((a) => !a.caught)).toEqual([]);
    // 103 (double), 105 (missing face), 106 (duplicate) need a person.
    expect(b.review).toBe(3);
    expect(b.autoCorrect).toBe(16); // 19 bundles minus the 3 under review
  });

  it("A (name only): twins and the foreign page go out wrong, page problems are missed", () => {
    const a = scoreA(plan);
    expect(a.wrongPassed.map((w) => w.student)).toEqual(["108", "111", "113"]);
    expect(a.anomalies.filter((x) => !x.caught).map((x) => x.anomaly.kind)).toEqual(["missing_face", "duplicate_face", "reordered", "foreign", "twin", "twin"]);
  });
});
