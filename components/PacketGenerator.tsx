"use client";

import { useEffect, useRef, useState } from "react";
import { generateExamCode } from "@/lib/exam-code";
import { generatePacket } from "@/lib/generate-packet";
import { DEFAULT_QR_CORNER, QrCorner } from "@/lib/layout";

const FONT_URL = "/fonts/NotoSansKR-Regular-subset.ttf";

const CORNERS: { value: QrCorner; label: string }[] = [
  { value: "bottom-right", label: "오른쪽 아래 (기본)" },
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

interface Output {
  url: string;
  fileName: string;
  totalFaces: number;
  physicalFaces: number;
  sets: number;
}

export default function PacketGenerator() {
  const [examName, setExamName] = useState("");
  const [examCode, setExamCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [corner, setCorner] = useState<QrCorner>(DEFAULT_QR_CORNER);
  const [duplex, setDuplex] = useState(false);
  const [copies, setCopies] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  async function onGenerate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // Generated on first use (not during render) so server and client HTML match.
    const code = examCode || generateExamCode();
    setExamCode(code);
    try {
      const [fontBytes, originalPdf] = await Promise.all([
        loadFont(),
        file ? file.arrayBuffer() : Promise.resolve(undefined),
      ]);
      const res = await generatePacket({
        examName: examName.trim(),
        examCode: code,
        originalPdf,
        fontBytes,
        qrCorner: corner,
        duplex,
        copies: copies.trim() === "" ? 0 : Number(copies),
      });
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(new Blob([res.pdf as BlobPart], { type: "application/pdf" }));
      urlRef.current = url;
      setOutput({
        url,
        fileName: `${code}_${examName.trim().replace(/[\\/:*?"<>|\s]+/g, "_")}_양식.pdf`,
        totalFaces: res.totalFaces,
        physicalFaces: res.physicalFaces,
        sets: res.sets,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 24, marginTop: 24 }}>
      <form onSubmit={onGenerate} style={{ display: "grid", gap: 16, alignContent: "start" }}>
        <Field label="시험 이름">
          <input required value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="예: FAKE 12월 영어 단어 시험" style={inputStyle} />
        </Field>

        <Field label="시험 코드" hint="QR에 들어가는 이 시험만의 코드. 다른 시험지가 섞이면 이 코드로 잡아냅니다.">
          <div style={{ display: "flex", gap: 8 }}>
            <input value={examCode} readOnly placeholder="만들 때 자동 생성" style={{ ...inputStyle, fontFamily: "monospace" }} />
            <button type="button" onClick={() => setExamCode(generateExamCode())} style={secondaryButton}>
              새로 만들기
            </button>
          </div>
        </Field>

        <Field label="원래 시험지 PDF" hint="비워 두면 표지만 만듭니다. 파일은 브라우저 밖으로 나가지 않습니다.">
          <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>

        <Field label="QR 위치 (원래 시험지 면)">
          <select value={corner} onChange={(e) => setCorner(e.target.value as QrCorner)} style={inputStyle}>
            {CORNERS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </Field>

        <Field label="사본 수 (선택)" hint="비우면 한 세트를 학생 수만큼 인쇄합니다. 숫자를 넣으면 세트마다 사본 번호가 QR에 들어가, 표지가 빠지거나 종이가 섞여도 정확히 묶습니다. 학생 수 + 여유분을 넣으세요.">
          <input type="number" min={1} max={999} value={copies} onChange={(e) => setCopies(e.target.value)} placeholder="예: 22" style={inputStyle} />
        </Field>

        <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <input type="checkbox" checked={duplex} onChange={(e) => setDuplex(e.target.checked)} />
          <span>
            양면 인쇄용
            <span style={hintStyle}> 표지 뒤와 (홀수 페이지면) 끝에 빈 면을 넣어 다음 학생 표지가 앞면에 오게 합니다.</span>
          </span>
        </label>

        <button type="submit" disabled={busy} style={primaryButton}>
          {busy ? "만드는 중…" : "양식 PDF 만들기"}
        </button>

        {error && <p style={{ color: "#b00020", margin: 0 }}>오류: {error}</p>}

        {output && (
          <div style={{ display: "grid", gap: 8 }}>
            <p style={{ margin: 0 }}>
              {output.sets > 1
                ? `사본 ${output.sets}세트, 세트당 QR 면 ${output.totalFaces}개, 전체 인쇄 면 ${output.physicalFaces}개. 한 번만 인쇄하세요.`
                : `QR 있는 면 ${output.totalFaces}개, 인쇄 면 ${output.physicalFaces}개. 학생 수만큼 인쇄하세요.`}
            </p>
            <a href={output.url} download={output.fileName} style={{ ...primaryButton, textAlign: "center", textDecoration: "none" }}>
              다운로드
            </a>
          </div>
        )}
      </form>

      <section style={{ border: "1px solid var(--border)", borderRadius: 8, minHeight: 640, background: "white" }}>
        {output ? (
          <iframe title="미리보기" src={output.url} style={{ width: "100%", height: "100%", minHeight: 640, border: 0 }} />
        ) : (
          <p style={{ color: "var(--muted)", padding: 24 }}>만든 양식이 여기에 미리보기로 나옵니다.</p>
        )}
      </section>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      {children}
      {hint && <span style={hintStyle}>{hint}</span>}
    </label>
  );
}

const inputStyle: React.CSSProperties = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, font: "inherit", width: "100%" };
const hintStyle: React.CSSProperties = { color: "var(--muted)", fontSize: 13 };
const primaryButton: React.CSSProperties = { padding: "10px 14px", background: "var(--accent)", color: "white", border: 0, borderRadius: 6, font: "inherit", cursor: "pointer" };
const secondaryButton: React.CSSProperties = { padding: "8px 10px", background: "white", border: "1px solid var(--border)", borderRadius: 6, font: "inherit", cursor: "pointer", whiteSpace: "nowrap" };
