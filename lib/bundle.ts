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
    | "face_before_first_cover"
    | "no_cover"
    | "copies_mixed"
    | "mixed_qr_format";
  severity: Severity;
  reason: string;
  pageIndices: number[];
}

export interface Bundle {
  /** 1-based position in the scan. */
  index: number;
  /** Copy number from the QR (numbered-copies option), else undefined. */
  copy?: number;
  /** Null only for a numbered copy whose cover was not found. */
  coverPageIndex: number | null;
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
  const parsed: ParsedFace[] = [];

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

  if (own.some((p) => p.copy !== undefined)) return groupByCopy(own, examCode, blankFaces, issues);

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

interface ParsedFace {
  pageIndex: number;
  examCode: string;
  copy?: number;
  face: number;
  totalFaces: number;
}

/**
 * Numbered copies: every face carries its copy number, so bundles are formed
 * by copy, not by where the covers happen to be in the scan.
 */
function groupByCopy(own: ParsedFace[], examCode: string | null, blankFaces: GroupResult["blankFaces"], issues: Issue[]): GroupResult {
  const unnumbered = own.filter((p) => p.copy === undefined);
  if (unnumbered.length > 0) {
    issues.push({
      code: "mixed_qr_format",
      severity: "review",
      reason: `${pages(unnumbered.map((p) => p.pageIndex))} have no copy number while the rest of the scan does`,
      pageIndices: unnumbered.map((p) => p.pageIndex),
    });
  }
  const byCopy = new Map<number, ParsedFace[]>();
  for (const p of own) if (p.copy !== undefined) byCopy.set(p.copy, [...(byCopy.get(p.copy) ?? []), p]);

  const bundles = [...byCopy.entries()]
    .sort(([, a], [, b]) => a[0].pageIndex - b[0].pageIndex)
    .map(([copy, faces], i) => {
      const b = checkBundle(i + 1, faces, copy);
      const idx = faces.map((f) => f.pageIndex);
      // Contiguous in the scan apart from blank faces?
      const blanks = new Set(blankFaces.map((f) => f.pageIndex));
      let mixed = false;
      for (let p = Math.min(...idx); p <= Math.max(...idx); p++) if (!idx.includes(p) && !blanks.has(p)) mixed = true;
      if (mixed) {
        b.issues.push({
          code: "copies_mixed",
          severity: "info",
          reason: `copy ${copy}'s sheets were mixed with other sheets in the scan (${pages(idx)}); regrouped by copy number`,
          pageIndices: idx,
        });
      }
      return b;
    });
  return { examCode, bundles, blankFaces, issues };
}

function checkBundle(index: number, faces: ParsedFace[], copy?: number): Bundle {
  const cover = faces.find((f) => f.face === 1) ?? null;
  const totalFaces = cover?.totalFaces ?? mostCommon(faces.map((f) => f.totalFaces));
  const issues: Issue[] = [];

  if (!cover) {
    issues.push({
      code: "no_cover",
      severity: "review",
      reason: `copy ${copy} has no cover, so its student cannot be read (${pages(faces.map((f) => f.pageIndex))} found)`,
      pageIndices: faces.map((f) => f.pageIndex),
    });
  }

  const mismatched = faces.filter((f) => f.totalFaces !== totalFaces);
  if (mismatched.length > 0) {
    issues.push({
      code: "total_mismatch",
      severity: "review",
      reason: `${pages(mismatched.map((f) => f.pageIndex))} say a different total than the ${cover ? "cover" : "other faces"} (${totalFaces} faces)`,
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
        (dupFaces.length > 1 && copy === undefined ? "; several faces repeat, so another student's sheets may be here without their cover" : ""),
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
    copy,
    coverPageIndex: cover?.pageIndex ?? null,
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

function mostCommon(xs: number[]): number {
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}
