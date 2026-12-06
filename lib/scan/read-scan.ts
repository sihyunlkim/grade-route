/**
 * Browser-only: renders every face of the scanned PDF with pdf.js and looks
 * for its page QR. Nothing leaves the browser.
 */
import type { ScannedFace } from "../bundle";
import { findQr } from "./find-qr";
import { inkRatio } from "./image";

/** 150 dpi: a 14 mm page QR is ~83 px, about 4 px per module. */
export const SCAN_DPI = 150;
const THUMB_WIDTH = 160;

export interface ReadFace extends ScannedFace {
  thumbnail: string;
  where?: "corner" | "full page";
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
      const hit = findQr(img);

      thumb.width = THUMB_WIDTH;
      thumb.height = Math.round((THUMB_WIDTH * canvas.height) / canvas.width);
      thumbCtx.drawImage(canvas, 0, 0, thumb.width, thumb.height);

      faces.push({
        pageIndex: i,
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
