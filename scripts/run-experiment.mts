/**
 * Step 7: runs the sorter on the scanned test stack the same way the browser
 * does (QR with 300 dpi retry, cover OMR, grouping, review rules), scores it
 * against the answer key (method B) and next to the simulated name-only
 * method A, and prints the EXPERIMENT.md tables.
 *
 *   npx tsx scripts/run-experiment.mts <scan.pdf> [--a-seconds=N] [--out=file.md]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { ScannedFace, groupFaces } from "../lib/bundle";
import { ExperimentPlan, MethodResult, scoreA, scoreB } from "../lib/experiment";
import { OmrResult, measureCover } from "../lib/omr/measure";
import { OMR_THRESHOLDS } from "../lib/omr/thresholds";
import { parseFacePayload } from "../lib/qr-payload";
import { buildReview } from "../lib/review";
import { missingStudents, parseRoster } from "../lib/roster";
import { findQr } from "../lib/scan/find-qr";
import { inkRatio } from "../lib/scan/image";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const aSeconds = Number(args.find((a) => a.startsWith("--a-seconds="))?.slice(12) ?? NaN);
const outFile = args.find((a) => a.startsWith("--out="))?.slice(6);
if (!file) {
  console.error("usage: run-experiment.mts <scan.pdf> [--a-seconds=N] [--out=file.md]");
  process.exit(1);
}
const plan: ExperimentPlan = JSON.parse(readFileSync("test-data/fake_experiment_key.json", "utf8"));
const roster = parseRoster(readFileSync("test-data/fake_experiment_roster.csv", "utf8")).students;

const dir = mkdtempSync(join(tmpdir(), "exp-"));
const t0 = performance.now();
execFileSync("pdftoppm", ["-r", "150", "-png", file, join(dir, "p")]);
const read = (path: string) => {
  const png = PNG.sync.read(readFileSync(path));
  return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
};
const omr = new Map<number, OmrResult>();
const faces: ScannedFace[] = readdirSync(dir).filter((n) => n.startsWith("p")).sort().map((name, pageIndex) => {
  const img = read(join(dir, name));
  let hit = findQr(img);
  if (!hit) {
    const base = join(dir, `retry-${pageIndex}`);
    execFileSync("pdftoppm", ["-r", "300", "-f", String(pageIndex + 1), "-l", String(pageIndex + 1), "-singlefile", "-png", file, base]);
    hit = findQr(read(`${base}.png`));
  }
  const parsed = hit ? parseFacePayload(hit.text) : null;
  if (parsed?.ok && parsed.value.face === 1) omr.set(pageIndex, measureCover(img, hit!.center));
  return { pageIndex, qrText: hit?.text ?? null, inkRatio: hit ? undefined : inkRatio(img) };
});
const grouped = groupFaces(faces);
const items = buildReview(grouped, omr, roster, OMR_THRESHOLDS);
const seconds = (performance.now() - t0) / 1000;
const missing = missingStudents(items.flatMap((i) => (i.readId ? [i.readId] : [])), roster).map((s) => s.id);

if (faces.length !== plan.stack.length) {
  console.error(`WARNING: scan has ${faces.length} pages, the key expects ${plan.stack.length}. Pages may have been dropped or doubled by the feeder; scores below compare page by page and will be off.`);
}

const b = scoreB(plan, grouped, items, missing);
const a = scoreA(plan);
const caught = (r: MethodResult) => `${r.anomalies.filter((x) => x.caught).length} / ${r.anomalies.length}`;
const pageAnoms = ["missing_face", "duplicate_face", "reordered", "foreign", "absent"];
const pageCaught = (r: MethodResult) => `${r.anomalies.filter((x) => pageAnoms.includes(x.anomaly.kind) && x.caught).length} / ${r.anomalies.filter((x) => pageAnoms.includes(x.anomaly.kind)).length}`;
const bundlesWithCover = plan.stack.filter((p) => p.kind === "cover").length;

const md = [
  `스캔: \`${file}\` · ${faces.length}면 · OMR 기준값 ${OMR_THRESHOLDS ? `${OMR_THRESHOLDS.fillThreshold} / ${OMR_THRESHOLDS.margin}` : "없음"}`,
  "",
  "| 측정 | A: 이름만 보고 분류 (시뮬레이션) | B: OMR 번호 + 페이지 QR (이 앱) |",
  "|---|---|---|",
  `| 잘못 분류됐는데 그대로 나간 학생 (목표 0) | **${a.wrongPassed.length}** | **${b.wrongPassed.length}** |`,
  `| 사람이 확인해야 하는 묶음 | ${a.review} (확인 단계 없음) | ${b.review} / ${items.length} |`,
  `| 그대로 맞게 나간 학생 | ${a.autoCorrect} / ${bundlesWithCover} | ${b.autoCorrect} / ${bundlesWithCover} |`,
  `| 심어 둔 문제를 잡거나 바로잡은 수 | ${caught(a)} | ${caught(b)} |`,
  `| 그중 누락·빠진 면·섞임 탐지 | ${pageCaught(a)} | ${pageCaught(b)} |`,
  `| 처리 시간 (${bundlesWithCover}묶음) | ${Number.isFinite(aSeconds) ? `${aSeconds.toFixed(0)}초 (묶음당 ${(aSeconds / bundlesWithCover).toFixed(1)}초, 사람이 직접)` : "재지 않음"} | ${seconds.toFixed(1)}초 (묶음당 ${(seconds / bundlesWithCover).toFixed(2)}초, 확인 시간 제외) |`,
  "",
  "| 심어 둔 문제 | 학생 | A | B |",
  "|---|---|---|---|",
  ...plan.anomalies.map((an, i) => `| ${an.label} | ${an.student} | ${a.anomalies[i].caught ? "✓" : "✗"} ${a.anomalies[i].how} | ${b.anomalies[i].caught ? "✓" : "✗"} ${b.anomalies[i].how} |`),
  "",
  "잘못 나간 경우:",
  ...(a.wrongPassed.length ? a.wrongPassed.map((w) => `- A: ${w.detail}`) : ["- A: 없음"]),
  ...(b.wrongPassed.length ? b.wrongPassed.map((w) => `- B: ${w.detail}`) : ["- B: 없음"]),
  "",
  "B에서 확인 필요가 된 묶음과 이유:",
  ...items.filter((i) => i.status === "needs_review").map((i) => `- 묶음 ${i.bundle.index} (표지 p.${(i.bundle.coverPageIndex ?? -1) + 1}): ${i.reasons.map((r) => r.text).join("; ")}`),
].join("\n");
console.log(md);
if (outFile) writeFileSync(outFile, md + "\n");
