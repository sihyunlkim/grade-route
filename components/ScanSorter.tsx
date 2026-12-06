"use client";

import { zipSync } from "fflate";
import { useMemo, useState } from "react";
import { planExports } from "@/lib/export-plan";
import { DEFAULT_QR_CORNER, QrCorner } from "@/lib/layout";
import { buildStudentPdf } from "@/lib/student-pdf";
import { DrivePanel } from "./DrivePanel";
import { GroupResult, Issue, groupFaces } from "@/lib/bundle";
import { readColumns } from "@/lib/omr/decide";
import { fillsCsv, summarizeFills } from "@/lib/omr/debug";
import type { OmrResult } from "@/lib/omr/measure";
import { OMR_THRESHOLDS } from "@/lib/omr/thresholds";
import { ReviewItem, buildReview, resolveStudent } from "@/lib/review";
import { Student, missingStudents, parseRoster, studentLabel } from "@/lib/roster";
import { useSavedRoster } from "@/lib/roster-store";
import type { ReadFace, ReadProgress } from "@/lib/scan/read-scan";

interface Result {
  fileName: string;
  scan: ArrayBuffer;
  examName: string;
  qrCorner: QrCorner;
  faces: ReadFace[];
  grouped: GroupResult;
  roster: Student[];
  items: ReviewItem[];
  seconds: number;
}

export default function ScanSorter() {
  const [file, setFile] = useState<File | null>(null);
  const [rosterFile, setRosterFile] = useState<File | null>(null);
  const saved = useSavedRoster();
  const [expectedCode, setExpectedCode] = useState("");
  const [examName, setExamName] = useState("");
  const [qrCorner, setQrCorner] = useState<QrCorner>(DEFAULT_QR_CORNER);
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onRun(e: React.FormEvent) {
    e.preventDefault();
    if (!file || (!rosterFile && saved.students.length === 0)) return;
    setError(null);
    setResult(null);
    try {
      const rosterParse = rosterFile ? parseRoster(await rosterFile.text()) : { students: saved.students, errors: [] };
      if (rosterParse.errors.length > 0) throw new Error(`roster: ${rosterParse.errors.join("; ")}`);
      setProgress({ done: 0, total: 0 });
      const { readScan } = await import("@/lib/scan/read-scan");
      const t0 = performance.now();
      const scan = await file.arrayBuffer();
      // pdf.js may transfer (detach) the buffer it is given, so it gets a copy.
      const faces = await readScan(scan.slice(0), setProgress);
      const grouped = groupFaces(faces, expectedCode.trim().toUpperCase() || undefined);
      const omrByPage = new Map<number, OmrResult>();
      for (const f of faces) if (f.omr) omrByPage.set(f.pageIndex, f.omr);
      const items = buildReview(grouped, omrByPage, rosterParse.students, OMR_THRESHOLDS);
      setResult({ fileName: file.name, scan, examName: examName.trim(), qrCorner, faces, grouped, roster: rosterParse.students, items, seconds: (performance.now() - t0) / 1000 });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: 24, marginTop: 24 }}>
      <form onSubmit={onRun} style={{ display: "flex", gap: 16, alignItems: "end", flexWrap: "wrap" }}>
        <label style={field}>
          <span style={{ fontWeight: 600 }}>스캔 PDF</span>
          <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label style={field}>
          <span style={{ fontWeight: 600 }}>명단</span>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {saved.students.length > 0 ? `저장된 명단 ${saved.students.length}명 사용 (아래 CSV를 고르면 그걸 대신 씀)` : "저장된 명단 없음: CSV를 고르거나 ‘학생 명단’에서 만드세요"}
          </span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => setRosterFile(e.target.files?.[0] ?? null)} />
        </label>
        <label style={field}>
          <span style={{ fontWeight: 600 }}>시험 이름</span>
          <input required value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="파일 이름에 들어갑니다" style={input} />
        </label>
        <label style={field}>
          <span style={{ fontWeight: 600 }}>양식의 QR 위치</span>
          <select value={qrCorner} onChange={(e) => setQrCorner(e.target.value as QrCorner)} style={input}>
            <option value="bottom-right">오른쪽 아래</option>
            <option value="top-right">오른쪽 위</option>
            <option value="bottom-left">왼쪽 아래</option>
          </select>
        </label>
        <label style={field}>
          <span style={{ fontWeight: 600 }}>시험 코드 (선택)</span>
          <input value={expectedCode} onChange={(e) => setExpectedCode(e.target.value)} placeholder="비우면 가장 많은 코드" style={input} />
        </label>
        <button type="submit" disabled={!file || (!rosterFile && saved.students.length === 0) || progress !== null} style={primaryButton}>
          {progress ? `읽는 중… ${progress.done}/${progress.total || "?"}` : "분류하기"}
        </button>
      </form>

      {error && <p style={{ color: "#b00020", margin: 0 }}>오류: {error}</p>}
      {result && <Results key={result.fileName + result.seconds} result={result} />}
    </div>
  );
}

