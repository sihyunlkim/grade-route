/**
 * Prints every OMR bubble's fill ratio for each cover in a scanned PDF, to
 * choose FILL_THRESHOLD and MARGIN from real numbers.
 *   npx tsx scripts/omr-debug.mts <scan.pdf> [dpi=150] [--csv=out.csv]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { readColumns } from "../lib/omr/decide";
import { fillsCsv, summarizeFills } from "../lib/omr/debug";
import { measureCover } from "../lib/omr/measure";
import { parseFacePayload } from "../lib/qr-payload";
import { findQr } from "../lib/scan/find-qr";

const args = process.argv.slice(2);
const file = args[0];
const dpi = args.find((a) => /^\d+$/.test(a)) ?? "150";
const csvOut = args.find((a) => a.startsWith("--csv="))?.slice(6);
if (!file) {
  console.error("usage: omr-debug.mts <scan.pdf> [dpi] [--csv=out.csv]");
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "omr-"));
execFileSync("pdftoppm", ["-r", dpi, "-png", file, join(dir, "p")]);
const rows: { label: string; fills: number[][] }[] = [];
for (const [pageIndex, name] of readdirSync(dir).sort().entries()) {
  const png = PNG.sync.read(readFileSync(join(dir, name)));
  const img = { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
  const hit = findQr(img);
  const parsed = hit ? parseFacePayload(hit.text) : null;
  if (!parsed?.ok || parsed.value.face !== 1) continue;
  const m = measureCover(img, hit!.center);
  const label = `p.${pageIndex + 1}`;
  if (!m.ok) {
    console.log(`\n${label}: cannot measure (${m.reason})`);
    continue;
  }
  rows.push({ label, fills: m.fills });
  console.log(`\n${label} (${m.orientation}, paper ${m.paperLuma.toFixed(0)}, ink ${m.inkLuma.toFixed(0)})`);
  console.log("digit      " + [...Array(10).keys()].map((d) => String(d).padStart(5)).join(""));
  const cols = readColumns(m.fills);
  m.fills.forEach((col, c) => {
    const cells = col.map((v, d) => (d === cols[c].darkestDigit ? `*${v.toFixed(2)}` : v.toFixed(2)).padStart(5));
    console.log(`${cols[c].column.padEnd(9)}  ${cells.join("")}   gap ${(cols[c].darkest - cols[c].second).toFixed(2)}`);
  });
}

const s = summarizeFills(rows.map((r) => r.fills));
if (s) {
  console.log(`\n${s.covers} covers. Assuming one intended mark per column:`);
  console.log(`  faintest darkest bubble (min filled)   ${s.minDarkest.toFixed(3)}`);
  console.log(`  darkest other bubble    (max empty)    ${s.maxOther.toFixed(3)}`);
  console.log(`  smallest gap darkest - second          ${s.minGap.toFixed(3)}`);
  console.log("  Covers with deliberate double marks or blanks distort this; check the tables above.");
}
if (csvOut) {
  writeFileSync(csvOut, fillsCsv(rows));
  console.log(`wrote ${csvOut}`);
}
