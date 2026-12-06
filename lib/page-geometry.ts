import { MM_TO_PT } from "./layout";

/**
 * PDF user space has its origin at the bottom-left and is measured in points,
 * and a page may carry a /Rotate of 0, 90, 180 or 270 (clockwise, applied when
 * displayed). Our layout is written in millimetres from the top-left of the
 * page *as viewed*. These helpers convert between the two.
 */

export interface PageBox {
  /** Unrotated box (crop box) in PDF points. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function normalizeRotation(degrees: number): 0 | 90 | 180 | 270 {
  const r = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
  return r as 0 | 90 | 180 | 270;
}

/** Size of the page as viewed, in mm. */
export function viewedSizeMm(box: PageBox): { widthMm: number; heightMm: number } {
  const sideways = box.rotation === 90 || box.rotation === 270;
  const w = sideways ? box.height : box.width;
  const h = sideways ? box.width : box.height;
  return { widthMm: w / MM_TO_PT, heightMm: h / MM_TO_PT };
}

/** Maps a point in viewed top-left mm coordinates to unrotated PDF user space (points). */
export function viewedPointToPdf(box: PageBox, xMm: number, yMm: number): { x: number; y: number } {
  const X = xMm * MM_TO_PT;
  const Y = yMm * MM_TO_PT;
  const { width: W, height: H } = box;
  let x: number;
  let y: number;
  switch (box.rotation) {
    case 0:
      x = X;
      y = H - Y;
      break;
    case 90:
      x = Y;
      y = X;
      break;
    case 180:
      x = W - X;
      y = Y;
      break;
    case 270:
      x = W - Y;
      y = H - X;
      break;
  }
  return { x: box.x + x, y: box.y + y };
}

/** Maps a viewed top-left mm rectangle to an axis-aligned PDF rectangle (points). */
export function viewedRectToPdf(
  box: PageBox,
  xMm: number,
  yMm: number,
  widthMm: number,
  heightMm: number,
): Rect {
  const a = viewedPointToPdf(box, xMm, yMm);
  const b = viewedPointToPdf(box, xMm + widthMm, yMm + heightMm);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
