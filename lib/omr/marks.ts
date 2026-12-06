import { RgbaImage, luminance } from "../scan/image";
import type { Point } from "./homography";

/**
 * Otsu's method: the grey level that best splits the histogram into two
 * classes (paper vs ink). Computed per scan, so no fixed brightness cut-off.
 * Pixels at or below the returned level count as dark.
 */
export function otsuThreshold(img: RgbaImage, step = 2): number {
  const hist = new Array<number>(256).fill(0);
  let total = 0;
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      hist[Math.round(luminance(img.data, (y * img.width + x) * 4))]++;
      total++;
    }
  }
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return best;
}

export interface MarkCandidate {
  center: Point;
  width: number;
  height: number;
  /** Dark pixels / bounding-box area. A solid square is close to 1. */
  solidity: number;
}

/**
 * Finds the solid dark square closest to the expected size inside a region.
 * Connected components of dark pixels are scored by size and solidity, so
 * QR finder patterns (hollow rings) and text strokes are ignored.
 */
export function findMark(
  img: RgbaImage,
  region: { x: number; y: number; width: number; height: number },
  expectedSizePx: number,
  threshold: number,
): MarkCandidate | null {
  const x0 = Math.max(0, Math.floor(region.x));
  const y0 = Math.max(0, Math.floor(region.y));
  const x1 = Math.min(img.width, Math.floor(region.x + region.width));
  const y1 = Math.min(img.height, Math.floor(region.y + region.height));
  const w = x1 - x0;
  const h = y1 - y0;
  const dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      dark[y * w + x] = luminance(img.data, ((y0 + y) * img.width + (x0 + x)) * 4) <= threshold ? 1 : 0;
    }
  }

  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let best: MarkCandidate | null = null;
  let bestScore = Infinity;
  for (let start = 0; start < w * h; start++) {
    if (!dark[start] || seen[start]) continue;
    let minX = w, minY = h, maxX = 0, maxY = 0, area = 0, sx = 0, sy = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      area++;
      sx += x;
      sy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && dark[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && dark[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && dark[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && dark[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const solidity = area / (bw * bh);
    const sizeErr = Math.max(Math.abs(bw - expectedSizePx), Math.abs(bh - expectedSizePx)) / expectedSizePx;
    // Shape filter only (is this blob our printed square?), not a marking decision.
    if (sizeErr > 0.4 || solidity < 0.8) continue;
    if (sizeErr < bestScore) {
      bestScore = sizeErr;
      best = { center: { x: x0 + sx / area, y: y0 + sy / area }, width: bw, height: bh, solidity };
    }
  }
  return best;
}
