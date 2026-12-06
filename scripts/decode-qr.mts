/**
 * Dev check: renders each face of a PDF with pdftoppm and decodes its QR with jsQR.
 *   npx tsx scripts/decode-qr.mts <file.pdf> [dpi]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { parseFacePayload } from "../lib/qr-payload";

const [file, dpi = "150"] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), "qr-"));
execFileSync("pdftoppm", ["-r", dpi, "-png", file, join(dir, "p")]);
for (const name of readdirSync(dir).sort()) {
  const png = PNG.sync.read(readFileSync(join(dir, name)));
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  if (!code) {
    console.log(`${name}: no QR (blank face)`);
    continue;
  }
  const parsed = parseFacePayload(code.data);
  console.log(`${name}: ${code.data} -> ${parsed.ok ? `face ${parsed.value.face}/${parsed.value.totalFaces}` : parsed.reason}`);
}
