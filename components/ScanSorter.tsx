"use client";

import { useState } from "react";
import { Bundle, GroupResult, Issue, groupFaces } from "@/lib/bundle";
import type { ReadFace, ReadProgress } from "@/lib/scan/read-scan";

interface Result {
  fileName: string;
  faces: ReadFace[];
  grouped: GroupResult;
  seconds: number;
}

export default function ScanSorter() {
  const [file, setFile] = useState<File | null>(null);
  const [expectedCode, setExpectedCode] = useState("");
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onRun(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      const { readScan } = await import("@/lib/scan/read-scan");
      const t0 = performance.now();
      const faces = await readScan(await file.arrayBuffer(), setProgress);
      const grouped = groupFaces(faces, expectedCode.trim().toUpperCase() || undefined);
      setResult({ fileName: file.name, faces, grouped, seconds: (performance.now() - t0) / 1000 });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: 24, marginTop: 24 }}>
      <form onSubmit={onRun} style={{ display: "flex", gap: 16, alignItems: "end", flexWrap: "wrap" }}>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontWeight: 600 }}>스캔 PDF</span>
          <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontWeight: 600 }}>시험 코드 (선택)</span>
          <input
            value={expectedCode}
            onChange={(e) => setExpectedCode(e.target.value)}
            placeholder="비우면 가장 많은 코드"
            style={{ padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, font: "inherit", fontFamily: "monospace" }}
          />
        </label>
        <button type="submit" disabled={!file || progress !== null} style={primaryButton}>
          {progress ? `읽는 중… ${progress.done}/${progress.total || "?"}` : "분류하기"}
        </button>
      </form>

      {error && <p style={{ color: "#b00020", margin: 0 }}>오류: {error}</p>}
      {result && <Results result={result} />}
    </div>
  );
}

function Results({ result }: { result: Result }) {
  const { grouped, faces } = result;
  const thumb = (i: number) => faces[i].thumbnail;
  const review = grouped.bundles.filter((b) => b.status === "needs_review").length;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section style={card}>
        <strong>{result.fileName}</strong>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 8 }}>
          <Stat label="시험 코드" value={grouped.examCode ?? "없음"} />
          <Stat label="스캔 면" value={faces.length} />
          <Stat label="학생 묶음" value={grouped.bundles.length} />
          <Stat label="확인 필요 묶음" value={review} warn={review > 0} />
          <Stat label="묶음 밖 문제" value={grouped.issues.length} warn={grouped.issues.length > 0} />
          <Stat label="빈 면 (건너뜀)" value={grouped.blankFaces.length} />
          <Stat label="처리 시간" value={`${result.seconds.toFixed(1)}초`} />
        </div>
      </section>

      {grouped.issues.length > 0 && (
        <section style={{ ...card, borderColor: "#e0a000" }}>
          <h2 style={h2}>묶음 밖 문제</h2>
          <IssueList issues={grouped.issues} thumb={thumb} />
        </section>
      )}

      {grouped.bundles.map((b) => (
        <BundleCard key={b.index} bundle={b} thumb={thumb} />
      ))}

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

function BundleCard({ bundle, thumb }: { bundle: Bundle; thumb: (i: number) => string }) {
  const ok = bundle.status === "ready";
  return (
    <section style={{ ...card, borderColor: ok ? "var(--border)" : "#d33" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={h2}>묶음 {bundle.index}</h2>
        <span style={{ ...badge, background: ok ? "#e6f4ea" : "#fde8e8", color: ok ? "#1e7b34" : "#b00020" }}>
          {ok ? "준비됨" : "확인 필요"}
        </span>
      </div>
      <p style={{ color: "var(--muted)", margin: "4px 0 12px" }}>
        표지 p.{bundle.coverPageIndex + 1} · 전체 {bundle.totalFaces}면 · 학생 번호는 3단계(OMR)에서 읽습니다
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {bundle.orderedPageIndices.map((p, i) => (
          <Thumb key={p} src={thumb(p)} caption={`${faceOf(bundle, p) ?? i + 1}면 · p.${p + 1}`} />
        ))}
      </div>
      {bundle.issues.length > 0 && <IssueList issues={bundle.issues} thumb={thumb} />}
    </section>
  );
}

function faceOf(bundle: Bundle, pageIndex: number): number | undefined {
  for (const [face, pages] of Object.entries(bundle.facePages)) if (pages.includes(pageIndex)) return Number(face);
}

function IssueList({ issues, thumb }: { issues: Issue[]; thumb: (i: number) => string }) {
  return (
    <ul style={{ margin: "12px 0 0", paddingLeft: 18, display: "grid", gap: 8 }}>
      {issues.map((issue, i) => (
        <li key={i}>
          <span style={{ ...badge, marginRight: 8, background: issue.severity === "review" ? "#fde8e8" : "#eef2fb", color: issue.severity === "review" ? "#b00020" : "#2357d9" }}>
            {ISSUE_LABEL[issue.code]}
          </span>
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
};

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

const card: React.CSSProperties = { background: "white", border: "1px solid var(--border)", borderRadius: 8, padding: 16 };
const h2: React.CSSProperties = { fontSize: 18, margin: 0 };
const badge: React.CSSProperties = { fontSize: 12, padding: "2px 8px", borderRadius: 999, fontWeight: 600, whiteSpace: "nowrap" };
const primaryButton: React.CSSProperties = { padding: "10px 14px", background: "var(--accent)", color: "white", border: 0, borderRadius: 6, font: "inherit", cursor: "pointer" };
