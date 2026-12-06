/**
 * Helpers shared by the fake-scan scripts: fill a cover by drawing, rasterise
 * like a scanner and write a slightly skewed one-PDF "scan". All data is fake.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import { COVER, MM_TO_PT, omrBubbleCenter } from "../../lib/layout";

export const FONT = readFileSync("public/fonts/NotoSansKR-Regular-subset.ttf");
const DPI = 200;

/** Seeded PRNG so every run produces the same "scan". */
export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** One pencil mark: column (0 = hundreds), digit, grey (0 = black .. 1 = white), size factor. */
export type Mark = [col: number, digit: number, grey?: number, size?: number];
export const marksFor = (id: string): Mark[] => [...id].map((d, col) => [col, Number(d)]);

export async function fillCover(packet: Uint8Array, student: { id: string; name: string }, marks: Mark[] = marksFor(student.id), coverIndex = 0) {
  const doc = await PDFDocument.load(packet);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(FONT, { subset: false, features: { calt: false, locl: false } });
  const cover = doc.getPage(coverIndex);
  const H = cover.getHeight();
  const nf = COVER.nameField;
  cover.drawText(student.name, { x: (nf.underline.x1Mm + 4) * MM_TO_PT, y: H - (nf.underline.yMm - 1.5) * MM_TO_PT, size: 15, font, color: rgb(0.15, 0.15, 0.2) });
  for (const [col, digit, grey = 0.18, size = 1] of marks) {
    const c = omrBubbleCenter(col, digit);
    const r = (COVER.omr.radiusMm - 0.4) * size * MM_TO_PT;
    cover.drawEllipse({ x: c.xMm * MM_TO_PT, y: H - c.yMm * MM_TO_PT, xScale: r, yScale: r, color: rgb(grey, grey, grey + 0.02) });
  }
  return doc.save();
}

export function rasterise(pdf: Uint8Array): Uint8Array[] {
  const dir = mkdtempSync(join(tmpdir(), "fakescan-"));
  writeFileSync(join(dir, "in.pdf"), pdf);
  execFileSync("pdftoppm", ["-r", String(DPI), "-gray", "-png", join(dir, "in.pdf"), join(dir, "p")]);
  return readdirSync(dir).filter((f) => f.endsWith(".png")).sort().map((f) => readFileSync(join(dir, f)));
}

export type Face = { label: string; png: Uint8Array; upsideDown?: boolean };

export async function writeScan(file: string, faces: Face[], seed: number) {
  const rand = rng(seed);
  const doc = await PDFDocument.create();
  for (const f of faces) {
    const img = await doc.embedPng(f.png);
    const page = doc.addPage([595.28, 841.89]);
    const angle = (rand() - 0.5) * 1.6; // +-0.8 degrees of feeder skew
    const dx = (rand() - 0.5) * 8;
    const dy = (rand() - 0.5) * 8;
    if (f.upsideDown) {
      page.drawImage(img, { x: 595.28 + dx, y: 841.89 + dy, width: 595.28, height: 841.89, rotate: degrees(180 + angle) });
    } else {
      page.drawImage(img, { x: dx, y: dy, width: 595.28, height: 841.89, rotate: degrees(angle) });
    }
  }
  writeFileSync(file, await doc.save());
  console.log(`wrote ${file}: ${faces.length} faces\n  ${faces.map((f) => f.label).join(" ")}`);
}

