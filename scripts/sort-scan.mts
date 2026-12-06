/**
 * Runs the step 2 pipeline in Node (pdftoppm instead of pdf.js) and prints
 * the bundles and issues. Mirrors what the browser does.
 *   npx tsx scripts/sort-scan.mts test-data/fake_scan_anomalies.pdf [dpi]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { groupFaces, ScannedFace } from "../lib/bundle";
import { findQr } from "../lib/scan/find-qr";
import { inkRatio } from "../lib/scan/image";

const [file, dpi = "150"] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), "sort-"));
execFileSync("pdftoppm", ["-r", dpi, "-png", file, join(dir, "p")]);
const t0 = performance.now();
const faces: ScannedFace[] = readdirSync(dir).filter((n) => n.startsWith("p")).sort().map((name, pageIndex) => {
  const png = PNG.sync.read(readFileSync(join(dir, name)));
  const img = { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
  let hit = findQr(img);
  if (!hit) {
    // Same 300 dpi retry as the browser (lib/scan/read-scan.ts).
    const base = join(dir, `retry-${pageIndex}`);
    execFileSync("pdftoppm", ["-r", "300", "-f", String(pageIndex + 1), "-l", String(pageIndex + 1), "-singlefile", "-png", file, base]);
    const big = PNG.sync.read(readFileSync(`${base}.png`));
    hit = findQr({ data: new Uint8ClampedArray(big.data), width: big.width, height: big.height });
  }
  return { pageIndex, qrText: hit?.text ?? null, inkRatio: hit ? undefined : inkRatio(img) };
});
const ms = performance.now() - t0;
const r = groupFaces(faces);
console.log(`exam ${r.examCode}, ${faces.length} faces, QR search ${ms.toFixed(0)} ms (${(ms / faces.length).toFixed(0)} ms/face)`);
for (const b of r.bundles) {
  console.log(`bundle ${b.index}${b.copy !== undefined ? ` copy ${b.copy}` : ""} (cover ${b.coverPageIndex === null ? "none" : `p.${b.coverPageIndex + 1}`}) ${b.status}: pages ${b.orderedPageIndices.map((i) => i + 1).join(",")}`);
  for (const i of b.issues) console.log(`   [${i.severity}] ${i.reason}`);
}
for (const i of r.issues) console.log(`[${i.severity}] ${i.reason}`);
console.log(`blank: ${r.blankFaces.map((b) => `p.${b.pageIndex + 1} (${((b.inkRatio ?? 0) * 100).toFixed(2)}%)`).join(", ")}`);
