/**
 * Writes fake "original exam" PDFs into test-data/ for testing the generator.
 * Content is made up; no real student or exam material.
 *   npx tsx scripts/make-fake-exam.mts
 */
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];
const LETTER: [number, number] = [612, 792];

async function makeExam(
  file: string,
  pages: { size: [number, number]; rotate?: number }[],
) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach((spec, i) => {
    const page = doc.addPage(spec.size);
    const [w, h] = spec.size;
    page.drawText(`FAKE English Test - page ${i + 1} of ${pages.length}`, { x: 60, y: h - 80, size: 16, font });
    for (let q = 1; q <= 8; q++) {
      const y = h - 120 - q * 70;
      page.drawText(`${q}. Choose the correct word: The cat ___ on the mat.`, { x: 60, y, size: 11, font });
      page.drawRectangle({ x: 60, y: y - 40, width: w - 120, height: 30, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
    }
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
  });
  writeFileSync(file, await doc.save());
  console.log(`wrote ${file}`);
}

await makeExam("test-data/fake_exam_3p.pdf", [{ size: A4 }, { size: A4 }, { size: A4 }]);
await makeExam("test-data/fake_exam_mixed.pdf", [
  { size: A4 },
  { size: A4, rotate: 90 },
  { size: LETTER },
  { size: A4, rotate: 270 },
]);
