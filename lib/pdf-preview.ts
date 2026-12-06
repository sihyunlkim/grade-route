/**
 * Browser-only: renders a few pages of a PDF to PNG data URLs for the print
 * preview. Nothing leaves the browser.
 */
export async function renderPreviews(pdf: Uint8Array, pageIndices: number[], widthPx: number): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  // pdf.js may detach the buffer it is given, so it gets a copy.
  const task = pdfjs.getDocument({ data: pdf.slice() });
  try {
    const doc = await task.promise;
    const out: string[] = [];
    for (const i of pageIndices) {
      if (i < 0 || i >= doc.numPages) continue;
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: widthPx / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      out.push(canvas.toDataURL("image/png"));
    }
    return out;
  } finally {
    await task.destroy();
  }
}
