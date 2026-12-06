"use client";

import { useState } from "react";
import { FIELD_LABELS, Student, StudentField, emptyStudent, parseRoster, rosterToCsv, studentErrors } from "@/lib/roster";
import { clearRoster, saveRoster, useSavedRoster } from "@/lib/roster-store";

const FIELDS: { key: StudentField; width: number; placeholder: string }[] = [
  { key: "id", width: 70, placeholder: "101" },
  { key: "name", width: 100, placeholder: "이름" },
  { key: "school", width: 120, placeholder: "OO중" },
  { key: "grade", width: 60, placeholder: "2" },
  { key: "parentEmail", width: 220, placeholder: "parent@example.com" },
  { key: "chatRoom", width: 160, placeholder: "김민준 영어" },
];

export default function RosterEditor() {
  const saved = useSavedRoster();
  // null = no local edits yet, show what is saved.
  const [draft, setDraft] = useState<Student[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const rows = draft ?? saved.students;
  const dirty = draft !== null;
  const rowErrors = rows.map((r) => studentErrors(r, rows));
  const errorCount = rowErrors.filter((e) => e.length > 0).length;

  const update = (i: number, key: StudentField, value: string) => {
    setMessage(null);
    setDraft(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  };

  async function onImport(file: File | undefined) {
    if (!file) return;
    const r = parseRoster(await file.text());
    if (r.errors.length > 0 && r.students.length === 0) {
      setMessage(`가져오지 못했습니다: ${r.errors.join("; ")}`);
      return;
    }
    setDraft(r.students);
    setMessage(`${r.students.length}명을 불러왔습니다${r.errors.length ? ` (건너뛴 줄 ${r.errors.length}개: ${r.errors.join("; ")})` : ""}. 확인 후 저장하세요.`);
  }

  function onSave() {
    saveRoster([...rows].sort((a, b) => a.id.localeCompare(b.id)));
    setDraft(null);
    setMessage(`${rows.length}명 저장했습니다.`);
  }

  const csvHref = `data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + rosterToCsv(rows))}`;

  return (
    <div style={{ display: "grid", gap: 16, marginTop: 24 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" onClick={() => setDraft([...rows, emptyStudent()])} style={secondary}>+ 학생 추가</button>
        <label style={{ ...secondary, display: "inline-block" }}>
          CSV 가져오기
          <input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <a href={csvHref} download="graderoute_명단.csv" style={{ ...secondary, textDecoration: "none" }}>CSV 내보내기</a>
        <span style={{ flex: 1 }} />
        {dirty && <span style={{ color: "#b06000" }}>저장하지 않은 변경이 있습니다</span>}
        {dirty && <button type="button" onClick={() => { setDraft(null); setMessage(null); }} style={secondary}>되돌리기</button>}
        <button type="button" onClick={onSave} disabled={!dirty || errorCount > 0} style={primary}>
          {errorCount > 0 ? `오류 ${errorCount}줄 고친 뒤 저장` : "저장"}
        </button>
      </div>
      {message && <p style={{ margin: 0 }}>{message}</p>}

      <table style={{ borderCollapse: "collapse", background: "white" }}>
        <thead>
          <tr>
            {FIELDS.map((f) => (
              <th key={f.key} style={{ ...cell, textAlign: "left" }}>{FIELD_LABELS[f.key]}</th>
            ))}
            <th style={cell} />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={FIELDS.length + 1} style={{ ...cell, color: "var(--muted)", padding: 16 }}>
                명단이 비어 있습니다. “학생 추가” 또는 “CSV 가져오기”로 시작하세요.
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} style={{ background: rowErrors[i].length ? "#fff5f5" : undefined }}>
              {FIELDS.map((f) => (
                <td key={f.key} style={cell}>
                  <input
                    aria-label={`${i + 1}번째 줄 ${FIELD_LABELS[f.key]}`}
                    value={r[f.key]}
                    placeholder={f.placeholder}
                    onChange={(e) => update(i, f.key, e.target.value)}
                    style={{ width: f.width, border: "1px solid var(--border)", borderRadius: 4, padding: "4px 6px", font: "inherit" }}
                  />
                </td>
              ))}
              <td style={cell}>
                <button type="button" onClick={() => setDraft(rows.filter((_, j) => j !== i))} style={{ ...secondary, padding: "4px 8px" }} aria-label={`${i + 1}번째 줄 삭제`}>
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {errorCount > 0 && (
        <ul style={{ margin: 0, color: "#b00020" }}>
          {rowErrors.flatMap((errs, i) => errs.map((e) => <li key={`${i}-${e}`}>{i + 1}번째 줄: {e}</li>))}
        </ul>
      )}

      <section style={{ borderTop: "1px solid var(--border)", paddingTop: 16, color: "var(--muted)" }}>
        {saved.savedAt ? `저장된 명단 ${saved.students.length}명 · 마지막 저장 ${new Date(saved.savedAt).toLocaleString("ko-KR")}` : "저장된 명단이 없습니다."}
        {saved.students.length > 0 && (
          <div style={{ marginTop: 8 }}>
            {confirmClear ? (
              <>
                <span style={{ color: "#b00020", marginRight: 8 }}>이 브라우저의 명단을 모두 지웁니다. 되돌릴 수 없어요.</span>
                <button type="button" onClick={() => { clearRoster(); setDraft(null); setConfirmClear(false); setMessage("명단을 지웠습니다."); }} style={{ ...secondary, color: "#b00020" }}>지우기</button>{" "}
                <button type="button" onClick={() => setConfirmClear(false)} style={secondary}>취소</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmClear(true)} style={secondary}>명단 지우기 (공용 컴퓨터에서 쓴 뒤)</button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

const cell: React.CSSProperties = { border: "1px solid #e3e3e3", padding: 4 };
const primary: React.CSSProperties = { padding: "8px 14px", background: "var(--accent)", color: "white", border: 0, borderRadius: 6, font: "inherit", cursor: "pointer" };
const secondary: React.CSSProperties = { padding: "8px 12px", background: "white", color: "var(--fg)", border: "1px solid var(--border)", borderRadius: 6, font: "inherit", cursor: "pointer" };
