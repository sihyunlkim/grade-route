/**
 * Single source of truth for sheet geometry (SPEC.md section 4).
 * Both the generator (step 1) and the recognizer (steps 2-3) must import
 * these constants. All values are millimetres, origin at the top-left of
 * the page as it is viewed, y growing downwards.
 */

export const MM_TO_PT = 72 / 25.4;

export const A4 = { widthMm: 210, heightMm: 297 } as const;

/** QR payload format: GS|<exam code>|<face number>|<total faces> */
export const QR_PREFIX = "GS";
export const QR_SEPARATOR = "|";
export const QR_ERROR_CORRECTION = "M" as const;

/** Exam code: "E" followed by random characters (SPEC.md 4: "E + 4자"). */
export const EXAM_CODE_PREFIX = "E";
export const EXAM_CODE_RANDOM_LENGTH = 4;
/** Excludes look-alike characters (0/O, 1/I/L) so a code read aloud or by eye is unambiguous. */
export const EXAM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export const COVER = {
  /** Alignment marks: four filled squares, inset from each corner. */
  alignmentMark: { sizeMm: 8, insetMm: 10 },
  qr: { xMm: 163, yMm: 22, sizeMm: 25 },
  /** "사본 007" under the cover QR, only with numbered copies (for humans). */
  copyLabel: { xMm: 166, yMm: 53, fontSizePt: 9 },
  examName: { xMm: 22, yMm: 32, fontSizePt: 16 },
  nameField: {
    label: { xMm: 22, yMm: 46, fontSizePt: 12 },
    underline: { x1Mm: 36, x2Mm: 110, yMm: 47 },
  },
  omr: {
    /** Column centres for hundreds, tens, ones. */
    columnXMm: [30, 45, 60] as const,
    /** Centre y of digit d is firstRowYMm + d * rowPitchMm. */
    firstRowYMm: 74,
    rowPitchMm: 8,
    radiusMm: 2.6,
    digits: 10,
    /** Column header ("백", "십", "일") baseline, above the first row. */
    headerYMm: 67,
    /** Printed label of the whole OMR block. */
    titleYMm: 60,
  },
  instructions: { xMm: 82, firstLineYMm: 74, lineHeightMm: 7, fontSizePt: 10 },
} as const;

export const ORIGINAL_PAGE = {
  alignmentMark: { sizeMm: 5, insetMm: 5 },
  qr: { sizeMm: 14, insetMm: 13, quietMarginMm: 1 },
} as const;

export type QrCorner = "bottom-right" | "top-right" | "bottom-left";
export const DEFAULT_QR_CORNER: QrCorner = "bottom-right";

/** Top-left (mm) of the stamped QR on an original page of the given viewed size. */
export function originalPageQrOrigin(
  pageWidthMm: number,
  pageHeightMm: number,
  corner: QrCorner,
): { xMm: number; yMm: number } {
  const { sizeMm, insetMm } = ORIGINAL_PAGE.qr;
  const left = insetMm;
  const right = pageWidthMm - insetMm - sizeMm;
  const top = insetMm;
  const bottom = pageHeightMm - insetMm - sizeMm;
  switch (corner) {
    case "bottom-right":
      return { xMm: right, yMm: bottom };
    case "top-right":
      return { xMm: right, yMm: top };
    case "bottom-left":
      return { xMm: left, yMm: bottom };
  }
}

/** Top-left (mm) of the four alignment marks, in TL, TR, BL, BR order. */
export function alignmentMarkOrigins(
  pageWidthMm: number,
  pageHeightMm: number,
  mark: { sizeMm: number; insetMm: number },
): { xMm: number; yMm: number }[] {
  const near = mark.insetMm;
  const farX = pageWidthMm - mark.insetMm - mark.sizeMm;
  const farY = pageHeightMm - mark.insetMm - mark.sizeMm;
  return [
    { xMm: near, yMm: near },
    { xMm: farX, yMm: near },
    { xMm: near, yMm: farY },
    { xMm: farX, yMm: farY },
  ];
}

/** Centre (mm) of the OMR bubble for a column (0 = hundreds) and digit. */
export function omrBubbleCenter(column: number, digit: number): { xMm: number; yMm: number } {
  const { columnXMm, firstRowYMm, rowPitchMm } = COVER.omr;
  return { xMm: columnXMm[column], yMm: firstRowYMm + digit * rowPitchMm };
}