function Results({ result }: { result: Result }) {
  const { grouped, faces, items, roster } = result;
  const [choices, setChoices] = useState<Record<number, string>>({});
  const thumb = (i: number) => faces[i].thumbnail;

  const resolved = useMemo(() => new Map(items.map((it) => [it.bundle.index, resolveStudent(it, choices[it.bundle.index])])), [items, choices]);
  const conflicts = useMemo(() => {
    const byId = new Map<string, number[]>();
    for (const [b, id] of resolved) if (id) byId.set(id, [...(byId.get(id) ?? []), b]);
    return new Map([...byId].filter(([, bs]) => bs.length > 1));
  }, [resolved]);
  const missing = missingStudents(resolved.values(), roster);
  const unresolved = items.filter((it) => !resolved.get(it.bundle.index)).length;
  const [outsideAck, setOutsideAck] = useState(false);
  const exportable = grouped.issues.length === 0 || outsideAck;
  const review = items.filter((it) => it.status === "needs_review").length;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section style={card}>
        <strong>{result.fileName}</strong>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 8 }}>
          <Stat label="시험 코드" value={grouped.examCode ?? "없음"} />
          <Stat label="스캔 면" value={faces.length} />
          <Stat label="학생 묶음" value={items.length} />
          <Stat label="확인 필요" value={review} warn={review > 0} />
          <Stat label="학생 미확정" value={unresolved} warn={unresolved > 0} />
          <Stat label="누락 (명단에만 있음)" value={missing.length} warn={missing.length > 0} />
          <Stat label="처리 시간" value={`${result.seconds.toFixed(1)}초`} />
        </div>
        {OMR_THRESHOLDS === null && (
          <p style={{ ...notice, marginBottom: 0 }}>
            OMR 기준값(FILL_THRESHOLD, MARGIN)이 아직 정해지지 않아 모든 묶음이 확인 필요입니다. 아래 “OMR 측정값”으로 기준값을 정합니다.
          </p>
        )}
        <p style={{ margin: "12px 0 0", fontWeight: 600, color: unresolved + conflicts.size === 0 ? "#1e7b34" : "#b06000" }}>
          {unresolved + conflicts.size === 0
            ? "모든 묶음의 학생이 정해졌습니다."
            : `준비된 학생만 내보냅니다. 제외: ${[
                unresolved > 0 && `학생 미확정 ${unresolved}묶음`,
                conflicts.size > 0 && `같은 학생이 여러 묶음에 배정 ${conflicts.size}건`,
              ]
                .filter(Boolean)
                .join(", ")}`}
          {!exportable && ` · 내보내기 잠김: 묶음 밖 문제 ${grouped.issues.length}건 확인 안 함`}
        </p>
      </section>

      {missing.length > 0 && (
        <section style={{ ...card, borderColor: "#e0a000" }}>
          <h2 style={h2}>누락: 명단에 있는데 묶음이 없는 학생</h2>
          <p style={{ margin: "8px 0 0" }}>{missing.map((s) => studentLabel(s, roster)).join(", ")}</p>
        </section>
      )}

      {grouped.issues.length > 0 && (
        <section style={{ ...card, borderColor: "#e0a000" }}>
          <h2 style={h2}>묶음 밖 문제</h2>
          <IssueList issues={grouped.issues} thumb={thumb} />
          <label style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <input type="checkbox" checked={outsideAck} onChange={(e) => setOutsideAck(e.target.checked)} />
            위 면들을 확인했습니다. 이 면들은 어느 학생 PDF에도 들어가지 않습니다.
          </label>
        </section>
      )}

      {items.map((it) => (
        <ReviewCard
          key={it.bundle.index}
          item={it}
          cover={faces[it.bundle.coverPageIndex ?? it.bundle.orderedPageIndices[0]]}
          roster={roster}
          choice={choices[it.bundle.index]}
          onChoose={(id) => setChoices((c) => ({ ...c, [it.bundle.index]: id }))}
          conflictWith={(() => {
            const id = resolved.get(it.bundle.index);
            return id ? conflicts.get(id)?.filter((b) => b !== it.bundle.index) : undefined;
          })()}
          thumb={thumb}
        />
      ))}

      <ExportPanel key={JSON.stringify(choices)} result={result} choices={choices} locked={!exportable} />

      <OmrDebug faces={faces} />

      {grouped.blankFaces.length > 0 && (
        <section style={card}>
          <h2 style={h2}>QR 없는 면 (빈 면으로 보고 건너뜀)</h2>
          <p style={{ color: "var(--muted)", marginTop: 0 }}>어두운 픽셀 비율을 함께 보여 줍니다. 내용이 있는데 여기 있다면 QR을 못 읽은 면입니다.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {grouped.blankFaces.map((f) => (
              <Thumb key={f.pageIndex} src={thumb(f.pageIndex)} caption={`p.${f.pageIndex + 1} · ${((f.inkRatio ?? 0) * 100).toFixed(2)}%`} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export interface Built {
  student: Student;
  fileName: string;
  url: string;
  bytes: Uint8Array;
  label: string;
  pages: number;
  unknownOrientation: number[];
}

function ExportPanel({ result, choices, locked }: { result: Result; choices: Record<number, string>; locked: boolean }) {
  const [includeCover, setIncludeCover] = useState(true);
  const [built, setBuilt] = useState<Built[] | null>(null);
  const [zipUrl, setZipUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = planExports(result.items, choices, result.roster, result.faces, {
    examName: result.examName,
    includeCover,
    qrCorner: result.qrCorner,
  });

  async function onBuild() {
    if (!plan.ok) return;
    setBusy(true);
    try {
      const out: Built[] = [];
      for (const e of plan.exports) {
        const bytes = await buildStudentPdf(result.scan, e.pages, e.fileName.replace(/\.pdf$/, ""));
        out.push({
          student: e.student,
          fileName: e.fileName,
          url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })),
          bytes,
          label: `묶음 ${e.bundleIndex} → ${e.student.id} ${e.student.name}`,
          pages: e.pages.length,
          unknownOrientation: e.unknownOrientation,
        });
      }
      const zip = zipSync(Object.fromEntries(out.map((b) => [b.fileName, b.bytes])), { level: 0 });
      setZipUrl(URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" })));
      setBuilt(out);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ ...card, borderColor: "var(--accent)" }}>
      <h2 style={h2}>학생별 PDF 만들기</h2>
      <p style={{ color: "var(--muted)", margin: "6px 0 12px" }}>
        스캔 페이지를 다시 그리지 않고 그대로 복사합니다. 거꾸로 스캔된 면은 바로 세웁니다. 파일은 이 브라우저 안에서만 만들어집니다.
      </p>
      <label style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input type="checkbox" checked={includeCover} onChange={(e) => { setIncludeCover(e.target.checked); setBuilt(null); }} />
        표지 포함 (학부모가 아이의 이름과 번호를 직접 확인할 수 있음)
      </label>
      {locked || !plan.ok ? (
        <div style={{ color: "#b00020" }}>
          내보내기 잠김
          {!plan.ok && (
            <ul style={{ margin: "6px 0 0" }}>
              {plan.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <>
          {plan.held.length > 0 && (
            <div style={{ color: "#b06000", marginBottom: 12 }}>
              이번 내보내기에서 제외 ({plan.held.length}묶음, 학생을 정하면 다시 만들 수 있음)
              <ul style={{ margin: "6px 0 0" }}>
                {plan.held.map((h) => <li key={h.bundleIndex}>묶음 {h.bundleIndex}: {h.reason}</li>)}
              </ul>
            </div>
          )}
          <button type="button" onClick={onBuild} disabled={busy || plan.exports.length === 0} style={primaryButton}>
            {busy ? "만드는 중…" : `${plan.exports.length}명 PDF 만들기`}
          </button>
        </>
      )}
      {built && !locked && (
        <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
          {zipUrl && (
            <a href={zipUrl} download={`${result.examName}_학생별.zip`} style={{ fontWeight: 600 }}>
              모두 받기 (zip, {built.length}개)
            </a>
          )}
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {built.map((b) => (
              <li key={b.fileName}>
                <a href={b.url} download={b.fileName}>{b.fileName}</a> · {b.label} · {b.pages}면
                {b.unknownOrientation.length > 0 && (
                  <span style={{ color: "#b06000" }}> · 방향을 알 수 없어 그대로 둔 면: {b.unknownOrientation.map((p) => `p.${p + 1}`).join(", ")}</span>
                )}
              </li>
            ))}
          </ul>
          <DrivePanel built={built} />
        </div>
      )}
    </section>
  );
}

function ReviewCard(props: {
  item: ReviewItem;
  cover: ReadFace;
  roster: Student[];
  choice: string | undefined;
  onChoose: (id: string) => void;
  conflictWith: number[] | undefined;
  thumb: (i: number) => string;
}) {
  const { item, cover, roster, choice, onChoose, conflictWith, thumb } = props;
  const { bundle } = item;
  const ready = item.status === "ready";
  const student = resolveStudent(item, choice);
  const name = roster.find((s) => s.id === student)?.name;
  const omr = item.omr?.ok ? item.omr : null;

  return (
    <section style={{ ...card, borderColor: ready ? "var(--border)" : "#d33" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <h2 style={h2}>
          묶음 {bundle.index}{bundle.copy !== undefined ? ` (사본 ${bundle.copy})` : ""} {student ? `→ ${student} ${name ?? ""}` : ""}
        </h2>
        <span style={{ ...badge, ...(ready ? okBadge : reviewBadge) }}>{ready ? "준비됨" : choice ? "사람이 확인함" : "확인 필요"}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: 16, marginTop: 12 }}>
        <div>
          {cover.coverCrop ? (
            // eslint-disable-next-line @next/next/no-img-element -- local data URL crop
            <img src={cover.coverCrop} alt={`묶음 ${bundle.index} 표지`} width={300} style={{ border: "1px solid var(--border)", display: "block" }} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail
            <img src={cover.thumbnail} alt={`묶음 ${bundle.index} 표지`} width={160} style={{ border: "1px solid var(--border)" }} />
          )}
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "4px 0 0" }}>
            {bundle.coverPageIndex === null ? `표지 없음 · 첫 면 p.${cover.pageIndex + 1}` : `표지 p.${bundle.coverPageIndex + 1}`}
            {bundle.copy !== undefined ? ` · 사본 ${bundle.copy}` : ""}
            {omr?.orientation === "upside-down" ? " · 거꾸로 스캔됨 (바로 세워 표시)" : ""}
          </p>
        </div>

        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>OMR로 읽은 번호</div>
            <div style={{ fontSize: 22, fontWeight: 600, fontFamily: "monospace" }}>
              {item.readId ?? (omr ? readColumns(omr.fills).map(() => "?").join("") : "읽지 못함")}
            </div>
            {omr && <FillTable fills={omr.fills} />}
          </div>

          {item.reasons.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {item.reasons.map((r, i) => (
                <li key={i}>
                  <span style={{ ...badge, ...reviewBadge, marginRight: 6 }}>{SOURCE_LABEL[r.source]}</span>
                  {r.text}
                </li>
              ))}
            </ul>
          )}

          <label style={{ display: "grid", gap: 4, maxWidth: 360 }}>
            <span style={{ fontWeight: 600 }}>{ready ? "학생 (바꿀 때만 선택)" : "학생 선택 (필수)"}</span>
            <select value={choice ?? ""} onChange={(e) => onChoose(e.target.value)} style={input}>
              <option value="">{ready ? `읽은 번호 그대로 (${item.readId})` : "— 표지를 보고 학생을 고르세요 —"}</option>
              {roster.map((s) => (
                <option key={s.id} value={s.id}>
                  {studentLabel(s, roster)}{s.chatRoom ? ` · ${s.chatRoom}` : ""}
                </option>
              ))}
            </select>
          </label>
          {conflictWith && conflictWith.length > 0 && (
            <p style={{ color: "#b00020", margin: 0 }}>이 학생은 묶음 {conflictWith.map((b) => `#${b}`).join(", ")}에도 배정되어 있습니다. 하나만 남겨야 내보낼 수 있습니다.</p>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {bundle.orderedPageIndices.map((p) => (
          <Thumb key={p} src={thumb(p)} caption={`${faceOf(bundle.facePages, p)}면 · p.${p + 1}`} />
        ))}
      </div>
      {bundle.issues.some((i) => i.severity === "info") && (
        <IssueList issues={bundle.issues.filter((i) => i.severity === "info")} thumb={thumb} />
      )}
    </section>
  );
}

function FillTable({ fills }: { fills: number[][] }) {
  const cols = readColumns(fills);
  return (
    <table style={{ borderCollapse: "collapse", fontSize: 12, marginTop: 6, fontFamily: "monospace" }}>
      <thead>
        <tr>
          <th />
          {[...Array(10).keys()].map((d) => (
            <th key={d} style={cell}>{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {fills.map((col, c) => (
          <tr key={c}>
            <th style={{ ...cell, textAlign: "left" }}>{["백", "십", "일"][c]}</th>
            {col.map((v, d) => (
              <td key={d} style={{ ...cell, background: `rgba(35, 87, 217, ${Math.min(1, v) * 0.6})`, fontWeight: d === cols[c].darkestDigit ? 700 : 400 }}>
                {v.toFixed(2)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OmrDebug({ faces }: { faces: ReadFace[] }) {
  const covers = faces.filter((f) => f.omr);
  const measured = covers.filter((f) => f.omr!.ok).map((f) => ({ label: `p.${f.pageIndex + 1}`, fills: (f.omr as Extract<OmrResult, { ok: true }>).fills }));
  const summary = summarizeFills(measured.map((m) => m.fills));
  const csvHref = `data:text/csv;charset=utf-8,${encodeURIComponent(fillsCsv(measured))}`;

  return (
    <details style={card}>
      <summary style={{ fontWeight: 600, cursor: "pointer" }}>OMR 측정값 (기준값 정하기용)</summary>
      <p style={{ color: "var(--muted)" }}>
        채움 비율 = 원 안쪽의 평균 어두움. 0은 이 스캔의 종이색, 1은 이 스캔의 정렬 표식(인쇄된 검정)입니다.
      </p>
      {summary && (
        <ul>
          <li>칠한 칸으로 보이는 값 중 가장 연한 값 (min filled): <b>{summary.minDarkest.toFixed(3)}</b></li>
          <li>나머지 칸 중 가장 진한 값 (max empty): <b>{summary.maxOther.toFixed(3)}</b></li>
          <li>가장 작은 차이 (darkest − second): <b>{summary.minGap.toFixed(3)}</b></li>
          <li style={{ color: "var(--muted)" }}>각 줄에 한 칸만 칠했다고 가정한 값입니다. 일부러 두 칸 칠하거나 비운 표지가 섞이면 아래 표를 직접 보세요.</li>
        </ul>
      )}
      <a href={csvHref} download="omr_fills.csv">모든 칸 값 CSV로 받기</a>
      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        {covers.map((f) => (
          <div key={f.pageIndex}>
            <strong>p.{f.pageIndex + 1}</strong>{" "}
            {f.omr!.ok ? <FillTable fills={f.omr!.fills} /> : <span style={{ color: "#b00020" }}>측정 실패: {f.omr!.reason}</span>}
          </div>
        ))}
      </div>
    </details>
  );
}

function faceOf(facePages: Record<number, number[]>, pageIndex: number): number | undefined {
  for (const [face, pages] of Object.entries(facePages)) if (pages.includes(pageIndex)) return Number(face);
}

function IssueList({ issues, thumb }: { issues: Issue[]; thumb: (i: number) => string }) {
  return (
    <ul style={{ margin: "12px 0 0", paddingLeft: 18, display: "grid", gap: 8 }}>
      {issues.map((issue, i) => (
        <li key={i}>
          <span style={{ ...badge, marginRight: 8, ...(issue.severity === "review" ? reviewBadge : infoBadge) }}>{ISSUE_LABEL[issue.code]}</span>
          {issue.reason}
          {issue.severity === "review" && issue.pageIndices.length > 0 && issue.pageIndices.length <= 4 && (
            <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
              {issue.pageIndices.map((p) => (
                <Thumb key={p} src={thumb(p)} caption={`p.${p + 1}`} />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const ISSUE_LABEL: Record<Issue["code"], string> = {
  missing_faces: "빠진 면",
  duplicate_face: "중복 스캔",
  reordered: "순서 재정렬",
  total_mismatch: "전체 면 수 불일치",
  foreign_exam: "다른 시험지 섞임",
  unparseable_qr: "모르는 QR",
  face_before_first_cover: "표지 앞의 면",
  no_cover: "표지 없는 사본",
  copies_mixed: "사본 섞임 재정렬",
  mixed_qr_format: "사본 번호 없는 면",
};

const SOURCE_LABEL = { faces: "면 검사", omr: "OMR", roster: "명단" } as const;

function Thumb({ src, caption }: { src: string; caption: string }) {
  return (
    <figure style={{ margin: 0, width: 96 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
      <img src={src} alt={caption} width={96} style={{ border: "1px solid var(--border)", display: "block" }} />
      <figcaption style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{caption}</figcaption>
    </figure>
  );
}

function Stat({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color: warn ? "#b00020" : undefined }}>{value}</div>
    </div>
  );
}

const field: React.CSSProperties = { display: "grid", gap: 6 };
const input: React.CSSProperties = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, font: "inherit" };
const card: React.CSSProperties = { background: "white", border: "1px solid var(--border)", borderRadius: 8, padding: 16 };
const notice: React.CSSProperties = { background: "#fff7e0", border: "1px solid #e0a000", borderRadius: 6, padding: "8px 12px" };
const h2: React.CSSProperties = { fontSize: 18, margin: 0 };
const cell: React.CSSProperties = { border: "1px solid #e3e3e3", padding: "2px 5px", textAlign: "right" };
const badge: React.CSSProperties = { fontSize: 12, padding: "2px 8px", borderRadius: 999, fontWeight: 600, whiteSpace: "nowrap" };
const okBadge: React.CSSProperties = { background: "#e6f4ea", color: "#1e7b34" };
const reviewBadge: React.CSSProperties = { background: "#fde8e8", color: "#b00020" };
const infoBadge: React.CSSProperties = { background: "#eef2fb", color: "#2357d9" };
const primaryButton: React.CSSProperties = { padding: "10px 14px", background: "var(--accent)", color: "white", border: 0, borderRadius: 6, font: "inherit", cursor: "pointer" };
