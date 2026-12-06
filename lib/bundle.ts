import { parseFacePayload } from "./qr-payload";

/**
 * Step 2 core logic (SPEC.md section 5, steps 3-4 and 7): turn the QR read from
 * every physical face of one scanned PDF into per-student bundles, and report
 * every irregularity with a human-readable reason. Pure: no image work here.
 */

export interface ScannedFace {
  /** 0-based physical page index in the scanned PDF. */
  pageIndex: number;
  /** Raw QR text, or null when no QR was found on the face. */
  qrText: string | null;
  /** Share of dark pixels on the face, 0..1. Shown for faces without a QR. */
  inkRatio?: number;
}

export type Severity = "review" | "info";

export interface Issue {
  code:
    | "missing_faces"
    | "duplicate_face"
    | "reordered"
    | "total_mismatch"
    | "foreign_exam"
    | "unparseable_qr"
    | "face_before_first_cover";
  severity: Severity;
  reason: string;
  pageIndices: number[];
}

export interface Bundle {
  /** 1-based position in the scan. */
  index: number;
  coverPageIndex: number;
  totalFaces: number;
  /** Page indices sorted by face number (first copy of a duplicate wins). */
  orderedPageIndices: number[];
  /** Face number -> every page index that carried it. */
  facePages: Record<number, number[]>;
  issues: Issue[];
  status: "ready" | "needs_review";
}

export interface GroupResult {
  examCode: string | null;
  bundles: Bundle[];
  blankFaces: { pageIndex: number; inkRatio?: number }[];
  /** Problems that belong to no bundle (foreign sheets, unreadable QR, stray faces). */
  issues: Issue[];
}

const page = (i: number) => `p.${i + 1}`;
const pages = (xs: number[]) => xs.map(page).join(", ");

export function groupFaces(faces: ScannedFace[], expectedExamCode?: string): GroupResult {
  const issues: Issue[] = [];
  const blankFaces: GroupResult["blankFaces"] = [];
  const parsed: { pageIndex: number; examCode: string; face: number; totalFaces: number }[] = [];

  for (const f of faces) {
    if (f.qrText === null) {
      blankFaces.push({ pageIndex: f.pageIndex, inkRatio: f.inkRatio });
      continue;
    }
    const r = parseFacePayload(f.qrText);
    if (!r.ok) {
      issues.push({
        code: "unparseable_qr",
        severity: "review",
        reason: `QR on ${page(f.pageIndex)} is not a GradeRoute code (${r.reason})`,
        pageIndices: [f.pageIndex],
      });
      continue;
    }
    parsed.push({ pageIndex: f.pageIndex, ...r.value });
  }

  const examCode = expectedExamCode ?? majorityExamCode(parsed);
  const own = parsed.filter((p) => {
    if (p.examCode === examCode) return true;
    issues.push({
      code: "foreign_exam",
      severity: "review",
      reason: `${page(p.pageIndex)} belongs to a different exam (${p.examCode}, expected ${examCode})`,
      pageIndices: [p.pageIndex],
    });
    return false;
  });

  // A cover (face 1) starts a new bundle; every other face joins the current one.
  const groups: (typeof own)[] = [];
  const stray: number[] = [];
  for (const p of own) {
    if (p.face === 1) groups.push([p]);
    else if (groups.length > 0) groups[groups.length - 1].push(p);
    else stray.push(p.pageIndex);
  }
  if (stray.length > 0) {
    issues.push({
      code: "face_before_first_cover",
      severity: "review",
      reason: `${pages(stray)} came before any cover page, so they belong to no student`,
      pageIndices: stray,
    });
  }

  const bundles = groups.map((g, i) => checkBundle(i + 1, g));
  return { examCode, bundles, blankFaces, issues };
}

function checkBundle(
  index: number,
  faces: { pageIndex: number; face: number; totalFaces: number }[],
): Bundle {
  const cover = faces[0];
  const totalFaces = cover.totalFaces;
  const issues: Issue[] = [];

  const mismatched = faces.filter((f) => f.totalFaces !== totalFaces);
  if (mismatched.length > 0) {
    issues.push({
      code: "total_mismatch",
      severity: "review",
      reason: `${pages(mismatched.map((f) => f.pageIndex))} say a different total than the cover (${totalFaces} faces)`,
      pageIndices: mismatched.map((f) => f.pageIndex),
    });
  }

  const facePages: Record<number, number[]> = {};
  for (const f of faces) (facePages[f.face] ??= []).push(f.pageIndex);

  const missing: number[] = [];
  for (let n = 2; n <= totalFaces; n++) if (!facePages[n]) missing.push(n);
  if (missing.length > 0) {
    issues.push({
      code: "missing_faces",
      severity: "review",
      reason: `face ${missing.join(", ")} of ${totalFaces} not found`,
      pageIndices: [],
    });
  }

  const dupFaces = Object.entries(facePages).filter(([, idx]) => idx.length > 1);
  for (const [face, idx] of dupFaces) {
    issues.push({
      code: "duplicate_face",
      severity: "review",
      reason:
        `face ${face} scanned ${idx.length} times (${pages(idx)})` +
        (dupFaces.length > 1 ? "; several faces repeat, so another student's sheets may be here without their cover" : ""),
      pageIndices: idx,
    });
  }

  const order = faces.map((f) => f.face);
  const sorted = [...order].sort((a, b) => a - b);
  if (order.some((f, i) => f !== sorted[i])) {
    issues.push({
      code: "reordered",
      severity: "info",
      reason: `faces were scanned as ${order.join(", ")}; reordered by face number`,
      pageIndices: faces.map((f) => f.pageIndex),
    });
  }

  const orderedPageIndices = Object.keys(facePages)
    .map(Number)
    .sort((a, b) => a - b)
    .map((n) => facePages[n][0]);

  return {
    index,
    coverPageIndex: cover.pageIndex,
    totalFaces,
    orderedPageIndices,
    facePages,
    issues,
    status: issues.some((i) => i.severity === "review") ? "needs_review" : "ready",
  };
}

function majorityExamCode(parsed: { examCode: string }[]): string | null {
  const counts = new Map<string, number>();
  for (const p of parsed) counts.set(p.examCode, (counts.get(p.examCode) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [code, n] of counts) {
    if (n > bestCount) {
      best = code;
      bestCount = n;
    }
  }
  return best;
}
