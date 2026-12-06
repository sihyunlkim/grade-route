import jsQR from "jsqr";
import { RgbaImage, cornerRegions, crop } from "./image";

export interface QrHit {
  text: string;
  /** QR centre in full-image pixels (used to tell an upside-down cover). */
  center: { x: number; y: number };
  /** Which search pass found it, for the debug column on the results screen. */
  where: "corner" | "full page";
}

/**
 * Looks for a QR in the corners first (small images, fast), then on the whole
 * face. Returns null when there is none, which the sorter treats as a blank face.
 */
export function findQr(img: RgbaImage): QrHit | null {
  for (const region of cornerRegions(img.width, img.height)) {
    const c = crop(img, region);
    const hit = jsQR(c.data, c.width, c.height, { inversionAttempts: "dontInvert" });
    if (hit) return { text: hit.data, center: centerOf(hit.location, Math.floor(region.x), Math.floor(region.y)), where: "corner" };
  }
  const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  return hit ? { text: hit.data, center: centerOf(hit.location, 0, 0), where: "full page" } : null;
}

type Corners = Record<"topLeftCorner" | "topRightCorner" | "bottomLeftCorner" | "bottomRightCorner", { x: number; y: number }>;

function centerOf(loc: Corners, dx: number, dy: number) {
  const pts = [loc.topLeftCorner, loc.topRightCorner, loc.bottomLeftCorner, loc.bottomRightCorner];
  return {
    x: dx + pts.reduce((a, p) => a + p.x, 0) / 4,
    y: dy + pts.reduce((a, p) => a + p.y, 0) / 4,
  };
}
