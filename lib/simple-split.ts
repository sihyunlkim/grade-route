import { PDFDocument } from "pdf-lib";
import type { Student } from "./roster";
import { studentPdfFileName } from "./student-pdf";

/**
 * "Simple split": for sheets that have neither our page QR nor our cover OMR.
 * The scan (a PDF or a stack of photos) is cut in scan order into chunks of N
 * pages. Nothing on the page is read, so nothing can be checked: one missing
 * page shifts every later chunk. The UI says so and shows the first page of
 * each chunk so a person can eyeball the cut before sending.
 */

export interface Chunk {
  /** 0-based chunk number. */
  index: number;
  /** 0-based page indices in the merged document, inclusive start, exclusive end. */
  start: number;
  end: number;
  /** True when the last chunk has fewer than N pages. */
  short: boolean;
}

export interface ChunkPlan {
  chunks: Chunk[];
  /** Pages in the short last chunk (0 when the total divides evenly). */
  remainder: number;
}

export function planChunks(totalPages: number, perStudent: number): ChunkPlan {
  if (!Number.isInteger(perStudent) || perStudent < 1) throw new Error("pages per student must be a whole number of at least 1");
  const chunks: Chunk[] = [];
  for (let start = 0, i = 0; start < totalPages; start += perStudent, i++) {
    const end = Math.min(start + perStudent, totalPages);
    chunks.push({ index: i, start, end, short: end - start < perStudent });
  }
  return { chunks, remainder: totalPages % perStudent };
}

/** File order for photos: IMG_2.jpg before IMG_10.jpg. */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "ko", { numeric: true, sensitivity: "base" });
}

/**
 * Name for chunk i. With names from the roster (in roster order), uses the same
 * `<번호>_<이름>_<시험>.pdf` pattern as the QR flow; otherwise `<시험>_01.pdf`.
 */
export function chunkFileName(index: number, total: number, examName: string, student?: Pick<Student, "id" | "name">): string {
  if (student) return studentPdfFileName(student.id, student.name, examName);
  const width = Math.max(2, String(total).length);
  const num = String(index + 1).padStart(width, "0");
  return studentPdfFileName("", examName || "묶음", "").replace(/\.pdf$/, `_${num}.pdf`);
}

export type SplitInput =
  | { kind: "pdf"; bytes: Uint8Array }
  /** A photo already decoded and re-encoded upright as JPEG (EXIF rotation applied). */
  | { kind: "jpg"; bytes: Uint8Array };

/** Long side of a photo page in PDF points (A4 long side). */
const PHOTO_LONG_SIDE_PT = 842;

/** Every input, in order, as one PDF. PDF pages are copied as-is; each photo becomes one page. */
export async function mergeInputs(inputs: SplitInput[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const input of inputs) {
    if (input.kind === "pdf") {
      const src = await PDFDocument.load(input.bytes);
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    } else {
      const img = await out.embedJpg(input.bytes);
      const scale = PHOTO_LONG_SIDE_PT / Math.max(img.width, img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    }
  }
  out.setProducer("GradeRoute");
  return out.save();
}

export interface SplitOutput {
  fileName: string;
  bytes: Uint8Array;
  chunk: Chunk;
}

/** Cut the merged PDF into one file per chunk. */
export async function splitMerged(
  merged: Uint8Array,
  plan: ChunkPlan,
  examName: string,
  names?: Pick<Student, "id" | "name">[],
): Promise<SplitOutput[]> {
  const src = await PDFDocument.load(merged);
  const out: SplitOutput[] = [];
  for (const chunk of plan.chunks) {
    const doc = await PDFDocument.create();
    const idx = Array.from({ length: chunk.end - chunk.start }, (_, k) => chunk.start + k);
    (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
    const fileName = chunkFileName(chunk.index, plan.chunks.length, examName, names?.[chunk.index]);
    doc.setTitle(fileName.replace(/\.pdf$/, ""));
    doc.setProducer("GradeRoute");
    out.push({ fileName, bytes: await doc.save(), chunk });
  }
  return out;
}
