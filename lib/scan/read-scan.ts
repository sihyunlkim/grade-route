/**
 * Browser-only: renders every face of the scanned PDF with pdf.js and looks
 * for its page QR. Nothing leaves the browser.
 */
import type { ScannedFace } from "../bundle";
import { applyHomography } from "../omr/homography";
import { OmrResult, measureCover } from "../omr/measure";
import { parseFacePayload } from "../qr-payload";
import { findQr } from "./find-qr";
import { inkRatio } from "./image";

/** Part of the cover shown on the review screen: name line + OMR block (mm). */
const REVIEW_CROP_MM = { x1: 15, y1: 24, x2: 115, y2: 152 };
const REVIEW_CROP_WIDTH = 300;

/** 150 dpi: a 14 mm page QR is ~83 px, about 4 px per module. */
export const SCAN_DPI = 150;
/**
 * Faces with no QR at 150 dpi are rendered once more at 300 dpi before being
 * called blank: a skewed, resampled scan can lose a 14 mm QR at 150 dpi.
 */
export const RETRY_DPI = 300;
const THUMB_WIDTH = 160;

export interface ReadFace extends ScannedFace {
  thumbnail: string;
  where?: "corner" | "full page" | "corner (300 dpi)" | "full page (300 dpi)";
  /** QR centre and rendered size in pixels, to tell upside-down faces. */
  qrCenter?: { x: number; y: number };
  width: number;
  height: number;
  /** Only on covers (face 1). */
  omr?: OmrResult;
  /** Name + OMR area of a cover, turned upright, for the review screen. */
  coverCrop?: string;
}

export interface ReadProgress {
  done: number;
  total: number;
}

export async function readScan(
  file: ArrayBuffer,
  onProgress?: (p: ReadProgress) => void,
): Promise<ReadFace[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(file) });
  const doc = await task.promise;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const thumb = document.createElement("canvas");
  const thumbCtx = thumb.getContext("2d")!;

  const faces: ReadFace[] = [];
  try {
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
      const viewport = page.getViewport({ scale: SCAN_DPI / 72 });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let hit: { text: string; center: { x: number; y: number }; where: ReadFace["where"] } | null = findQr(img);
      if (!hit) {
        const big = document.createElement("canvas");
        const bigViewport = page.getViewport({ scale: RETRY_DPI / 72 });
        big.width = Math.round(bigViewport.width);
        big.height = Math.round(bigViewport.height);
        const bigCtx = big.getContext("2d", { willReadFrequently: true })!;
        bigCtx.fillStyle = "white";
        bigCtx.fillRect(0, 0, big.width, big.height);
        await page.render({ canvas: big, canvasContext: bigCtx, viewport: bigViewport }).promise;
        const retry = findQr(bigCtx.getImageData(0, 0, big.width, big.height));
        if (retry) {
          // Report the centre in 150 dpi pixels like every other face.
          const k = SCAN_DPI / RETRY_DPI;
          hit = { text: retry.text, center: { x: retry.center.x * k, y: retry.center.y * k }, where: `${retry.where} (300 dpi)` };
        }
        big.width = big.height = 0;
      }

      thumb.width = THUMB_WIDTH;
      thumb.height = Math.round((THUMB_WIDTH * canvas.height) / canvas.width);
      thumbCtx.drawImage(canvas, 0, 0, thumb.width, thumb.height);

      let omr: OmrResult | undefined;
      let coverCrop: string | undefined;
      const parsed = hit ? parseFacePayload(hit.text) : null;
      if (hit && parsed?.ok && parsed.value.face === 1) {
        omr = measureCover(img, hit.center);
        if (omr.ok) coverCrop = cropCover(canvas, omr.homography, omr.orientation === "upside-down");
      }

      faces.push({
        pageIndex: i,
        qrCenter: hit?.center,
        width: canvas.width,
        height: canvas.height,
        omr,
        coverCrop,
        qrText: hit?.text ?? null,
        where: hit?.where,
        inkRatio: hit ? undefined : inkRatio(img),
        thumbnail: thumb.toDataURL("image/jpeg", 0.7),
      });
      page.cleanup();
      onProgress?.({ done: i + 1, total: doc.numPages });
      // Let React paint the progress bar between faces.
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    await task.destroy();
  }
  return faces;
}

function cropCover(source: HTMLCanvasElement, h: number[], upsideDown: boolean): string {
  const c = REVIEW_CROP_MM;
  const corners = [
    { x: c.x1, y: c.y1 },
    { x: c.x2, y: c.y1 },
    { x: c.x1, y: c.y2 },
    { x: c.x2, y: c.y2 },
  ].map((p) => applyHomography(h, p));
  const x = Math.min(...corners.map((p) => p.x));
  const y = Math.min(...corners.map((p) => p.y));
  const w = Math.max(...corners.map((p) => p.x)) - x;
  const hh = Math.max(...corners.map((p) => p.y)) - y;
  const out = document.createElement("canvas");
  out.width = REVIEW_CROP_WIDTH;
  out.height = Math.round((REVIEW_CROP_WIDTH * hh) / w);
  const ctx = out.getContext("2d")!;
  if (upsideDown) {
    ctx.translate(out.width, out.height);
    ctx.rotate(Math.PI);
  }
  ctx.drawImage(source, x, y, w, hh, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.85);
}
