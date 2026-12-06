/**
 * Small pixel helpers on RGBA buffers (the layout of canvas ImageData).
 * Pure so they run in unit tests without a browser.
 */

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function crop(img: RgbaImage, r: Region): RgbaImage {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const w = Math.min(img.width - x0, Math.floor(r.width));
  const h = Math.min(img.height - y0, Math.floor(r.height));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = ((y0 + y) * img.width + x0) * 4;
    out.set(img.data.subarray(src, src + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h };
}

/** Rec. 601 luma, 0 (black) .. 255 (white). */
export function luminance(data: Uint8ClampedArray, i: number): number {
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

/**
 * Share of pixels darker than mid-grey. Only used to *show* how empty a face
 * without a QR is on the results screen; nothing is decided from it yet.
 */
export function inkRatio(img: RgbaImage, step = 2): number {
  let dark = 0;
  let total = 0;
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      total++;
      if (luminance(img.data, (y * img.width + x) * 4) < 128) dark++;
    }
  }
  return total === 0 ? 0 : dark / total;
}

/**
 * Where to look for the page QR first. The four corners cover every QR
 * position in the layout, also when a sheet went through the feeder upside
 * down. Each region is 40% x 30% of the page so a slightly shifted scan still
 * contains the whole code.
 */
export function cornerRegions(width: number, height: number): Region[] {
  const w = width * 0.4;
  const h = height * 0.3;
  return [
    { x: width - w, y: 0, width: w, height: h },
    { x: width - w, y: height - h, width: w, height: h },
    { x: 0, y: height - h, width: w, height: h },
    { x: 0, y: 0, width: w, height: h },
  ];
}
