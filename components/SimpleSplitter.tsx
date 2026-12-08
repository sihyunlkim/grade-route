"use client";

import { zipSync } from "fflate";
import { useEffect, useMemo, useRef, useState } from "react";
import { renderPreviews } from "@/lib/pdf-preview";
import { isBlankStudent } from "@/lib/roster";
import { useSavedRoster } from "@/lib/roster-store";
import { chunkFileName, mergeInputs, naturalCompare, planChunks, splitMerged, type SplitInput } from "@/lib/simple-split";
import { Switch } from "./ui";

/** Photos larger than this (long side, px) are scaled down before going into the PDF. */
const PHOTO_MAX_PX = 2400;

/** Decode a photo upright (EXIF orientation applied by the browser) and re-encode it as JPEG. */
async function photoToJpeg(file: File): Promise<Uint8Array> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`${file.name}: 이 브라우저에서 열 수 없는 사진 형식이에요. JPG나 PNG로 바꿔서 올려 주세요.`);
  }
  const scale = Math.min(1, PHOTO_MAX_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error(`${file.name}: 사진을 변환하지 못했어요.`);
  return new Uint8Array(await blob.arrayBuffer());
}

async function toInput(file: File): Promise<SplitInput> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf) return { kind: "pdf", bytes: new Uint8Array(await file.arrayBuffer()) };
  return { kind: "jpg", bytes: await photoToJpeg(file) };
}

