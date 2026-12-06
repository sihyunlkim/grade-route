/**
 * Simulates what an office MFP's document feeder produces: every student's
 * packet (cover with name + OMR filled in) is rasterised like a scan, slightly
 * skewed and shifted, and all faces are concatenated into ONE PDF.
 * Scenarios inject the failures SPEC.md section 8 lists. All data is fake.
 *
 *   npx tsx scripts/make-fake-scan.mts            # writes test-data/fake_scan_*.pdf
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import { generatePacket } from "../lib/generate-packet";
import { COVER, MM_TO_PT, omrBubbleCenter } from "../lib/layout";

const FONT = readFileSync("public/fonts/NotoSansKR-Regular-subset.ttf");
const ORIGINAL = readFileSync("test-data/fake_exam_3p.pdf");
const EXAM_CODE = "E7K2Q";
const DPI = 200;

const roster = readFileSync("test-data/fake_roster.csv", "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => {
    const [id, name] = line.split(",");
    return { id, name };
  });

/** Seeded PRNG so every run produces the same "scan". */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

async function fillCover(packet: Uint8Array, student: { id: string; name: string }) {
  const doc = await PDFDocument.load(packet);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(FONT, { subset: false, features: { calt: false, locl: false } });
  const cover = doc.getPage(0);
  const H = cover.getHeight();
  const nf = COVER.nameField;
  cover.drawText(student.name, { x: (nf.underline.x1Mm + 4) * MM_TO_PT, y: H - (nf.underline.yMm - 1.5) * MM_TO_PT, size: 15, font, color: rgb(0.15, 0.15, 0.2) });
  [...student.id].forEach((digit, col) => {
    const c = omrBubbleCenter(col, Number(digit));
    const r = (COVER.omr.radiusMm - 0.4) * MM_TO_PT;
    cover.drawEllipse({ x: c.xMm * MM_TO_PT, y: H - c.yMm * MM_TO_PT, xScale: r, yScale: r, color: rgb(0.18, 0.18, 0.2) });
  });
  return doc.save();
}

function rasterise(pdf: Uint8Array): Uint8Array[] {
  const dir = mkdtempSync(join(tmpdir(), "fakescan-"));
  writeFileSync(join(dir, "in.pdf"), pdf);
  execFileSync("pdftoppm", ["-r", String(DPI), "-gray", "-png", join(dir, "in.pdf"), join(dir, "p")]);
  return readdirSync(dir).filter((f) => f.endsWith(".png")).sort().map((f) => readFileSync(join(dir, f)));
}

type Face = { label: string; png: Uint8Array };

async function writeScan(file: string, faces: Face[], seed: number) {
  const rand = rng(seed);
  const doc = await PDFDocument.create();
  for (const f of faces) {
    const img = await doc.embedPng(f.png);
    const page = doc.addPage([595.28, 841.89]);
    const angle = (rand() - 0.5) * 1.6; // +-0.8 degrees of feeder skew
    const dx = (rand() - 0.5) * 8;
    const dy = (rand() - 0.5) * 8;
    page.drawImage(img, { x: dx, y: dy, width: 595.28, height: 841.89, rotate: degrees(angle) });
  }
  writeFileSync(file, await doc.save());
  console.log(`wrote ${file}: ${faces.length} faces\n  ${faces.map((f) => f.label).join(" ")}`);
}

const packet = await generatePacket({ examName: "FAKE 12월 영어 단어 시험", examCode: EXAM_CODE, originalPdf: ORIGINAL, fontBytes: FONT, duplex: true });
const foreign = await generatePacket({ examName: "FAKE 다른 시험", examCode: "EZZZZ", originalPdf: ORIGINAL, fontBytes: FONT });

/** students[i][j] = j-th physical face (duplex: cover, blank, p1, p2, p3, blank). */
const students: Face[][] = [];
for (const s of roster) {
  const pngs = rasterise(await fillCover(packet.pdf, s));
  const labels = ["cover", "blank", "f2", "f3", "f4", "blank"];
  students.push(pngs.map((png, j) => ({ label: `${s.id}:${labels[j]}`, png })));
}
const foreignFaces = rasterise(foreign.pdf).map((png, j) => ({ label: `FOREIGN:f${j + 1}`, png }));

await writeScan("test-data/fake_scan_clean.pdf", students.flat(), 1);

// Anomalies (SPEC.md section 8.2), one per student so each is easy to spot:
//   103: face 3 missing        104: face 2 scanned twice
//   105: faces shuffled        106: cover missing (sheets fall into 105's bundle)
//   a page from another exam slipped in after 102
const anomalies: Face[] = [];
for (const [i, faces] of students.entries()) {
  const id = roster[i].id;
  let f = [...faces];
  if (id === "103") f = f.filter((x) => !x.label.endsWith(":f3"));
  if (id === "104") f.splice(3, 0, f[2]);
  if (id === "105") f = [f[0], f[1], f[4], f[2], f[3], f[5]];
  if (id === "106") f = f.slice(2);
  anomalies.push(...f);
  if (id === "102") anomalies.push(foreignFaces[2]);
}
await writeScan("test-data/fake_scan_anomalies.pdf", anomalies, 2);
