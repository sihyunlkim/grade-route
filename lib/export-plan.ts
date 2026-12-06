import type { QrCorner } from "./layout";
import { ReviewItem, resolveStudent } from "./review";
import type { Student } from "./roster";
import { Orientation, faceOrientation } from "./scan/orientation";
import { PageRef, studentPdfFileName } from "./student-pdf";

export interface FacePosition {
  pageIndex: number;
  qrCenter?: { x: number; y: number };
  width: number;
  height: number;
}

export interface StudentExport {
  bundleIndex: number;
  student: Student;
  fileName: string;
  pages: PageRef[];
  /** Pages whose orientation could not be told; left as scanned. */
  unknownOrientation: number[];
}

export type ExportPlan =
  | { ok: true; exports: StudentExport[] }
  | { ok: false; reasons: string[] };

/**
 * Decides what goes into each student's PDF. Refuses (with reasons) unless
 * every bundle has exactly one student and no student has two bundles: the
 * export gate from DECISIONS.md, enforced here and not only in the UI.
 */
export function planExports(
  items: ReviewItem[],
  choices: Record<number, string | undefined>,
  roster: Student[],
  faces: FacePosition[],
  opts: { examName: string; includeCover: boolean; qrCorner: QrCorner },
): ExportPlan {
  const reasons: string[] = [];
  const byId = new Map<string, number[]>();
  for (const it of items) {
    const id = resolveStudent(it, choices[it.bundle.index]);
    if (!id) reasons.push(`bundle #${it.bundle.index} has no student yet`);
    else byId.set(id, [...(byId.get(id) ?? []), it.bundle.index]);
  }
  for (const [id, bs] of byId) if (bs.length > 1) reasons.push(`student ${id} is assigned to bundles ${bs.map((b) => `#${b}`).join(", ")}`);
  for (const id of byId.keys()) if (!roster.some((s) => s.id === id)) reasons.push(`student ${id} is not in the roster`);
  if (!opts.examName.trim()) reasons.push("exam name is empty");
  if (reasons.length > 0) return { ok: false, reasons };

  const exports = items.map((it) => {
    const student = roster.find((s) => s.id === resolveStudent(it, choices[it.bundle.index]))!;
    const unknownOrientation: number[] = [];
    const pages = it.bundle.orderedPageIndices
      .filter((p) => opts.includeCover || p !== it.bundle.coverPageIndex)
      .map((pageIndex) => {
        const f = faces[pageIndex];
        let o: Orientation = "unknown";
        if (f?.qrCenter) o = faceOrientation(f.qrCenter, f, pageIndex === it.bundle.coverPageIndex ? "cover" : opts.qrCorner);
        if (o === "unknown") unknownOrientation.push(pageIndex);
        return { pageIndex, rotate180: o === "upside-down" };
      });
    return {
      bundleIndex: it.bundle.index,
      student,
      fileName: studentPdfFileName(student.id, student.name, opts.examName),
      pages,
      unknownOrientation,
    };
  });
  return { ok: true, exports };
}