export default function SimpleSplitter() {
  const [files, setFiles] = useState<File[]>([]);
  const [perStudent, setPerStudent] = useState("4");
  const [examName, setExamName] = useState("");
  const [useRoster, setUseRoster] = useState(false);
  const [merged, setMerged] = useState<{ bytes: Uint8Array; pages: number } | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [busy, setBusy] = useState<null | "reading" | "zip">(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { students } = useSavedRoster();
  const roster = useMemo(() => students.filter((s) => !isBlankStudent(s)), [students]);

  const n = Number(perStudent);
  const nValid = Number.isInteger(n) && n >= 1 && n <= 200;
  const plan = useMemo(() => (merged && nValid ? planChunks(merged.pages, n) : null), [merged, n, nValid]);
  const names = useRoster && roster.length > 0 ? roster : undefined;

  function addFiles(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => /\.(pdf|png|jpe?g|heic|heif|webp)$/i.test(f.name) || f.type.startsWith("image/") || f.type === "application/pdf");
    setFiles((prev) => {
      const byName = new Map(prev.map((f) => [f.name, f]));
      picked.forEach((f) => byName.set(f.name, f));
      return [...byName.values()].sort((a, b) => naturalCompare(a.name, b.name));
    });
  }

  // Merge every file into one PDF whenever the file list changes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setMerged(null);
      setThumbs([]);
      setError(null);
      if (files.length === 0) return;
      setBusy("reading");
      try {
        const inputs: SplitInput[] = [];
        for (const f of files) inputs.push(await toInput(f));
        const bytes = await mergeInputs(inputs);
        const { PDFDocument } = await import("pdf-lib");
        const pages = (await PDFDocument.load(bytes)).getPageCount();
        if (!cancelled) setMerged({ bytes, pages });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);

  // First page of every chunk, so a person can see where each cut lands.
  useEffect(() => {
    let cancelled = false;
    if (!merged || !plan) return;
    const t = setTimeout(async () => {
      try {
        const urls = await renderPreviews(merged.bytes, plan.chunks.map((c) => c.start), 140);
        if (!cancelled) setThumbs(urls);
      } catch {
        /* previews are a convenience; the split still works without them */
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [merged, plan]);

  async function onZip() {
    if (!merged || !plan) return;
    setBusy("zip");
    setError(null);
    try {
      const out = await splitMerged(merged.bytes, plan, examName.trim(), names);
      const zip = zipSync(Object.fromEntries(out.map((o) => [o.fileName, o.bytes])), { level: 0 });
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${examName.trim() || "묶음"}_${n}장씩.zip`;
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

  const rosterMismatch = names && plan && names.length !== plan.chunks.length;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" style={{ display: "grid", gap: 16 }}>
        <div
          className={`dropzone${dragOver ? " is-over" : ""}`}
          style={{ justifyItems: "center", padding: 20, textAlign: "center" }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        >
          <span className="muted" style={{ fontSize: 14 }}>스캔 PDF나 사진(JPG, PNG)을 여기에 끌어 놓으세요. 여러 개도 돼요.</span>
          <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>파일 선택</button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="application/pdf,image/*"
            hidden
            onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
          />
        </div>

        {files.length > 0 && (
          <div className="field">
            <span className="field-label">파일 순서 ({files.length}개, 이름순)</span>
            <ol style={{ margin: 0, paddingLeft: 22, display: "grid", gap: 4, fontSize: 14 }}>
              {files.map((f) => (
                <li key={f.name}>
                  <span className="mono">{f.name}</span>{" "}
                  <button type="button" className="btn btn-danger" style={{ minHeight: 26, padding: "0 8px", fontSize: 12 }} onClick={() => setFiles((p) => p.filter((x) => x !== f))}>
                    빼기
                  </button>
                </li>
              ))}
            </ol>
            <span className="field-hint">이 순서대로 이어 붙인 뒤 잘라요. 사진은 한 장이 한 면이 돼요.</span>
          </div>
        )}

        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <label className="field">
            <span className="field-label">한 학생당 장수</span>
            <input className="input" type="number" min={1} max={200} value={perStudent} onChange={(e) => setPerStudent(e.target.value)} aria-invalid={!nValid || undefined} />
            {!nValid && <span className="field-hint" style={{ color: "var(--warn)" }}>1 이상의 정수를 넣어 주세요.</span>}
          </label>
          <label className="field">
            <span className="field-label">시험 이름 (파일 이름에 들어가요)</span>
            <input className="input" value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="예: 12월 단원평가" />
          </label>
          <div className="field">
            <span className="field-label">명단 순서로 이름 붙이기</span>
            <Switch checked={useRoster} onChange={setUseRoster} label="명단 순서로 이름 붙이기" />
            <span className="field-hint">
              {roster.length > 0 ? `저장된 명단 ${roster.length}명의 순서대로 붙여요. 스캔도 같은 순서여야 해요.` : "저장된 명단이 없어서 번호로만 붙여요."}
            </span>
          </div>
        </div>

        <p className="note" style={{ margin: 0, background: "var(--warn-bg)", padding: "8px 10px", borderRadius: "var(--radius)" }}>
          QR과 표지 번호 없이 순서만으로 잘라요. 한 장이 빠지거나 두 번 스캔되면 그 뒤 학생이 모두 한 칸씩 밀려요. 보내기 전에 아래 첫 면을 꼭 확인해 주세요.
        </p>
      </section>

      {busy === "reading" && <p className="note">파일을 읽는 중이에요…</p>}
      {error && <p className="note" style={{ color: "var(--warn)" }}>{error}</p>}

      {merged && plan && (
        <section className="card" style={{ display: "grid", gap: 14 }}>
          <h2 className="card-title">
            {merged.pages}면 → {plan.chunks.length}개 PDF
          </h2>
          {plan.remainder > 0 && (
            <div className="alert-strip">
              전체 {merged.pages}면이 {n}장으로 나누어떨어지지 않아요. 마지막 묶음은 {plan.remainder}면뿐이에요. 빠진 장이 없는지 확인해 주세요.
            </div>
          )}
          {rosterMismatch && (
            <div className="alert-strip">
              명단은 {names!.length}명인데 묶음은 {plan.chunks.length}개예요. {plan.chunks.length > names!.length ? "명단보다 많은 묶음은 번호로 이름이 붙어요." : "남는 명단 학생은 파일이 없어요."}
            </div>
          )}
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
            {plan.chunks.map((c, i) => (
              <figure key={c.index} style={{ margin: 0, display: "grid", gap: 6 }}>
                {thumbs[i] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="thumb" src={thumbs[i]} alt={`묶음 ${c.index + 1}의 첫 면`} style={{ width: "100%", height: "auto" }} />
                ) : (
                  <div className="thumb" style={{ aspectRatio: "1 / 1.414" }} />
                )}
                <figcaption style={{ fontSize: 12, lineHeight: "17px" }}>
                  <strong className="mono">{chunkFileName(c.index, plan.chunks.length, examName.trim(), names?.[c.index])}</strong>
                  <br />
                  <span className="muted" style={{ color: c.short ? "var(--warn)" : undefined }}>
                    {c.start + 1}–{c.end}면 ({c.end - c.start}장{c.short ? ", 부족" : ""})
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
          <div>
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={onZip}>
              {busy === "zip" ? "만드는 중…" : `PDF ${plan.chunks.length}개 zip으로 저장`}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
