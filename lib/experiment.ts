/**
 * Validation experiment (SPEC.md section 8): the planted test stack, its
 * answer key, and the scoring of method B (this app) and method A (sorting
 * by the handwritten name only). Pure functions; the scripts do the I/O.
 * All students are fake.
 */
import type { GroupResult } from "./bundle";
import type { ReviewItem } from "./review";

export type CoverMark = "normal" | "light" | "double" | "erased";

export interface PlanStudent {
  id: string;
  name: string;
  mark: CoverMark;
}

/** What is physically on each page of the stack, in scan order. */
export type StackPage =
  | { kind: "cover"; student: string }
  | { kind: "face"; student: string; face: number }
  | { kind: "foreign"; face: number };

export type AnomalyKind = "light" | "double" | "erased" | "missing_face" | "duplicate_face" | "reordered" | "foreign" | "absent" | "twin";

export interface Anomaly {
  kind: AnomalyKind;
  student: string;
  /** Korean description for the instructions and the report. */
  label: string;
}

export interface ExperimentPlan {
  totalFaces: number;
  roster: PlanStudent[];
  stack: StackPage[];
  anomalies: Anomaly[];
}

const NAMES = [
  "가짜하늘", "가짜바다", "가짜노을", "가짜구름", "가짜새봄", "가짜여름", "가짜가을", "가짜겨울", "가짜별빛",
  "김민준", "김민준", "이서연", "이서연",
  "가짜달빛", "가짜이슬", "가짜숲길", "가짜들꽃", "가짜햇살", "가짜시내", "가짜단비",
];

/**
 * 20 fake students (101-120), exam of 4 faces (cover + 3 pages), single-sided.
 * Two pairs share a name (110/111 김민준, 112/113 이서연).
 */
export function experimentPlan(): ExperimentPlan {
  const totalFaces = 4;
  const marks: Record<string, CoverMark> = { "102": "light", "103": "double", "104": "erased" };
  const roster: PlanStudent[] = NAMES.map((name, i) => {
    const id = String(101 + i);
    return { id, name, mark: marks[id] ?? "normal" };
  });
  const anomalies: Anomaly[] = [
    { kind: "light", student: "102", label: "일의 자리를 아주 연하게 칠함" },
    { kind: "double", student: "103", label: "십의 자리에 맞는 칸과 다른 칸 두 개를 칠함" },
    { kind: "erased", student: "104", label: "일의 자리에 틀린 칸을 칠했다가 지우고 맞는 칸을 칠함" },
    { kind: "missing_face", student: "105", label: "3면을 빼고 스캔" },
    { kind: "duplicate_face", student: "106", label: "2면을 두 번 스캔" },
    { kind: "reordered", student: "107", label: "면 순서를 4, 2, 3으로 섞음" },
    { kind: "foreign", student: "108", label: "2면 뒤에 다른 시험지 한 장" },
    { kind: "twin", student: "111", label: "110과 이름이 같음 (김민준)" },
    { kind: "twin", student: "113", label: "112와 이름이 같음 (이서연)" },
    { kind: "absent", student: "120", label: "답안지 전체가 스캔에 없음" },
  ];

  const stack: StackPage[] = [];
  for (const s of roster) {
    if (s.id === "120") continue;
    let faces = [2, 3, 4];
    if (s.id === "105") faces = [2, 4];
    if (s.id === "106") faces = [2, 2, 3, 4];
    if (s.id === "107") faces = [4, 2, 3];
    stack.push({ kind: "cover", student: s.id });
    for (const f of faces) {
      stack.push({ kind: "face", student: s.id, face: f });
      if (s.id === "108" && f === 2) stack.push({ kind: "foreign", face: 2 });
    }
  }
  return { totalFaces, roster, stack, anomalies };
}

/** Bubbles to fill on a cover: [column (0 = hundreds), digit, strength]. */
export function coverMarks(s: PlanStudent): { col: number; digit: number; strength: "full" | "light" | "erased" }[] {
  const digits = [...s.id].map(Number);
  const out = digits.map((digit, col) => ({ col, digit, strength: "full" as "full" | "light" | "erased" }));
  if (s.mark === "light") out[2].strength = "light";
  if (s.mark === "double") out.push({ col: 1, digit: (digits[1] + 5) % 10, strength: "full" });
  if (s.mark === "erased") out.push({ col: 2, digit: (digits[2] + 3) % 10, strength: "erased" });
  return out;
}

const owner = (p: StackPage | undefined): string => (!p ? "?" : p.kind === "foreign" ? "FOREIGN" : p.student);

export interface MethodResult {
  /** Students whose PDF went out automatically to the wrong student or with someone else's page. */
  wrongPassed: { student: string; detail: string }[];
  /** Bundles a person has to look at before they can go out. */
  review: number;
  /** Planted anomalies, each caught (stopped or fixed) or missed. */
  anomalies: { anomaly: Anomaly; caught: boolean; how: string }[];
  /** Students whose sheets went out automatically, complete and correct. */
  autoCorrect: number;
}

