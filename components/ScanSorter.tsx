"use client";

import { zipSync } from "fflate";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { GroupResult, Issue, groupFaces } from "@/lib/bundle";
import { ROOT_FOLDER, studentFolderName } from "@/lib/deliver";
import { planExports } from "@/lib/export-plan";
import { DEFAULT_QR_CORNER, QrCorner } from "@/lib/layout";
import { readColumns } from "@/lib/omr/decide";
import { fillsCsv, summarizeFills } from "@/lib/omr/debug";
import type { OmrResult } from "@/lib/omr/measure";
import { OMR_THRESHOLDS } from "@/lib/omr/thresholds";
import { ReviewItem, buildReview, resolveStudent } from "@/lib/review";
import { issueText, missingFaceNumbers, reviewText } from "@/lib/review-text";
import { Student, missingStudents, parseRoster, studentLabel } from "@/lib/roster";
import { useSavedRoster } from "@/lib/roster-store";
import type { ReadFace, ReadProgress } from "@/lib/scan/read-scan";
import { buildStudentPdf } from "@/lib/student-pdf";
import { connectGoogle, currentToken } from "@/lib/google/session";
import { UploadList, UploadStatus, uploadAll } from "./DrivePanel";
import { PageViewer, ViewerContext, useOpenViewer } from "./PageViewer";
import { Bubble, FileIcon, LockIcon, PageHead, Status, Switch, pad2 } from "./ui";

