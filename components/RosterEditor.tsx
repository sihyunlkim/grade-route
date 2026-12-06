"use client";

import { useRef, useState } from "react";
import { FIELD_LABELS, Student, StudentField, emptyStudent, isBlankStudent, parseRoster, rosterToCsv, studentErrors } from "@/lib/roster";
import { clearRoster, saveRoster, useSavedRoster } from "@/lib/roster-store";

const COLUMNS: { key: StudentField; width: number; placeholder: string; className?: string; suffix?: string; type?: string }[] = [
  { key: "id", width: 96, placeholder: "101", className: "mono" },
  { key: "name", width: 140, placeholder: "이름", className: "bold" },
  { key: "school", width: 157, placeholder: "OO중" },
  { key: "grade", width: 106, placeholder: "2", suffix: "학년" },
  { key: "parentEmail", width: 310, placeholder: "parent@example.com", type: "email" },
  { key: "chatRoom", width: 0, placeholder: "김민준 학부모" },
];

const CLEAR_WORD = "명단 지우기";

/**
 * The student list, edited in place. Every valid change is saved to this
 * browser right away; while any row has an error the edits stay unsaved and
 * the rows are marked.
 */
export default function RosterEditor() {
  const saved = useSavedRoster();
  // null = nothing unsaved, show what is stored.
  const [draft, setDraft] = useState<Student[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [undo, setUndo] = useState<Student[] | null>(null);
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [clearText, setClearText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = draft ?? saved.students;
  const filled = rows.filter((r) => !isBlankStudent(r));
  const rowErrors = rows.map((r) => (isBlankStudent(r) ? [] : studentErrors(r, filled)));
  const errorCount = rowErrors.filter((e) => e.length > 0).length;

  /** Saves when every non-blank row is valid; otherwise keeps the edit as a draft. */
  function commit(next: Student[]) {
    const kept = next.filter((r) => !isBlankStudent(r));
    const ok = kept.every((r) => studentErrors(r, kept).length === 0);
    if (ok && next.length === kept.length) {
      saveRoster([...kept].sort((a, b) => a.id.localeCompare(b.id)));
      setDraft(null);
    } else {
      if (ok && kept.length > 0) saveRoster([...kept].sort((a, b) => a.id.localeCompare(b.id)));
      setDraft(next);
    }
  }

  const update = (i: number, key: StudentField, value: string) => {
    setMessage(null);
    commit(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  };

  async function onImport(file: File | undefined) {
    if (!file) return;
    const r = parseRoster(await file.text());
    if (r.errors.length > 0 && r.students.length === 0) {
      setMessage(`가져오지 못했어요: ${r.errors.join("; ")}`);
      return;
    }
    setUndo(saved.students.length > 0 ? saved.students : null);
    commit(r.students);
    setMessage(`${r.students.length}명을 가져와 명단을 바꿨어요${r.errors.length ? ` (건너뛴 줄 ${r.errors.length}개: ${r.errors.join("; ")})` : ""}.`);
  }

  function onAdd() {
    setMessage(null);
    setDraft([...rows, emptyStudent()]);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-cell="${rows.length}-id"]`)?.focus());
  }

  const csvHref = `data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + rosterToCsv(filled))}`;
  const fileInput = (
    <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV 파일" onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = ""; }} />
  );

  if (rows.length === 0) {
    return (
      <section className="card stack" style={{ maxWidth: 560 }}>
        {fileInput}
        <h2 className="card-title">학생을 추가해 주세요</h2>
        <p className="muted" style={{ margin: 0 }}>학생 번호와 이름을 추가하면 스캔한 답안지를 명단과 비교할 수 있어요.</p>
        {message && <p style={{ margin: 0 }}>{message}</p>}
        <div className="row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>CSV 가져오기</button>
          <button type="button" className="btn btn-primary" onClick={onAdd}>학생 추가</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="card" style={{ padding: 0, overflow: "hidden" }}>
        {fileInput}
        <div className="row" style={{ padding: 16, borderBottom: "1px solid var(--line)", flexWrap: "nowrap" }}>
          <div className="spacer">
            <h2 style={{ margin: 0, fontSize: 21, lineHeight: "31px" }}>등록 학생 {filled.length}명</h2>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              {errorCount > 0 ? <span className="warn">표시된 {errorCount}줄을 고치면 자동으로 저장돼요.</span> : "셀을 클릭해 수정할 수 있어요. 고치면 바로 저장돼요."}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>CSV 가져오기</button>
          <a className="btn" href={csvHref} download="graderoute_명단.csv">CSV 내보내기</a>
          <button type="button" className="btn btn-primary" onClick={onAdd}>학생 추가</button>
        </div>
        {message && (
          <div className="row" style={{ padding: "10px 16px", borderBottom: "1px solid var(--line)", fontSize: 14 }}>
            <span className="spacer">{message}</span>
            {undo && (
              <button type="button" className="btn" onClick={() => { commit(undo); setUndo(null); setMessage("가져오기 전 명단으로 되돌렸어요."); }}>
                되돌리기
              </button>
            )}
          </div>
        )}
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                {COLUMNS.map((c, i) => (
                  <th key={c.key} className={i === 0 ? "first" : undefined} style={c.width ? { width: c.width } : undefined}>{FIELD_LABELS[c.key]}</th>
                ))}
                <th style={{ width: 64 }}><span className="sr-only">삭제</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={rowErrors[i].length ? "has-error" : undefined}>
                  {COLUMNS.map((c, ci) => (
                    <td key={c.key} className={ci === 0 ? "first" : undefined} style={{ paddingLeft: ci === 0 ? 16 : 0 }}>
                      <span className="row" style={{ flexWrap: "nowrap", gap: 2 }}>
                        <input
                          data-cell={`${i}-${c.key}`}
                          aria-label={`${i + 1}번째 줄 ${FIELD_LABELS[c.key]}`}
                          aria-invalid={rowErrors[i].length > 0 || undefined}
                          className={`cell-input ${c.className ?? ""}`}
                          value={r[c.key]}
                          placeholder={isBlankStudent(r) ? c.placeholder : undefined}
                          type={c.type ?? "text"}
                          inputMode={c.key === "id" || c.key === "grade" ? "numeric" : undefined}
                          onChange={(e) => update(i, c.key, e.target.value)}
                          style={c.suffix ? { width: 44 } : undefined}
                        />
                        {c.suffix && r[c.key] && <span>{c.suffix}</span>}
                      </span>
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: 32, padding: "0 8px", fontWeight: 400, fontSize: 13 }}
                      aria-label={`${i + 1}번째 줄 삭제`}
                      onClick={() => commit(rows.filter((_, j) => j !== i))}
                    >
                      삭제
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {errorCount > 0 && (
          <ul className="warn" style={{ margin: 0, padding: "10px 16px 10px 34px", fontSize: 14, borderBottom: "1px solid var(--line)" }}>
            {rowErrors.flatMap((errs, i) => errs.map((e) => <li key={`${i}-${e}`}>{i + 1}번째 줄: {e}</li>))}
          </ul>
        )}
        <div className="row" style={{ padding: 12 }}>
          <span className="spacer muted" style={{ fontSize: 14 }}>
            명단은 이 브라우저에만 저장돼요.{saved.savedAt ? ` 마지막 저장 ${new Date(saved.savedAt).toLocaleString("ko-KR")}` : ""}
          </span>
          <button type="button" className="btn" onClick={() => { setClearStep(1); setClearText(""); }}>명단 지우기</button>
        </div>
      </section>

      {clearStep === 1 && (
        <section className="card stack pen-mark" style={{ maxWidth: 480 }} role="dialog" aria-label="학생 명단 지우기 1단계">
          <h2 className="card-title">학생 명단을 지울까요?</h2>
          <p className="muted" style={{ margin: 0 }}>
            이 브라우저에 저장된 학생 {saved.students.length}명의 정보가 삭제돼요. 먼저 <a href={csvHref} download="graderoute_명단.csv">CSV로 백업</a>할 수 있어요.
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => setClearStep(0)}>취소</button>
            <button type="button" className="btn" onClick={() => setClearStep(2)}>다음</button>
          </div>
        </section>
      )}
      {clearStep === 2 && (
        <section className="card stack pen-mark" style={{ maxWidth: 480 }} role="dialog" aria-label="학생 명단 지우기 2단계">
          <h2 className="card-title">전체 명단을 지울게요</h2>
          <p className="muted" style={{ margin: 0 }}>이 작업은 되돌릴 수 없어요. “{CLEAR_WORD}”를 입력해 주세요.</p>
          <input className="input" value={clearText} onChange={(e) => setClearText(e.target.value)} placeholder={CLEAR_WORD} aria-label="확인 문구" />
          <div className="row">
            <button type="button" className="btn" onClick={() => setClearStep(0)}>취소</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={clearText.trim() !== CLEAR_WORD}
              onClick={() => { clearRoster(); setDraft(null); setUndo(null); setClearStep(0); setMessage("명단을 지웠어요."); }}
            >
              {CLEAR_WORD}
            </button>
          </div>
        </section>
      )}

      <section style={{ fontSize: 14, lineHeight: "21px" }}>
        <b>CSV 가져오기 안내</b>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          첫 행의 열 이름으로 데이터를 맞춰요: 번호, 이름, 학교, 학년, 학부모 이메일, 카톡방 이름. 가져오면 지금 명단을 바꾸고, 바로 되돌릴 수 있어요.
        </p>
      </section>
    </>
  );
}
