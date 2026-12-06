import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import {
  A4,
  COVER,
  DEFAULT_QR_CORNER,
  MM_TO_PT,
  ORIGINAL_PAGE,
  QrCorner,
  alignmentMarkOrigins,
  omrBubbleCenter,
  originalPageQrOrigin,
} from "./layout";
import { planFaces } from "./face-plan";
import { PageBox, normalizeRotation, viewedPointToPdf, viewedRectToPdf, viewedSizeMm } from "./page-geometry";
import { MAX_COPIES, encodeFacePayload } from "./qr-payload";
import { darkRuns, qrMatrix } from "./qr-matrix";

export interface PacketOptions {
  examName: string;
  examCode: string;
  /** Original exam PDF. Omit to generate a cover-only packet. */
  originalPdf?: Uint8Array | ArrayBuffer;
  /** TrueType/OpenType font with Hangul glyphs, used on the cover. */
  fontBytes: Uint8Array | ArrayBuffer;
  qrCorner?: QrCorner;
  duplex?: boolean;
  /**
   * Numbered copies (SPEC.md 4): make this many sets, each with its own copy
   * number in every QR. Omit or 0 for one shared set printed N times.
   */
  copies?: number;
}

export interface PacketResult {
  pdf: Uint8Array;
  totalFaces: number;
  /** Physical faces in the output, including blanks. */
  physicalFaces: number;
  /** Number of sets in the PDF (1 for a shared set). */
  sets: number;
}

const BLACK = rgb(0, 0, 0);
const WHITE = rgb(1, 1, 1);
const GRAY = rgb(0.35, 0.35, 0.35);

export const COVER_INSTRUCTIONS = [
  "학생 번호(세 자리)를 칸마다 하나씩 진하게 칠하세요.",
  "예: 107번 → 백 1, 십 0, 일 7",
  "잘못 칠했으면 깨끗이 지우고 다시 칠하세요.",
  "QR 코드와 네 모서리의 검은 사각형에는",
  "아무것도 쓰지 마세요.",
  "이 표지는 시험지 맨 앞에 붙여 두세요.",
];

/**
 * Builds the printable packet: cover (face 1) + each original page stamped
 * with alignment marks and a page QR (faces 2..n+1). One packet is printed
 * once per student; students mark their ID on the cover.
 */
export async function generatePacket(opts: PacketOptions): Promise<PacketResult> {
  const out = await PDFDocument.create();
  out.registerFontkit(fontkit);
  // Contextual and localized substitutions (calt/locl) swap in alternate glyphs
  // whose widths pdf-lib does not write correctly, which shows up as wide gaps.
  // subset: true drops Hangul glyphs with this font (pdf-lib bug), so the whole
  // (pre-subset, ~2.5 MB) font is embedded; the packet is printed, not mailed.
  const font = await out.embedFont(opts.fontBytes, {
    subset: false,
    features: { calt: false, locl: false },
  });
  out.setTitle(`${opts.examName} (${opts.examCode})`);
  out.setProducer("GradeRoute");

  const source = opts.originalPdf ? await PDFDocument.load(opts.originalPdf) : undefined;
  const pageCount = source?.getPageCount() ?? 0;
  const plan = planFaces(pageCount, opts.duplex ?? false);
  const corner = opts.qrCorner ?? DEFAULT_QR_CORNER;
  const a4: [number, number] = [A4.widthMm * MM_TO_PT, A4.heightMm * MM_TO_PT];
  const copies = opts.copies ?? 0;
  if (!Number.isInteger(copies) || copies < 0 || copies > MAX_COPIES) throw new Error(`copies must be 0..${MAX_COPIES}`);
  const sets: (number | undefined)[] = copies === 0 ? [undefined] : Array.from({ length: copies }, (_, i) => i + 1);

  for (const copy of sets) {
    // copyPages per set: each set needs its own page objects to stamp.
    const copied = source ? await out.copyPages(source, source.getPageIndices()) : [];
    let lastSize = a4;
    for (const planned of plan.faces) {
      switch (planned.kind) {
        case "cover": {
          const page = out.addPage(a4);
          drawCover(page, font, opts.examName, encodeFacePayload({ examCode: opts.examCode, copy, face: 1, totalFaces: plan.totalFaces }), copy);
          break;
        }
        case "original": {
          const page = out.addPage(copied[planned.sourcePageIndex]);
          stampOriginalPage(page, corner, encodeFacePayload({ examCode: opts.examCode, copy, face: planned.face, totalFaces: plan.totalFaces }));
          const { width, height } = page.getSize();
          lastSize = [width, height];
          break;
        }
        case "blank":
          out.addPage(lastSize);
          break;
      }
    }
  }

  return {
    pdf: await out.save(),
    totalFaces: plan.totalFaces,
    physicalFaces: plan.faces.length * sets.length,
    sets: sets.length,
  };
}

