/**
 * Step 7 materials (SPEC.md section 8). Writes, all fake:
 *   test-data/fake_experiment_print.pdf   the whole test stack in scan order; print it once
 *   test-data/fake_experiment_roster.csv  20 students incl. two same-name pairs
 *   test-data/fake_experiment_key.json    answer key (what each scanned page should be)
 *   test-data/fake_experiment_guide.md    how to fill each cover
 *   --simulate: also test-data/fake_experiment_scan_sim.pdf, a drawn "scan" to check the scripts
 *
 *   npx tsx scripts/make-experiment.mts [--simulate]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { coverMarks, experimentPlan } from "../lib/experiment";
import { generatePacket } from "../lib/generate-packet";
import { rosterToCsv } from "../lib/roster";
import { FONT, Face, Mark, fillCover, rasterise, writeScan } from "./lib/fake-scan.mjs";

export const EXAM_CODE = "EXPRM";
const plan = experimentPlan();
const ORIGINAL = readFileSync("test-data/fake_exam_3p.pdf");

const packet = await generatePacket({ examName: "가짜 실험 시험", examCode: EXAM_CODE, originalPdf: ORIGINAL, fontBytes: FONT });
const foreign = await generatePacket({ examName: "가짜 다른 시험", examCode: "EFRGN", originalPdf: ORIGINAL, fontBytes: FONT });
if (packet.totalFaces !== plan.totalFaces) throw new Error(`packet has ${packet.totalFaces} faces, plan expects ${plan.totalFaces}`);

const src = await PDFDocument.load(packet.pdf);
const foreignSrc = await PDFDocument.load(foreign.pdf);
const out = await PDFDocument.create();
// One copyPages call per source so the embedded font is copied once, not per page.
const mainPages = await out.copyPages(src, plan.stack.filter((p) => p.kind !== "foreign").map((p) => (p.kind === "cover" ? 0 : p.face - 1)));
const [foreignPage] = await out.copyPages(foreignSrc, [plan.stack.find((p) => p.kind === "foreign")!.face - 1]);
let next = 0;
for (const p of plan.stack) out.addPage(p.kind === "foreign" ? foreignPage : mainPages[next++]);
const printPdf = await out.save();
writeFileSync("test-data/fake_experiment_print.pdf", printPdf);

const students = plan.roster.map((s) => ({ id: s.id, name: s.name, school: "가짜중", grade: "2", parentEmail: `parent${s.id}@example.com`, chatRoom: `${s.name} 가짜방` }));
writeFileSync("test-data/fake_experiment_roster.csv", rosterToCsv(students) + "\n");
writeFileSync("test-data/fake_experiment_key.json", JSON.stringify({ examCode: EXAM_CODE, ...plan }, null, 2) + "\n");

const PLACE = ["백", "십", "일"];
const lines = [
  "# 실험용 표지 칠하기 안내 (가짜 데이터)",
  "",
  "`fake_experiment_print.pdf`를 **한 번, 단면으로, 실제 크기(100%)** 인쇄하세요. 이미 스캔할 순서대로 쌓여 있으니 **순서를 바꾸지 마세요** (빠진 면, 두 번 들어간 면, 섞인 순서, 다른 시험지 한 장이 일부러 들어가 있어요).",
  "",
  "표지가 나올 때마다 위에서부터 아래 표대로 이름을 손으로 쓰고 번호를 칠하세요. 연필이나 검은 펜 모두 괜찮아요. 다 되면 그대로 복합기에 넣어 **한 번에** 스캔하세요.",
  "",
  "| 표지 순서 | 이름 (손글씨) | 칠할 번호 | 특별히 할 것 |",
  "|---|---|---|---|",
];
let n = 0;
for (const p of plan.stack) {
  if (p.kind !== "cover") continue;
  const s = plan.roster.find((r) => r.id === p.student)!;
  const extra = coverMarks(s).filter((m) => m.strength !== "full");
  const special =
    s.mark === "light" ? `${PLACE[extra[0].col]}의 자리 ${extra[0].digit}번 칸을 **아주 연하게** 칠하기` :
    s.mark === "double" ? `십의 자리에 ${s.id[1]}번 칸과 **${coverMarks(s)[3].digit}번 칸을 둘 다** 꽉 칠하기` :
    s.mark === "erased" ? `일의 자리 **${extra[0].digit}번 칸을 먼저 칠하고 지우개로 지운 뒤** ${s.id[2]}번 칸 칠하기` :
    plan.roster.filter((r) => r.name === s.name).length > 1 ? "동명이인 (번호만 다르게, 그대로 칠하기)" : "";
  lines.push(`| ${++n} | ${s.name} | ${s.id} | ${special} |`);
}
lines.push("", `표지는 모두 ${n}장이에요. 120번 학생(가짜단비)은 일부러 빠져 있어요.`, "");
writeFileSync("test-data/fake_experiment_guide.md", lines.join("\n"));
console.log(`wrote print PDF (${plan.stack.length} pages, ${n} covers), roster, key, guide`);

if (process.argv.includes("--simulate")) {
  // Drawn marks only exercise the scripts; the real numbers come from the hand-filled scan.
  let filled = printPdf;
  for (const [i, p] of plan.stack.entries()) {
    if (p.kind !== "cover") continue;
    const s = plan.roster.find((r) => r.id === p.student)!;
    const marks: Mark[] = coverMarks(s).map((m) => [m.col, m.digit, m.strength === "light" ? 0.62 : m.strength === "erased" ? 0.88 : 0.18, m.strength === "erased" ? 0.9 : 1]);
    filled = await fillCover(filled, s, marks, i);
  }
  const faces: Face[] = rasterise(filled).map((png, i) => ({ label: String(i + 1), png }));
  await writeScan("test-data/fake_experiment_scan_sim.pdf", faces, 7);
}