interface Result {
  fileName: string;
  scan: ArrayBuffer;
  qrCorner: QrCorner;
  faces: ReadFace[];
  grouped: GroupResult;
  roster: Student[];
  items: ReviewItem[];
  seconds: number;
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

const CORNERS: { value: QrCorner; label: string }[] = [
  { value: "bottom-right", label: "오른쪽 아래" },
  { value: "top-right", label: "오른쪽 위" },
  { value: "bottom-left", label: "왼쪽 아래" },
];

export default function ScanSorter() {
  const saved = useSavedRoster();
  const [rosterFile, setRosterFile] = useState<File | null>(null);
  const [expectedCode, setExpectedCode] = useState("");
  const [qrCorner, setQrCorner] = useState<QrCorner>(DEFAULT_QR_CORNER);
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const [readingName, setReadingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasRoster = rosterFile !== null || saved.students.length > 0;

  async function run(file: File | undefined) {
    if (!file) return;
    if (file.type && file.type !== "application/pdf") {
      setError("PDF 파일만 넣을 수 있어요.");
      return;
    }
    setError(null);
    setResult(null);
    setReadingName(file.name);
    setProgress({ done: 0, total: 0 });
    try {
      const rosterParse = rosterFile ? parseRoster(await rosterFile.text()) : { students: saved.students, errors: [] };
      if (rosterParse.errors.length > 0) throw new Error(`명단 CSV: ${rosterParse.errors.join("; ")}`);
      const { readScan } = await import("@/lib/scan/read-scan");
      const t0 = performance.now();
      const scan = await file.arrayBuffer();
      // pdf.js may transfer (detach) the buffer it is given, so it gets a copy.
      const faces = await readScan(scan.slice(0), setProgress);
      const grouped = groupFaces(faces, expectedCode.trim().toUpperCase() || undefined);
      const omrByPage = new Map<number, OmrResult>();
      for (const f of faces) if (f.omr) omrByPage.set(f.pageIndex, f.omr);
      const items = buildReview(grouped, omrByPage, rosterParse.students, OMR_THRESHOLDS);
      setResult({ fileName: file.name, scan, qrCorner, faces, grouped, roster: rosterParse.students, items, seconds: (performance.now() - t0) / 1000 });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProgress(null);
    }
  }

  const fileInput = (
    <input ref={fileRef} type="file" accept="application/pdf" className="sr-only" aria-label="스캔 PDF" onChange={(e) => { run(e.target.files?.[0]); e.target.value = ""; }} />
  );
  const reset = () => { setResult(null); setError(null); };

  return (
    <>
      <PageHead
        step="02"
        stage="채점 후"
        title="스캔 분류"
        lead="학생별 묶음을 검토하고, 확인된 답안지만 내보내세요."
        action={result && <button type="button" className="btn" onClick={reset}>스캔 PDF 바꾸기</button>}
      />
      {fileInput}

      {progress && (
        <section className="card stack" style={{ maxWidth: 560 }} aria-live="polite">
          <Status kind="muted">진행 중</Status>
          <h2 className="card-title">면 읽는 중</h2>
          <p className="muted" style={{ margin: 0 }}>{readingName} · QR과 표지의 학생 번호를 읽고 있어요. 이 탭을 열어 두세요.</p>
          <Dots done={progress.done} total={progress.total} />
        </section>
      )}

      {!progress && error && (
        <section className="card stack pen-mark" style={{ maxWidth: 560 }} role="alert">
          <span className="status status-review"><Bubble filled={false} tone="warn" />읽기 오류</span>
          <h2 className="card-title">PDF를 읽을 수 없어요</h2>
          <p className="muted" style={{ margin: 0 }}>파일이 손상되었거나 암호로 보호되어 있을 수 있어요. PDF가 열리는지 확인한 뒤 다시 올려 주세요.</p>
          <p className="note" style={{ margin: 0 }}>{error}</p>
          <div><button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>다른 PDF 선택</button></div>
        </section>
      )}

      {!progress && !error && !result && (
        <section className="card stack" style={{ maxWidth: 640 }}>
          <Status kind="muted">대기</Status>
          <h2 className="card-title">스캔 PDF를 올려 주세요</h2>
          <p className="muted" style={{ margin: 0 }}>채점한 답안지를 한 파일로 스캔해 올리면 학생별로 분류해요.</p>
          <div
            className={`dropzone${dragOver ? " is-over" : ""}`}
            style={{ justifyItems: "center", padding: 20, textAlign: "center" }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (hasRoster) run(e.dataTransfer.files[0]); }}
          >
            <span className="muted" style={{ fontSize: 14 }}>PDF를 여기에 끌어 놓으세요</span>
            <button type="button" className="btn btn-primary" disabled={!hasRoster} onClick={() => fileRef.current?.click()}>스캔 PDF 선택</button>
          </div>
          <p className="note" style={{ margin: 0, background: "var(--tint)", padding: "4px 8px", borderRadius: "var(--radius)" }}>
            {hasRoster
              ? rosterFile
                ? `명단: ${rosterFile.name} (이번 분류에만 사용)`
                : `명단: 저장된 학생 ${saved.students.length}명과 비교해요.`
              : <>학생 명단이 없어요. <Link href="/students">학생 명단</Link>에서 만들거나 아래에서 CSV를 고르세요.</>}
            {" "}Google 연결 없이 스캔 분류를 시작할 수 있어요.
          </p>
          <details>
            <summary className="note" style={{ cursor: "pointer" }}>설정 (QR 위치, 시험 코드, 명단 CSV)</summary>
            <div className="stack" style={{ marginTop: 12 }}>
              <label className="field">
                <span className="field-label">양식의 QR 위치</span>
                <select className="select" value={qrCorner} onChange={(e) => setQrCorner(e.target.value as QrCorner)}>
                  {CORNERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">시험 코드 (선택)</span>
                <input className="input mono" value={expectedCode} onChange={(e) => setExpectedCode(e.target.value)} placeholder="비우면 가장 많이 나온 코드" />
              </label>
              <label className="field">
                <span className="field-label">명단 CSV (선택)</span>
                <input type="file" accept=".csv,text/csv" aria-label="명단 CSV" onChange={(e) => setRosterFile(e.target.files?.[0] ?? null)} />
                <span className="field-hint">고르면 저장된 명단 대신 이번 분류에만 써요.</span>
              </label>
            </div>
          </details>
        </section>
      )}

      {result && !progress && <Results key={result.fileName + result.seconds} result={result} />}
    </>
  );
}

function Dots({ done, total }: { done: number; total: number }) {
  const n = 20;
  const filled = total > 0 ? Math.round((done / total) * n) : 0;
  return (
    <div className="dots" role="progressbar" aria-valuenow={done} aria-valuemax={total || undefined}>
      {Array.from({ length: n }, (_, i) => <Bubble key={i} filled={i < filled} size={9} />)}
      <span style={{ marginLeft: 6 }}>{done}/{total || "?"}</span>
    </div>
  );
}

function Results({ result }: { result: Result }) {
  const { grouped, faces, items, roster } = result;
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<Set<number>>(new Set());
  const [outsideAck, setOutsideAck] = useState(false);
  const [viewer, setViewer] = useState<{ pages: number[]; at: number } | null>(null);
  const openViewer = useCallback((pages: number[], at: number) => setViewer({ pages, at }), []);
  const closeViewer = useCallback(() => setViewer(null), []);
  const pageCaption = useMemo(() => {
    const m = new Map<number, string>();
    for (const it of items) {
      for (const [face, ps] of Object.entries(it.bundle.facePages)) {
        const who = resolveStudent(it, undefined) ?? it.readId ?? `묶음 ${it.bundle.index}`;
        for (const p of ps) m.set(p, `${who} · ${face}/${it.bundle.totalFaces}면 · p.${p + 1}`);
      }
    }
    return (p: number) => m.get(p) ?? `p.${p + 1}`;
  }, [items]);

  const resolved = useMemo(() => new Map(items.map((it) => [it.bundle.index, resolveStudent(it, choices[it.bundle.index])])), [items, choices]);
  const conflicts = useMemo(() => {
    const byId = new Map<string, number[]>();
    for (const [b, id] of resolved) if (id) byId.set(id, [...(byId.get(id) ?? []), b]);
    return new Map([...byId].filter(([, bs]) => bs.length > 1));
  }, [resolved]);
  // A review bundle whose cover still gave a full ID probably belongs to that
  // student, so they are not listed as missing while the bundle is unsettled.
  const missing = missingStudents([...resolved.values(), ...items.map((it) => it.readId)], roster);

  // A bundle is shown as a card while a person still has to look at it.
  const needsCard = (it: ReviewItem) => it.status === "needs_review" || editing.has(it.bundle.index) || conflicts.has(resolved.get(it.bundle.index) ?? "");
  const cards = items.filter(needsCard);
  const readyRows = items.filter((it) => !needsCard(it));
  const settled = items.filter((it) => {
    const id = resolved.get(it.bundle.index);
    return id && !conflicts.has(id) && roster.some((s) => s.id === id);
  }).length;
  const unsettled = items.length - settled;
  const exportable = grouped.issues.filter((i) => i.severity === "review").length === 0 || outsideAck;
  const outside = grouped.issues.filter((i) => i.severity === "review");
  const fixes = autoFixes(items, faces);

  return (
    <ViewerContext.Provider value={openViewer}>
      <section className="card row" style={{ padding: 15 }}>
        <FileIcon />
        <span style={{ fontSize: 14 }}>{result.fileName}</span>
        <span className="spacer" />
        <Status kind="ready">{faces.length}면 읽기 완료</Status>
        <span className="note">{result.seconds.toFixed(1)}초 · 브라우저에서 처리됨</span>
      </section>

      <section className="stats" aria-label="분류 요약">
        <Stat label="준비됨" value={settled} kind="ready" />
        <Stat label="확인 필요" value={unsettled} kind={unsettled > 0 ? "alert" : "ready"} />
        <Stat label="누락" value={missing.length} kind={missing.length > 0 ? "alert" : "ready"} />
        <Stat label="빈 면 제외" value={grouped.blankFaces.length} kind="quiet" />
      </section>

      {OMR_THRESHOLDS === null && (
        <p className="alert-strip pen-mark" style={{ margin: 0 }}>OMR 기준값(FILL_THRESHOLD, MARGIN)이 아직 없어 모든 묶음이 확인 필요예요.</p>
      )}

      {missing.length > 0 && (
        <section className="alert-strip pen-mark" aria-label="누락 학생">
          <span className="status status-review" style={{ fontSize: 16 }}><Bubble filled={false} tone="warn" />누락 학생 {missing.length}명</span>
          {missing.map((s) => (
            <span key={s.id} className="student-id">
              <span className="mono">{s.id}</span>
              <b>{s.name}</b>
            </span>
          ))}
          <span className="warn spacer" style={{ fontSize: 14 }}>{missing.length === 1 ? "이 학생의" : "이 학생들의"} 답안지가 스캔에 없어요.</span>
        </section>
      )}

      {outside.length > 0 && (
        <section className="card stack pen-mark" style={{ background: "var(--warn-bg)" }}>
          <span className="status status-review" style={{ fontSize: 16 }}><Bubble filled={false} tone="warn" />묶음 밖 문제 {outside.length}건</span>
          <IssueList issues={outside} faces={faces} />
          <label className="row" style={{ fontSize: 14 }}>
            <input type="checkbox" checked={outsideAck} onChange={(e) => setOutsideAck(e.target.checked)} />
            위 면들을 확인했어요. 이 면들은 어느 학생 PDF에도 들어가지 않아요.
          </label>
        </section>
      )}

      <div className="review-layout">
        <div className="stack" style={{ gap: 12 }}>
          <h2 className="section-title">학생별 묶음 <small>{items.length}묶음</small></h2>
          {cards.map((it) => (
            <ReviewCard
              key={it.bundle.index}
              item={it}
              items={items}
              faces={faces}
              roster={roster}
              choice={choices[it.bundle.index]}
              onChoose={(id) => setChoices((c) => ({ ...c, [it.bundle.index]: id }))}
              conflictWith={(() => {
                const id = resolved.get(it.bundle.index);
                return id ? conflicts.get(id)?.filter((b) => b !== it.bundle.index) : undefined;
              })()}
            />
          ))}

          {readyRows.length > 0 && (
            <>
              <h3 className="section-title" style={{ fontSize: 19, lineHeight: "28px", marginTop: 4 }}>준비됨 <small>{readyRows.length}묶음</small></h3>
              <div className="table-scroll" style={{ border: "1px solid var(--line)", borderRadius: "var(--radius)" }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 66, paddingLeft: 13, fontSize: 12, height: 34 }}>표지</th>
                      <th style={{ width: 114, fontSize: 12, height: 34 }}>번호</th>
                      <th style={{ fontSize: 12, height: 34 }}>이름</th>
                      <th style={{ width: 110, fontSize: 12, height: 34 }}>스캔 면</th>
                      <th style={{ width: 150, fontSize: 12, height: 34 }}>상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readyRows.map((it) => {
                      const id = resolved.get(it.bundle.index)!;
                      const s = roster.find((r) => r.id === id);
                      const cover = faces[it.bundle.coverPageIndex ?? it.bundle.orderedPageIndices[0]];
                      return (
                        <tr key={it.bundle.index}>
                          <td style={{ paddingLeft: 13, height: 46 }}>
                            <button type="button" className="thumb-button" title="크게 보기" onClick={() => openViewer(it.bundle.orderedPageIndices, 0)}>
                              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
                              <img className="thumb" src={cover.thumbnail} alt={`묶음 ${it.bundle.index} 표지`} width={27} height={35} style={{ objectFit: "cover" }} />
                            </button>
                          </td>
                          <td><span className="mono" style={{ fontSize: 26, lineHeight: "32px" }}>{id}</span></td>
                          <td><b>{s?.name ?? "?"}</b>{it.bundle.copy !== undefined && <span className="note"> · 사본 {it.bundle.copy}</span>}</td>
                          <td className="note">{it.bundle.orderedPageIndices.length}/{it.bundle.totalFaces}면</td>
                          <td>
                            <span className="row" style={{ flexWrap: "nowrap", justifyContent: "space-between" }}>
                              <Status kind="ready">준비됨</Status>
                              <button
                                type="button"
                                className="btn"
                                style={{ minHeight: 28, padding: "0 6px", fontSize: 12, fontWeight: 400 }}
                                aria-label={`${id} 학생 바꾸기`}
                                onClick={() => setEditing((e) => new Set(e).add(it.bundle.index))}
                              >
                                바꾸기
                              </button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {fixes.length > 0 && (
            <ul className="note" style={{ listStyle: "none", padding: 0, margin: "4px 0 0", display: "grid", gap: 3, borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
              {fixes.map((f) => <li key={f}>{f}</li>)}
            </ul>
          )}
        </div>

        <ExportPanel
          key={JSON.stringify(choices)}
          result={result}
          choices={choices}
          locked={!exportable}
          summary={{ settled, unsettled, missing: missing.length }}
        />
      </div>

      <details className="card">
        <summary style={{ fontWeight: 700, cursor: "pointer" }}>자세히: OMR 측정값과 빈 면</summary>
        <OmrDebug faces={faces} />
        {grouped.blankFaces.length > 0 && (
          <div className="stack" style={{ marginTop: 16 }}>
            <b>QR 없는 면 (빈 면으로 보고 건너뜀)</b>
            <p className="note" style={{ margin: 0 }}>어두운 픽셀 비율을 함께 보여 줘요. 내용이 있는데 여기 있다면 QR을 못 읽은 면이에요.</p>
            <div className="row">
              {grouped.blankFaces.map((f) => (
                <Thumb key={f.pageIndex} page={f.pageIndex} group={grouped.blankFaces.map((b) => b.pageIndex)} src={faces[f.pageIndex].thumbnail} caption={`p.${f.pageIndex + 1} · ${((f.inkRatio ?? 0) * 100).toFixed(2)}%`} />
              ))}
            </div>
          </div>
        )}
      </details>
      {viewer && <PageViewer key={`${viewer.pages.join(",")}@${viewer.at}`} scan={result.scan} pages={viewer.pages} at={viewer.at} caption={pageCaption} onClose={closeViewer} />}
    </ViewerContext.Provider>
  );
}

/** Notes for what was fixed automatically, shown under the ready list. */
function autoFixes(items: ReviewItem[], faces: ReadFace[]): string[] {
  const out: string[] = [];
  const reordered = items.filter((it) => it.bundle.issues.some((i) => i.code === "reordered"));
  if (reordered.length) out.push(`면 순서가 섞여 있어 다시 정렬했어요 (${reordered.map((i) => `묶음 ${i.bundle.index}`).join(", ")})`);
  const mixed = items.filter((it) => it.bundle.issues.some((i) => i.code === "copies_mixed"));
  if (mixed.length) out.push(`섞인 사본을 사본 번호로 다시 묶었어요 (${mixed.map((i) => `사본 ${i.bundle.copy}`).join(", ")})`);
  const upside = faces.filter((f) => f.omr?.ok && f.omr.orientation === "upside-down").length;
  if (upside > 0) out.push(`거꾸로 스캔된 표지 ${upside}장을 바로 세워 읽었어요. 학생 PDF에서는 거꾸로 된 면을 모두 바로 세워요.`);
  return out;
}

function Stat({ label, value, kind }: { label: string; value: number; kind: "ready" | "alert" | "quiet" }) {
  return (
    <div className={`stat${kind === "alert" ? " stat-alert" : kind === "quiet" ? " stat-quiet" : ""}`}>
      <Status kind={kind === "alert" ? "review" : kind === "quiet" ? "muted" : "ready"}>{label}</Status>
      <span className="stat-value">{pad2(value)}</span>
    </div>
  );
}

function ReviewCard(props: {
  item: ReviewItem;
  items: ReviewItem[];
  faces: ReadFace[];
  roster: Student[];
  choice: string | undefined;
  onChoose: (id: string) => void;
  conflictWith: number[] | undefined;
}) {
  const { item, items, faces, roster, choice, onChoose, conflictWith } = props;
  const { bundle } = item;
  const open = useOpenViewer();
  const text = reviewText(item, items, roster, OMR_THRESHOLDS);
  const student = resolveStudent(item, choice);
  const shownId = student ?? item.readId ?? (item.decision ? item.decision.columns.map((c, i) => (text.flaggedColumns.includes(i) ? "?" : String(c.darkestDigit))).join("") : "???");
  const guessed = !student && item.readId ? roster.find((s) => s.id === item.readId) : undefined;
  const name = roster.find((s) => s.id === student)?.name ?? guessed?.name;
  const omr = item.omr?.ok ? item.omr : null;
  const cover = faces[bundle.coverPageIndex ?? bundle.orderedPageIndices[0]];
  const settled = Boolean(student) && !conflictWith?.length;
  const missingFaces = missingFaceNumbers(item);
  const problems = text.problems.length > 0 ? text.problems : ["학생을 바꾸려면 아래에서 고르세요"];

  return (
    <section className={`card${settled ? "" : " pen-mark"}`} style={{ display: "grid", gap: 12 }} aria-label={`묶음 ${bundle.index}`}>
      <div className="row" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8, flexWrap: "nowrap", gap: 9 }}>
        <button type="button" className="thumb-button" title="크게 보기" onClick={() => open(bundle.orderedPageIndices, Math.max(0, bundle.orderedPageIndices.indexOf(cover.pageIndex)))}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
          <img className="thumb" src={cover.thumbnail} alt={`묶음 ${bundle.index} 표지`} width={38} height={49} style={{ objectFit: "cover" }} />
        </button>
        <div className="spacer" style={{ minWidth: 0 }}>
          <span className="student-id">
            <span className="mono" style={settled ? undefined : { color: "var(--ink)" }}>{shownId}</span>
            <b>{name ?? (student || item.readId ? "명단에 없음" : "")}</b>
          </span>
          <div className="note">
            {bundle.orderedPageIndices.length}/{bundle.totalFaces}면
            {bundle.copy !== undefined ? ` · 사본 ${bundle.copy}` : ""}
            {bundle.coverPageIndex === null ? " · 표지 없음" : ` · 표지 p.${bundle.coverPageIndex + 1}`}
            {choice ? " · 사람이 선택" : guessed ? " · 번호 추정" : ""}
          </div>
        </div>
        {settled ? <Status kind="ready">학생 확정</Status> : <Status kind="review">확인 필요</Status>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: omr ? "auto 1fr" : "1fr", gap: 14 }}>
        {omr && <OmrZoom fills={omr.fills} flagged={text.flaggedColumns} />}
        <div className="stack" style={{ gap: 8, alignContent: "start" }}>
          <b className={settled ? undefined : "warn"}>{problems[0]}</b>
          {problems.length > 1 && (
            <ul className="warn" style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
              {problems.slice(1).map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          <span className="muted" style={{ fontSize: 14 }}>{text.hint}</span>
          <select className="select select-strong" value={choice ?? ""} onChange={(e) => onChoose(e.target.value)} aria-label={`묶음 ${bundle.index} 학생 선택`}>
            <option value="">{item.status === "ready" ? `읽은 번호 그대로 (${item.readId})` : "학생 직접 선택"}</option>
            {roster.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {studentLabel(s, roster).replace(/^\d+ /, "")}{s.school ? ` · ${s.school}` : ""}{s.grade ? ` ${s.grade}학년` : ""}
              </option>
            ))}
          </select>
          {conflictWith && conflictWith.length > 0 ? (
            <span className="row warn" style={{ fontSize: 13, flexWrap: "nowrap" }}>
              <LockIcon />이 학생은 묶음 {conflictWith.map((b) => `#${b}`).join(", ")}에도 배정되어 있어요. 하나만 남겨야 내보낼 수 있어요.
            </span>
          ) : !settled ? (
            <span className="row muted" style={{ fontSize: 13, flexWrap: "nowrap" }}>
              <LockIcon />
              {missingFaces.length > 0
                ? `학생을 선택하기 전에는 내보낼 수 없어요. 선택하면 ${missingFaces.join(", ")}면 없이 내보내요.`
                : "학생을 선택하기 전에는 내보낼 수 없어요."}
            </span>
          ) : null}
          <details>
            <summary className="note" style={{ cursor: "pointer" }}>판정 이유와 면 보기</summary>
            {item.reasons.length > 0 && (
              <ul className="note" style={{ margin: "6px 0", paddingLeft: 18 }}>
                {item.reasons.map((r, i) => <li key={i}>[{SOURCE_LABEL[r.source]}] {r.text}</li>)}
              </ul>
            )}
            <div className="row" style={{ marginTop: 6 }}>
              {bundle.orderedPageIndices.map((p) => (
                <Thumb key={p} page={p} group={bundle.orderedPageIndices} src={faces[p].thumbnail} caption={`${faceOf(bundle.facePages, p)}면 · p.${p + 1}`} />
              ))}
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

const SOURCE_LABEL = { faces: "면 검사", omr: "OMR", roster: "명단" } as const;

/** The cover's ID bubbles redrawn from the measured fill ratios. */
function OmrZoom({ fills, flagged }: { fills: number[][]; flagged: number[] }) {
  const t = OMR_THRESHOLDS?.fillThreshold ?? 0.15;
  return (
    <div className="omr-zoom" aria-label="OMR 확대">
      <div className="omr-zoom-title">OMR 확대</div>
      <div className="omr-cols">
        {fills.map((col, c) => (
          <div key={c} className={`omr-col${flagged.includes(c) ? " is-flagged" : ""}`}>
            <span className="omr-col-head" style={flagged.includes(c) ? { color: "var(--warn)" } : undefined}>{["백", "십", "일"][c]}</span>
            {col.map((v, d) => {
              const marked = v >= t;
              const color = marked && flagged.includes(c) ? "var(--pen)" : "var(--navy)";
              return (
                <span key={d} className="omr-cell" title={`${d}: ${v.toFixed(2)}`}>
                  <span style={{ width: 6, textAlign: "right" }}>{d}</span>
                  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                    <circle cx="4" cy="4" r="3.4" fill={color} fillOpacity={Math.min(1, Math.max(0, v))} stroke={marked ? color : "var(--muted)"} strokeWidth="1" />
                  </svg>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function ExportPanel(props: {
  result: Result;
  choices: Record<number, string>;
  locked: boolean;
  summary: { settled: number; unsettled: number; missing: number };
}) {
  const { result, choices, locked, summary } = props;
  const [examName, setExamName] = useState("");
  const [includeCover, setIncludeCover] = useState(true);
  const [shareWithParents, setShareWithParents] = useState(true);
  const [emailParents, setEmailParents] = useState(true);
  const [senderName, setSenderName] = useState("");
  const [built, setBuilt] = useState<Built[] | null>(null);
  const [busy, setBusy] = useState<"zip" | "drive" | null>(null);
  const [upload, setUpload] = useState<Record<string, UploadStatus> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const plan = planExports(result.items, choices, result.roster, result.faces, {
    examName: examName || "x",
    includeCover,
    qrCorner: result.qrCorner,
  });
  const ready = plan.ok ? plan.exports.length : 0;
  const disabled = locked || !plan.ok || ready === 0 || !examName.trim() || busy !== null;

  async function build(): Promise<Built[]> {
    const p = planExports(result.items, choices, result.roster, result.faces, { examName: examName.trim(), includeCover, qrCorner: result.qrCorner });
    if (!p.ok) throw new Error(p.reasons.join("; "));
    const out: Built[] = [];
    for (const e of p.exports) {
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
    setBuilt(out);
    return out;
  }

  async function onZip() {
    setBusy("zip");
    setError(null);
    try {
      const out = built ?? (await build());
      const zip = zipSync(Object.fromEntries(out.map((b) => [b.fileName, b.bytes])), { level: 0 });
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${examName.trim()}_학생별.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function onDrive() {
    setBusy("drive");
    setError(null);
    try {
      // Ask for Google first, straight from the click, so the popup is not blocked.
      if (!currentToken()) await connectGoogle();
      const out = built ?? (await build());
      await uploadAll(out, (f, s) => setUpload((u) => ({ ...(u ?? {}), [f]: s })), { shareWithParents, emailParents: shareWithParents && emailParents, examName: examName.trim(), senderName: senderName.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const excluded = [summary.unsettled > 0 && `확인 필요 ${summary.unsettled}묶음`, summary.missing > 0 && `누락 학생 ${summary.missing}명`].filter(Boolean).join("과 ");
  const first = plan.ok ? plan.exports[0]?.student : undefined;

  return (
    <aside className="stack" style={{ gap: 12, position: "sticky", top: 16 }}>
      <section className="card stack" style={{ gap: 13 }}>
        <h2 className="card-title">내보내기</h2>
        <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: "22px" }}>
          {ready === 0 ? "아직 내보낼 수 있는 묶음이 없어요." : `준비된 ${ready}묶음만 내보낼 수 있어요.`}
          {excluded && ` ${excluded}은 제외돼요.`}
        </p>
        {locked && <p className="warn" style={{ margin: 0, fontSize: 14 }}>묶음 밖 문제를 확인했다고 체크해야 내보낼 수 있어요.</p>}
        {plan.ok && plan.held.length > 0 && (
          <details className="note">
            <summary style={{ cursor: "pointer" }}>제외된 묶음 {plan.held.length}개 이유</summary>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {plan.held.map((h) => <li key={h.bundleIndex}>묶음 {h.bundleIndex}: {h.reason}</li>)}
            </ul>
          </details>
        )}
        <label className="field">
          <span className="field-label">시험 이름</span>
          <input className="input" value={examName} onChange={(e) => { setExamName(e.target.value); setBuilt(null); }} placeholder="파일 이름에 들어가요" />
        </label>
        <div className="switch-row">
          <span>표지 포함</span>
          <Switch checked={includeCover} onChange={(v) => { setIncludeCover(v); setBuilt(null); }} label="표지 포함" />
        </div>
        <div className="switch-row" style={{ minHeight: 32 }}>
          <span>Drive 업로드 후 학부모에게 공유</span>
          <Switch checked={shareWithParents} onChange={setShareWithParents} label="Drive 업로드 후 학부모에게 공유" />
        </div>
        {shareWithParents && <span className="field-hint" style={{ marginTop: -8 }}>학부모 이메일 계정에 보기 권한을 주고, Google 계정이 아니라 실패하면 그 폴더만 링크로 공유해요. 테스트할 때는 명단에 내 이메일만 넣으세요.</span>}
        {shareWithParents && (
          <>
            <div className="switch-row" style={{ minHeight: 32 }}>
              <span>공유 뒤 학부모에게 이메일</span>
              <Switch checked={emailParents} onChange={setEmailParents} label="공유 뒤 학부모에게 이메일" />
            </div>
            <label className="field" style={{ gap: 4 }}>
              <span className="field-hint">보내는 사람 이름 (선택, 메일 제목과 카톡 문구 앞에 붙어요)</span>
              <input className="input" value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="예: 가짜영어학원" />
            </label>
          </>
        )}
        <button type="button" className="btn btn-primary btn-block" disabled={disabled} onClick={onZip}>
          {busy === "zip" ? "만드는 중…" : "학생별 PDF 받기 (zip)"}
        </button>
        <button type="button" className="btn btn-block" disabled={disabled} onClick={onDrive}>
          {busy === "drive" ? "올리는 중…" : "Google Drive에 올리기"}
        </button>
        {error && <p className="warn" style={{ margin: 0, fontSize: 14 }}>{error}</p>}
        {built?.some((b) => b.unknownOrientation.length > 0) && (
          <p className="note" style={{ margin: 0 }}>
            방향을 알 수 없어 그대로 둔 면: {built.filter((b) => b.unknownOrientation.length).map((b) => `${b.student.id} (${b.unknownOrientation.map((p) => `p.${p + 1}`).join(", ")})`).join(", ")}
          </p>
        )}
        {built && upload && <UploadList built={built} status={upload} />}
        {built && !upload && (
          <details className="note">
            <summary style={{ cursor: "pointer" }}>파일 하나씩 받기 ({built.length}개)</summary>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {built.map((b) => <li key={b.fileName}><a href={b.url} download={b.fileName}>{b.fileName}</a> · {b.pages}면</li>)}
            </ul>
          </details>
        )}
      </section>
      <section className="card" style={{ padding: 14, display: "grid", gap: 6 }}>
        <b style={{ fontSize: 15 }}>Google Drive 저장 경로</b>
        <span className="note">{ROOT_FOLDER}/{first ? studentFolderName(first.id, first.name) : "<번호>_<이름>"}/</span>
        <span className="note">같은 이름이어도 학생 번호로 폴더를 구분해요. 권한은 이 앱이 만든 파일만 다루는 drive.file뿐이에요.</span>
      </section>
    </aside>
  );
}

function FillTable({ fills }: { fills: number[][] }) {
  const cols = readColumns(fills);
  const cell: React.CSSProperties = { border: "1px solid var(--line)", padding: "2px 5px", textAlign: "right" };
  return (
    <table style={{ borderCollapse: "collapse", fontSize: 12, marginTop: 6 }} className="mono">
      <thead>
        <tr>
          <th />
          {[...Array(10).keys()].map((d) => <th key={d} style={cell}>{d}</th>)}
        </tr>
      </thead>
      <tbody>
        {fills.map((col, c) => (
          <tr key={c}>
            <th style={{ ...cell, textAlign: "left" }}>{["백", "십", "일"][c]}</th>
            {col.map((v, d) => (
              <td key={d} style={{ ...cell, background: `rgba(31, 58, 95, ${Math.min(1, v) * 0.5})`, fontWeight: d === cols[c].darkestDigit ? 700 : 400 }}>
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
    <div className="stack" style={{ marginTop: 12 }}>
      <p className="note" style={{ margin: 0 }}>채움 비율 = 원 안쪽의 평균 어두움. 0은 이 스캔의 종이색, 1은 이 스캔의 정렬 표식(인쇄된 검정)이에요.</p>
      {summary && (
        <ul style={{ margin: 0, fontSize: 14 }}>
          <li>칠한 칸으로 보이는 값 중 가장 연한 값 (min filled): <b>{summary.minDarkest.toFixed(3)}</b></li>
          <li>나머지 칸 중 가장 진한 값 (max empty): <b>{summary.maxOther.toFixed(3)}</b></li>
          <li>가장 작은 차이 (darkest − second): <b>{summary.minGap.toFixed(3)}</b></li>
        </ul>
      )}
      <a href={csvHref} download="omr_fills.csv">모든 칸 값 CSV로 받기</a>
      {covers.map((f) => (
        <div key={f.pageIndex}>
          <b>p.{f.pageIndex + 1}</b>{" "}
          {f.omr!.ok ? <FillTable fills={f.omr!.fills} /> : <span className="warn">측정 실패: {f.omr!.reason}</span>}
        </div>
      ))}
    </div>
  );
}

function faceOf(facePages: Record<number, number[]>, pageIndex: number): number | undefined {
  for (const [face, pages] of Object.entries(facePages)) if (pages.includes(pageIndex)) return Number(face);
}

function IssueList({ issues, faces }: { issues: Issue[]; faces: ReadFace[] }) {
  return (
    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 8 }}>
      {issues.map((issue, i) => (
        <li key={i}>
          <b>{issueText(issue)}</b>
          <div className="note">{issue.reason}</div>
          {issue.pageIndices.length > 0 && issue.pageIndices.length <= 4 && (
            <div className="row" style={{ marginTop: 6 }}>
              {issue.pageIndices.map((p) => <Thumb key={p} page={p} group={issue.pageIndices} src={faces[p].thumbnail} caption={`p.${p + 1}`} />)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A page thumbnail; click opens the full-size viewer on `group` (defaults to this page). */
function Thumb({ src, caption, page, group }: { src: string; caption: string; page: number; group?: number[] }) {
  const open = useOpenViewer();
  const pages = group ?? [page];
  return (
    <figure style={{ margin: 0, width: 96 }}>
      <button type="button" className="thumb-button" onClick={() => open(pages, Math.max(0, pages.indexOf(page)))} aria-label={`${caption} 크게 보기`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
        <img className="thumb" src={src} alt={caption} width={96} />
      </button>
      <figcaption className="note">{caption}</figcaption>
    </figure>
  );
}