/** Scores this app's output (method B) against the answer key. */
export function scoreB(plan: ExperimentPlan, grouped: GroupResult, items: ReviewItem[], missingIds: string[]): MethodResult {
  const wrongPassed: MethodResult["wrongPassed"] = [];
  let autoCorrect = 0;
  for (const it of items) {
    if (it.status !== "ready" || !it.readId) continue;
    const pages = it.bundle.orderedPageIndices.map((p) => plan.stack[p]);
    const foreignOwners = [...new Set(pages.map(owner).filter((o) => o !== it.readId))];
    const truth = owner(it.bundle.coverPageIndex === null ? undefined : plan.stack[it.bundle.coverPageIndex]);
    if (truth !== it.readId) wrongPassed.push({ student: truth, detail: `cover of ${truth} read as ${it.readId} and passed` });
    else if (foreignOwners.length) wrongPassed.push({ student: truth, detail: `pages of ${foreignOwners.join(", ")} inside ${truth}'s PDF` });
    else if (it.bundle.orderedPageIndices.length === plan.totalFaces) autoCorrect++;
  }

  const bundleOf = (id: string) => items.find((it) => it.bundle.coverPageIndex !== null && owner(plan.stack[it.bundle.coverPageIndex]) === id);
  const anomalies = plan.anomalies.map((a) => {
    const it = bundleOf(a.student);
    const has = (code: string) => Boolean(it?.bundle.issues.some((i) => i.code === code));
    switch (a.kind) {
      case "missing_face":
        return { anomaly: a, caught: has("missing_faces"), how: has("missing_faces") ? "확인 필요 (빠진 면)" : "놓침" };
      case "duplicate_face":
        return { anomaly: a, caught: has("duplicate_face"), how: has("duplicate_face") ? "확인 필요 (중복 스캔)" : "놓침" };
      case "reordered":
        return { anomaly: a, caught: has("reordered"), how: has("reordered") ? "면 번호로 자동 재정렬" : "놓침" };
      case "foreign": {
        const idx = plan.stack.findIndex((p) => p.kind === "foreign");
        const hit = grouped.issues.some((i) => i.code === "foreign_exam" && i.pageIndices.includes(idx));
        return { anomaly: a, caught: hit, how: hit ? "다른 시험지로 걸러짐 (어느 PDF에도 안 들어감)" : "놓침" };
      }
      case "absent": {
        const hit = missingIds.includes(a.student);
        return { anomaly: a, caught: hit, how: hit ? "누락 학생으로 표시" : "놓침" };
      }
      default: {
        // Cover cases and twins: caught = never sent to the wrong student.
        if (!it) return { anomaly: a, caught: false, how: "묶음을 찾지 못함" };
        if (it.status === "needs_review") return { anomaly: a, caught: true, how: "확인 필요 (사람이 선택)" };
        const ok = it.readId === a.student;
        return { anomaly: a, caught: ok, how: ok ? "번호를 맞게 읽음" : `잘못 읽음 (${it.readId})` };
      }
    }
  });
  return { wrongPassed, review: items.filter((it) => it.status === "needs_review").length, anomalies, autoCorrect };
}

/**
 * Method A, simulated from the answer key with these assumptions (written in
 * EXPERIMENT.md): the person reads the handwritten name on each cover and
 * matches it to the roster; every page until the next cover goes to that
 * student in scan order; with two students of the same name they take the
 * first one in the list; there are no page checks; the person does compare
 * the covers against the roster, so a student with no cover is noticed.
 */
export function scoreA(plan: ExperimentPlan): MethodResult {
  const byName = (name: string) => plan.roster.find((s) => s.name === name)!;
  const bundles: { cover: string; to: string; pages: StackPage[] }[] = [];
  for (const p of plan.stack) {
    if (p.kind === "cover") {
      const s = plan.roster.find((r) => r.id === p.student)!;
      bundles.push({ cover: s.id, to: byName(s.name).id, pages: [p] });
    } else bundles.at(-1)?.pages.push(p);
  }
  const wrongPassed: MethodResult["wrongPassed"] = [];
  let autoCorrect = 0;
  for (const b of bundles) {
    const others = [...new Set(b.pages.map(owner).filter((o) => o !== b.cover))];
    const faces = b.pages.filter((p) => p.kind === "face").map((p) => (p as { face: number }).face);
    if (b.to !== b.cover) wrongPassed.push({ student: b.cover, detail: `${b.cover}'s sheets sent to ${b.to} (same name)` });
    else if (others.length) wrongPassed.push({ student: b.cover, detail: `${others.join(", ")} page inside ${b.cover}'s PDF` });
    else if (faces.join() === "2,3,4") autoCorrect++;
  }
  const anomalies = plan.anomalies.map((a) => {
    if (a.kind === "absent") return { anomaly: a, caught: true, how: "명단과 비교해 알아챔 (가정)" };
    if (a.kind === "twin") {
      const b = bundles.find((x) => x.cover === a.student)!;
      return { anomaly: a, caught: b.to === b.cover, how: b.to === b.cover ? "맞게 보냄" : `${b.to}에게 잘못 보냄` };
    }
    if (a.kind === "light" || a.kind === "double" || a.kind === "erased") return { anomaly: a, caught: true, how: "이름을 보므로 영향 없음" };
    const how = { missing_face: "빠진 채로 보냄", duplicate_face: "같은 면 두 번 보냄", reordered: "섞인 순서로 보냄", foreign: "다른 시험지가 섞인 채 보냄" }[a.kind];
    return { anomaly: a, caught: false, how };
  });
  return { wrongPassed, review: 0, anomalies, autoCorrect };
}
