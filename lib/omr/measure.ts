import { A4, COVER, omrBubbleCenter, alignmentMarkOrigins } from "../layout";
import { RgbaImage, luminance } from "../scan/image";
import { Homography, Point, applyHomography, fitHomography } from "./homography";
import { findMark, otsuThreshold } from "./marks";

/**
 * Measures how filled every OMR bubble on a cover scan is. No decision is
 * made here: see decide.ts. Fill ratio of a bubble = mean "darkness" inside
 * its inner circle, where 0 is this scan's paper white and 1 is this scan's
 * printed black (taken from the alignment marks). Calibrating per scan makes
 * the numbers comparable across scanners and brightness settings.
 */

export interface OmrMeasurement {
  ok: true;
  /** fills[column][digit], column 0 = hundreds. */
  fills: number[][];
  orientation: "upright" | "upside-down";
  /** Mark centres in pixels, TL, TR, BL, BR of the sheet. */
  marks: Point[];
  paperLuma: number;
  inkLuma: number;
  /** Sheet mm -> scan pixels. */
  homography: Homography;
}

export type OmrResult = OmrMeasurement | { ok: false; reason: string };

/** Inner part of each bubble that is measured, so the printed outline is left out. */
export const BUBBLE_SAMPLE_RADIUS_FACTOR = 0.7;
const CORNER_NAMES = ["top-left", "top-right", "bottom-left", "bottom-right"];

export function markCentersMm(): Point[] {
  const m = COVER.alignmentMark;
  return alignmentMarkOrigins(A4.widthMm, A4.heightMm, m).map((o) => ({ x: o.xMm + m.sizeMm / 2, y: o.yMm + m.sizeMm / 2 }));
}

export function measureCover(img: RgbaImage, qrCenter?: Point): OmrResult {
  if (img.width > img.height) return { ok: false, reason: "cover scan is sideways (landscape)" };
  const pxPerMm = img.width / A4.widthMm;
  const threshold = otsuThreshold(img);
  const rw = img.width * 0.25;
  const rh = img.height * 0.18;
  const regions = [
    { x: 0, y: 0, width: rw, height: rh },
    { x: img.width - rw, y: 0, width: rw, height: rh },
    { x: 0, y: img.height - rh, width: rw, height: rh },
    { x: img.width - rw, y: img.height - rh, width: rw, height: rh },
  ];
  const found = regions.map((r) => findMark(img, r, COVER.alignmentMark.sizeMm * pxPerMm, threshold));
  const missing = found.map((m, i) => (m ? null : CORNER_NAMES[i])).filter(Boolean);
  if (missing.length > 0) return { ok: false, reason: `alignment mark not found (${missing.join(", ")})` };
  const imageMarks = found.map((m) => m!.center);

  const sheetMarks = markCentersMm();
  const upright = fitHomography(sheetMarks, imageMarks);
  // Upside down: the sheet's TL mark is the image's BR mark, and so on.
  const flipped = fitHomography(sheetMarks, [imageMarks[3], imageMarks[2], imageMarks[1], imageMarks[0]]);
  let homography = upright;
  let orientation: OmrMeasurement["orientation"] = "upright";
  if (qrCenter) {
    const qrMm = { x: COVER.qr.xMm + COVER.qr.sizeMm / 2, y: COVER.qr.yMm + COVER.qr.sizeMm / 2 };
    const dist = (h: Homography) => {
      const p = applyHomography(h, qrMm);
      return Math.hypot(p.x - qrCenter.x, p.y - qrCenter.y);
    };
    if (dist(flipped) < dist(upright)) {
      homography = flipped;
      orientation = "upside-down";
    }
  }

  const inkLuma = mean(found.map((m) => meanLumaInBox(img, m!.center, Math.min(m!.width, m!.height) * 0.3)));
  const paperLuma = percentileLuma(img, 0.9);
  if (paperLuma <= inkLuma) return { ok: false, reason: `paper is not lighter than the alignment marks (${paperLuma.toFixed(0)} vs ${inkLuma.toFixed(0)})` };

  const fills = COVER.omr.columnXMm.map((_, col) =>
    Array.from({ length: COVER.omr.digits }, (_, d) => {
      const c = omrBubbleCenter(col, d);
      return bubbleFill(img, homography, { x: c.xMm, y: c.yMm }, COVER.omr.radiusMm * BUBBLE_SAMPLE_RADIUS_FACTOR, pxPerMm, paperLuma, inkLuma);
    }),
  );
  return { ok: true, fills, orientation, marks: sheetMarks.map((_, i) => applyHomography(homography, sheetMarks[i])), paperLuma, inkLuma, homography };
}

export function bubbleFill(
  img: RgbaImage,
  h: Homography,
  centerMm: Point,
  radiusMm: number,
  pxPerMm: number,
  paper: number,
  ink: number,
): number {
  const step = 1 / pxPerMm; // about one sample per pixel
  let sum = 0;
  let n = 0;
  for (let dy = -radiusMm; dy <= radiusMm; dy += step) {
    for (let dx = -radiusMm; dx <= radiusMm; dx += step) {
      if (dx * dx + dy * dy > radiusMm * radiusMm) continue;
      const p = applyHomography(h, { x: centerMm.x + dx, y: centerMm.y + dy });
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      const l = luminance(img.data, (y * img.width + x) * 4);
      sum += Math.min(1, Math.max(0, (paper - l) / (paper - ink)));
      n++;
    }
  }
  return n === 0 ? 0 : sum / n;
}

function meanLumaInBox(img: RgbaImage, c: Point, half: number): number {
  let sum = 0;
  let n = 0;
  for (let y = Math.round(c.y - half); y <= Math.round(c.y + half); y++) {
    for (let x = Math.round(c.x - half); x <= Math.round(c.x + half); x++) {
      sum += luminance(img.data, (y * img.width + x) * 4);
      n++;
    }
  }
  return sum / n;
}

function percentileLuma(img: RgbaImage, q: number, step = 4): number {
  const hist = new Array<number>(256).fill(0);
  let total = 0;
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      hist[Math.round(luminance(img.data, (y * img.width + x) * 4))]++;
      total++;
    }
  }
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= q * total) return i;
  }
  return 255;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
