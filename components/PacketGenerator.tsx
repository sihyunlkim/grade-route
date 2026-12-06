"use client";

import { useEffect, useRef, useState } from "react";
import { generateExamCode } from "@/lib/exam-code";
import { generatePacket } from "@/lib/generate-packet";
import { DEFAULT_QR_CORNER, QrCorner } from "@/lib/layout";
import { renderPreviews } from "@/lib/pdf-preview";
import { FileIcon, Switch } from "./ui";

const FONT_URL = "/fonts/NotoSansKR-Regular-subset.ttf";

const CORNERS: { value: QrCorner; label: string }[] = [
  { value: "bottom-right", label: "오른쪽 아래" },
  { value: "top-right", label: "오른쪽 위" },
  { value: "bottom-left", label: "왼쪽 아래" },
];

let fontPromise: Promise<ArrayBuffer> | undefined;
function loadFont() {
  fontPromise ??= fetch(FONT_URL).then((r) => {
    if (!r.ok) throw new Error(`font load failed: ${r.status}`);
    return r.arrayBuffer();
  });
  return fontPromise;
}

interface Preview {
  images: { src: string; label: string }[];
  originalFaces: number;
  physicalFaces: number;
  totalFaces: number;
}

export default function PacketGenerator() {
  const [examName, setExamName] = useState("");
  // Made in the browser on first preview (never during prerender) and kept for this page.
  const codeRef = useRef("");
  const [examCode, setExamCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [originalBytes, setOriginalBytes] = useState<ArrayBuffer | null>(null);
  const [corner, setCorner] = useState<QrCorner>(DEFAULT_QR_CORNER);
  const [duplex, setDuplex] = useState(false);
  const [copies, setCopies] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const copyCount = copies.trim() === "" ? 0 : Number(copies);
  const copiesInvalid = copies.trim() !== "" && !(Number.isInteger(copyCount) && copyCount >= 1 && copyCount <= 999);

  async function pickFile(f: File | undefined) {
    if (!f) return;
    if (f.type && f.type !== "application/pdf") {
      setError("PDF 파일만 넣을 수 있어요.");
      return;
    }
    setError(null);
    setFile(f);
    setOriginalBytes(await f.arrayBuffer());
  }

  // Redraw the preview shortly after any setting changes. Previews use one
  // copy even when many are asked for; saving builds every copy.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        codeRef.current ||= generateExamCode();
        setExamCode(codeRef.current);
        const res = await generatePacket({
          examName: examName.trim() || "시험 이름",
          examCode: codeRef.current,
          originalPdf: originalBytes ? originalBytes.slice(0) : undefined,
          fontBytes: await loadFont(),
          qrCorner: corner,
          duplex,
          copies: copiesInvalid ? 0 : Math.min(copyCount, 1),
        });
        const firstOriginal = duplex ? 2 : 1;
        const hasOriginal = res.totalFaces > 1;
        const srcs = await renderPreviews(res.pdf, hasOriginal ? [0, firstOriginal] : [0], 436);
        if (cancelled) return;
        setPreview({
          images: srcs.map((src, i) => ({ src, label: i === 0 ? "01  표지" : "02  원본 첫 면" })),
          originalFaces: res.totalFaces - 1,
          physicalFaces: res.physicalFaces,
          totalFaces: res.totalFaces,
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [examName, originalBytes, corner, duplex, copyCount, copiesInvalid]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (copiesInvalid || !examCode) return;
    setBusy(true);
    setError(null);
    try {
      const res = await generatePacket({
        examName: examName.trim(),
        examCode,
        originalPdf: originalBytes ? originalBytes.slice(0) : undefined,
        fontBytes: await loadFont(),
        qrCorner: corner,
        duplex,
        copies: copyCount,
      });
      const fileName = `${examCode}_${examName.trim().replace(/[\\/:*?"<>|\s]+/g, "_")}_인쇄용.pdf`;
      const url = URL.createObjectURL(new Blob([res.pdf as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setSaved(
        res.sets > 1
          ? `${fileName} 저장됨. 사본 ${res.sets}세트, 전체 ${res.physicalFaces}면이에요. 이 파일을 한 번만 인쇄하세요.`
          : `${fileName} 저장됨. ${res.physicalFaces}면이에요. 학생 수만큼 인쇄하세요.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="two-col" style={{ gridTemplateColumns: "minmax(260px, 280px) 1fr" }}>
      <form onSubmit={onSave} className="card stack" style={{ gap: 16 }}>
        <h2 style={{ margin: 0, fontSize: 21, lineHeight: "31px" }}>인쇄 설정</h2>

        <div
          className={`dropzone${dragOver ? " is-over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files[0]); }}
        >
          <span className="field-label" style={{ fontSize: 14 }}>원본 시험지 PDF</span>
          {file ? (
            <>
              <span className="row" style={{ fontWeight: 700, flexWrap: "nowrap" }}>
                <FileIcon />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
              </span>
              {preview && <span className="note">원본 {preview.originalFaces}면</span>}
            </>
          ) : (
            <span className="note">비워 두면 표지만 만들어요. 파일은 브라우저 밖으로 나가지 않아요.</span>
          )}
          <input ref={fileRef} type="file" accept="application/pdf" className="sr-only" aria-label="원본 시험지 PDF" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{file ? "PDF 바꾸기" : "PDF 선택"}</button>
          {file && (
            <button type="button" className="btn" style={{ fontWeight: 400, minHeight: 32, fontSize: 13 }} onClick={() => { setFile(null); setOriginalBytes(null); }}>
              원본 빼고 표지만
            </button>
          )}
        </div>

        <label className="field">
          <span className="field-label">시험 이름</span>
          <input className="input" required value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="예: 가짜 중간고사" />
        </label>

        <label className="field">
          <span className="field-label">QR 위치</span>
          <select className="select" value={corner} onChange={(e) => setCorner(e.target.value as QrCorner)}>
            {CORNERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <span className="field-hint">선택한 위치에 모든 인쇄면의 QR이 찍혀요.</span>
        </label>

        <div className="field">
          <div className="switch-row">
            <span>양면 인쇄</span>
            <Switch checked={duplex} onChange={setDuplex} label="양면 인쇄" />
          </div>
          {duplex && <span className="field-hint">표지 뒤와 홀수 면 끝에 빈 면을 넣어 다음 학생 표지가 앞면에 오게 해요.</span>}
        </div>

        <label className="field">
          <span className="field-label">사본 수 (선택)</span>
          <input className="input" type="number" min={1} max={999} value={copies} onChange={(e) => setCopies(e.target.value)} placeholder="비워 두면 공용 1세트" aria-invalid={copiesInvalid || undefined} />
          <span className={`field-hint${copiesInvalid ? " warn" : ""}`}>
            {copiesInvalid ? "1에서 999 사이 숫자를 넣어 주세요." : "사본 수를 입력하면 사본마다 번호를 붙여요. 표지가 빠지거나 종이가 섞여도 정확히 묶여요."}
          </span>
        </label>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy || copiesInvalid}>
          {busy ? "만드는 중…" : "인쇄용 PDF 저장"}
        </button>
        {saved && <p className="note" style={{ margin: 0 }}>{saved}</p>}
        {error && <p className="warn" style={{ margin: 0, fontSize: 14 }}>오류: {error}</p>}
      </form>

      <section className="card stack" style={{ gap: 16 }}>
        <div className="row">
          <h2 className="spacer" style={{ margin: 0, fontSize: 21, lineHeight: "31px" }}>인쇄 미리보기</h2>
          {preview && <span className="note">시험 코드 <span className="mono" style={{ color: "var(--navy)" }}>{examCode}</span></span>}
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          {preview
            ? `표지 1면${preview.originalFaces > 0 ? ` + 원본 ${preview.originalFaces}면` : ""} · 총 ${preview.totalFaces}면${preview.physicalFaces !== preview.totalFaces ? ` (빈 면 포함 인쇄 ${preview.physicalFaces}면)` : ""}${copyCount > 1 && !copiesInvalid ? ` · 사본 ${copyCount}세트` : ""}`
            : "미리보기를 만드는 중…"}
        </p>
        <div className="preview-stage">
          {preview?.images.map((img) => (
            <figure key={img.label} className="preview-page" style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL render */}
              <img src={img.src} alt={img.label} />
              <figcaption className="eyebrow" style={{ letterSpacing: 0 }}>{img.label}</figcaption>
            </figure>
          ))}
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>QR과 모서리 정렬 마크가 잘리지 않도록 실제 크기(100%)로 인쇄하세요.</p>
      </section>
    </div>
  );
}
