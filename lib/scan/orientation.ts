import type { QrCorner } from "../layout";

/**
 * Tells whether a face went through the feeder upside down, from where its QR
 * was found compared with where it was printed. A 180 degree turn moves the QR
 * to the diagonally opposite corner. Anything else (e.g. the QR corner setting
 * does not match the sheets) is "unknown" and the page is left as scanned.
 */
export type Orientation = "upright" | "upside-down" | "unknown";

type Quadrant = { right: boolean; bottom: boolean };

const EXPECTED: Record<QrCorner | "cover", Quadrant> = {
  cover: { right: true, bottom: false },
  "top-right": { right: true, bottom: false },
  "bottom-right": { right: true, bottom: true },
  "bottom-left": { right: false, bottom: true },
};

export function faceOrientation(
  qrCenter: { x: number; y: number },
  size: { width: number; height: number },
  printedAt: QrCorner | "cover",
): Orientation {
  const found = { right: qrCenter.x > size.width / 2, bottom: qrCenter.y > size.height / 2 };
  const want = EXPECTED[printedAt];
  if (found.right === want.right && found.bottom === want.bottom) return "upright";
  if (found.right !== want.right && found.bottom !== want.bottom) return "upside-down";
  return "unknown";
}
