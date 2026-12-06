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

/** A bundle left out of this export, with the reason shown on screen. */
export interface HeldBundle {
  bundleIndex: number;
  reason: string;
}

export type ExportPlan =
  | { ok: true; exports: StudentExport[]; held: HeldBundle[] }
  | { ok: false; reasons: string[] };

/**
 * Decides what goes into each student's PDF. Bundles with exactly one
 * student (from the OMR or picked by a person) are exported; every other
 * bundle is held back with a reason: no student yet, a student claimed by
 * more than one bundle (all of them are held, none is picked), or a student
 * not in the roster. Held bundles never leave, so the gate from DECISIONS.md
 * is enforced here and not only in the UI. Refuses outright only when nothing
 * can be named (empty exam name).
 */
export function planExports(
  items: ReviewItem[],
  choices: Record<number, string | undefined>,
  roster: Student[],
  faces: FacePosition[],
  opts: { examName: string; includeCover: boolean; qrCorner: QrCorner },
): ExportPlan {
  if (!opts.examName.trim()) return { ok: false, reasons: ["exam name is empty"] };
  const held: HeldBundle[] = [];
  const byId = new Map<string, number[]>();
  for (const it of items) {
    const id = resolveStudent(it, choices[it.bundle.index]);
    if (!id) held.push({ bundleIndex: it.bundle.index, reason: "no student chosen yet" });
    else byId.set(id, [...(byId.get(id) ?? []), it.bundle.index]);
  }
  const ready = new Set<number>();
  for (const [id, bs] of byId) {
    if (bs.length > 1) for (const b of bs) held.push({ bundleIndex: b, reason: `student ${id} is also assigned to bundle ${bs.filter((x) => x !== b).map((x) => `#${x}`).join(", ")}` });
    else if (!roster.some((s) => s.id === id)) held.push({ bundleIndex: bs[0], reason: `student ${id} is not in the roster` });
    else ready.add(bs[0]);
  }
  held.sort((a, b) => a.bundleIndex - b.bundleIndex);

  const exports = items.filter((it) => ready.has(it.bundle.index)).map((it) => {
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
  return { ok: true, exports, held };
}
