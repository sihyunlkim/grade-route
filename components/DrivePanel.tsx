"use client";

import { useState } from "react";
import { ROOT_FOLDER, UploadResult, uploadStudentPdf } from "@/lib/deliver";
import { AccessToken, googleClientId, signIn, signOut } from "@/lib/google/auth";
import { DriveClient } from "@/lib/google/drive";
import type { Built } from "./ScanSorter";

type Status = { state: "waiting" } | { state: "uploading" } | { state: "done"; result: UploadResult } | { state: "error"; message: string };

/** Step 5: sign in with Google and put every student's PDF in their own Drive folder. */
export function DrivePanel({ built }: { built: Built[] }) {
  const [token, setToken] = useState<AccessToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const clientId = googleClientId();

  async function onSignIn() {
    setError(null);
    try {
      setToken(await signIn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function onUpload() {
    if (!token) return;
    if (Date.now() > token.expiresAt - 60_000) {
      setToken(null);
      setError("Google sign-in expired. Sign in again.");
      return;
    }
    setBusy(true);
    setError(null);
    const drive = new DriveClient(token.token);
    try {
      const root = await drive.ensureFolder(ROOT_FOLDER);
      for (const b of built) {
        setStatus((s) => ({ ...s, [b.fileName]: { state: "uploading" } }));
        try {
          const result = await uploadStudentPdf(drive, b.student, b.fileName, b.bytes, root.id);
          setStatus((s) => ({ ...s, [b.fileName]: { state: "done", result } }));
        } catch (e) {
          setStatus((s) => ({ ...s, [b.fileName]: { state: "error", message: e instanceof Error ? e.message : String(e) } }));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const done = built.filter((b) => status[b.fileName]?.state === "done").length;

  return (
    <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border)", display: "grid", gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 16 }}>Google Drive에 올리기</h3>
      <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
        내 Drive의 <code>{ROOT_FOLDER}/&lt;번호&gt;_&lt;이름&gt;/</code> 폴더에 올립니다. 권한은 이 앱이 만든 파일만 다루는 <code>drive.file</code>뿐입니다. 같은 이름의 파일은 새로 만들지 않고 내용만 바꿉니다.
      </p>
      {!clientId ? (
        <p style={{ color: "#b00020", margin: 0 }}>.env.local에 NEXT_PUBLIC_GOOGLE_CLIENT_ID가 없습니다. 넣고 dev 서버를 다시 켜세요.</p>
      ) : !token ? (
        <button type="button" onClick={onSignIn} style={button}>Google로 로그인</button>
      ) : (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={onUpload} disabled={busy} style={button}>
            {busy ? `올리는 중… ${done}/${built.length}` : done === built.length ? "다시 올리기" : `${built.length}명 Drive에 올리기`}
          </button>
          <button type="button" onClick={() => { signOut(token); setToken(null); }} style={{ ...button, background: "white", color: "var(--fg)", border: "1px solid var(--border)" }}>
            로그아웃
          </button>
        </div>
      )}
      {error && <p style={{ color: "#b00020", margin: 0 }}>{error}</p>}
      {Object.keys(status).length > 0 && (
        <table style={{ borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr>
              <th style={cell}>학생</th>
              <th style={cell}>상태</th>
              <th style={cell}>폴더</th>
            </tr>
          </thead>
          <tbody>
            {built.map((b) => {
              const st = status[b.fileName] ?? { state: "waiting" };
              return (
                <tr key={b.fileName}>
                  <td style={cell}>{b.student.id} {b.student.name}</td>
                  <td style={cell}>
                    {st.state === "waiting" && "대기"}
                    {st.state === "uploading" && "올리는 중"}
                    {st.state === "done" && (st.result.replaced ? "업로드됨 (기존 파일 교체)" : "업로드됨")}
                    {st.state === "error" && <span style={{ color: "#b00020" }}>실패: {st.message}</span>}
                  </td>
                  <td style={cell}>
                    {st.state === "done" && st.result.folderLink ? (
                      <a href={st.result.folderLink} target="_blank" rel="noreferrer">열기</a>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

const button: React.CSSProperties = { padding: "8px 12px", background: "var(--accent)", color: "white", border: 0, borderRadius: 6, font: "inherit", cursor: "pointer" };
const cell: React.CSSProperties = { border: "1px solid #e3e3e3", padding: "4px 8px", textAlign: "left" };
