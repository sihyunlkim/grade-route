/**
 * CLI wrapper around lib/generate-packet for quick checks without the UI.
 *   npx tsx scripts/make-packet.mts <original.pdf|-> <out.pdf> [--duplex] [--corner=top-right] [--code=E7K2Q] [--name="..."]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { generatePacket } from "../lib/generate-packet";
import { generateExamCode } from "../lib/exam-code";
import type { QrCorner } from "../lib/layout";

const [input, output, ...flags] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: make-packet.mts <original.pdf|-> <out.pdf> [--duplex] [--corner=..] [--code=..] [--name=..]");
  process.exit(1);
}
const flag = (name: string) => flags.find((f) => f.startsWith(`--${name}=`))?.split("=")[1];

const result = await generatePacket({
  examName: flag("name") ?? "FAKE 12월 영어 단어 시험",
  examCode: flag("code") ?? generateExamCode(),
  originalPdf: input === "-" ? undefined : readFileSync(input),
  fontBytes: readFileSync("public/fonts/NotoSansKR-Regular-subset.ttf"),
  qrCorner: (flag("corner") as QrCorner | undefined) ?? "bottom-right",
  duplex: flags.includes("--duplex"),
});
writeFileSync(output, result.pdf);
console.log(`wrote ${output}: ${result.totalFaces} faces with QR, ${result.physicalFaces} physical faces, ${(result.pdf.length / 1024).toFixed(0)} KB`);
