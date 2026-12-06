import { PDFDocument, degrees } from "pdf-lib";

/**
 * Step 4: one PDF per student, cut straight out of the scanned PDF (pages are
 * copied, not re-rendered, so the scan quality is kept).
 */

export interface PageRef {
  pageIndex: number;
  /** Turn the page 180 degrees so it reads upright. */
  rotate180: boolean;
}

export async function buildStudentPdf(
  scan: Uint8Array | ArrayBuffer,
  pages: PageRef[],
  title: string,
): Promise<Uint8Array> {
  const src = await PDFDocument.load(scan);
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pages.map((p) => p.pageIndex));
  copied.forEach((page, i) => {
    if (pages[i].rotate180) page.setRotation(degrees((page.getRotation().angle + 180) % 360));
    out.addPage(page);
  });
  out.setTitle(title);
  out.setProducer("GradeRoute");
  return out.save();
}

/** `<번호>_<이름>_<시험 이름>.pdf` (SPEC.md 5.10), safe on Windows/macOS/Drive. */
export function studentPdfFileName(id: string, name: string, examName: string): string {
  const clean = (s: string) =>
    s
      .normalize("NFC")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "")
      .trim()
      .replace(/\s+/g, " ");
  return `${[id, clean(name), clean(examName)].filter(Boolean).join("_")}.pdf`;
}