function boxOf(page: PDFPage): PageBox {
  const crop = page.getCropBox();
  return { ...crop, rotation: normalizeRotation(page.getRotation().angle) };
}

function fillRectMm(page: PDFPage, box: PageBox, x: number, y: number, w: number, h: number, color = BLACK) {
  const r = viewedRectToPdf(box, x, y, w, h);
  page.drawRectangle({ ...r, color, borderWidth: 0 });
}

function drawQr(page: PDFPage, box: PageBox, text: string, xMm: number, yMm: number, sizeMm: number) {
  const m = qrMatrix(text);
  const moduleMm = sizeMm / m.size;
  for (const run of darkRuns(m)) {
    fillRectMm(page, box, xMm + run.col * moduleMm, yMm + run.row * moduleMm, run.length * moduleMm, moduleMm);
  }
}

function drawTextMm(page: PDFPage, box: PageBox, font: PDFFont, text: string, xMm: number, yMm: number, size: number, color = BLACK) {
  const p = viewedPointToPdf(box, xMm, yMm);
  page.drawText(text, { x: p.x, y: p.y, size, font, color });
}

function drawCover(page: PDFPage, font: PDFFont, examName: string, payload: string, copy?: number) {
  const box = boxOf(page);
  const { widthMm, heightMm } = viewedSizeMm(box);

  const mark = COVER.alignmentMark;
  for (const o of alignmentMarkOrigins(widthMm, heightMm, mark)) {
    fillRectMm(page, box, o.xMm, o.yMm, mark.sizeMm, mark.sizeMm);
  }

  drawQr(page, box, payload, COVER.qr.xMm, COVER.qr.yMm, COVER.qr.sizeMm);
  if (copy !== undefined) {
    const label = COVER.copyLabel;
    drawTextMm(page, box, font, `사본 ${String(copy).padStart(3, "0")}`, label.xMm, label.yMm, label.fontSizePt, GRAY);
  }

  const en = COVER.examName;
  drawTextMm(page, box, font, examName, en.xMm, en.yMm, en.fontSizePt);

  const nf = COVER.nameField;
  drawTextMm(page, box, font, "이름", nf.label.xMm, nf.label.yMm, nf.label.fontSizePt);
  const a = viewedPointToPdf(box, nf.underline.x1Mm, nf.underline.yMm);
  const b = viewedPointToPdf(box, nf.underline.x2Mm, nf.underline.yMm);
  page.drawLine({ start: a, end: b, thickness: 0.6, color: BLACK });

  const omr = COVER.omr;
  drawTextMm(page, box, font, "학생 번호", omr.columnXMm[0] - 8, omr.titleYMm, 11);
  ["백", "십", "일"].forEach((label, col) => {
    drawTextMm(page, box, font, label, omr.columnXMm[col] - 1.8, omr.headerYMm, 10);
  });
  // Digit labels sit left of the bubbles so bubble interiors stay blank:
  // OMR then only has to measure the student's pencil, not printed ink.
  for (let d = 0; d < omr.digits; d++) {
    const c = omrBubbleCenter(0, d);
    drawTextMm(page, box, font, String(d), c.xMm - 8, c.yMm + 1.2, 9, GRAY);
    for (let col = 0; col < omr.columnXMm.length; col++) {
      const center = viewedPointToPdf(box, omr.columnXMm[col], c.yMm);
      const r = omr.radiusMm * MM_TO_PT;
      page.drawEllipse({ ...center, xScale: r, yScale: r, borderColor: BLACK, borderWidth: 0.6 });
    }
  }

  const ins = COVER.instructions;
  COVER_INSTRUCTIONS.forEach((line, i) => {
    drawTextMm(page, box, font, line, ins.xMm, ins.firstLineYMm + i * ins.lineHeightMm, ins.fontSizePt);
  });
}

function stampOriginalPage(page: PDFPage, corner: QrCorner, payload: string) {
  const box = boxOf(page);
  const { widthMm, heightMm } = viewedSizeMm(box);

  const mark = ORIGINAL_PAGE.alignmentMark;
  for (const o of alignmentMarkOrigins(widthMm, heightMm, mark)) {
    fillRectMm(page, box, o.xMm, o.yMm, mark.sizeMm, mark.sizeMm);
  }

  const { sizeMm, quietMarginMm } = ORIGINAL_PAGE.qr;
  const qr = originalPageQrOrigin(widthMm, heightMm, corner);
  fillRectMm(page, box, qr.xMm - quietMarginMm, qr.yMm - quietMarginMm, sizeMm + 2 * quietMarginMm, sizeMm + 2 * quietMarginMm, WHITE);
  drawQr(page, box, payload, qr.xMm, qr.yMm, sizeMm);
}
