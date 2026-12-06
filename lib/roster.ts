/**
 * Student list (SPEC.md section 6). Columns: 번호, 이름, 학교, 학년,
 * 학부모 이메일, 카톡방 이름. CSV files are read by header name, so column
 * order does not matter; a file without a header uses the original order
 * 번호, 이름, 학부모 이메일, 카톡방 이름.
 */

export interface Student {
  id: string;
  name: string;
  school: string;
  grade: string;
  parentEmail: string;
  chatRoom: string;
}

export type StudentField = keyof Student;

export const FIELD_LABELS: Record<StudentField, string> = {
  id: "번호",
  name: "이름",
  school: "학교",
  grade: "학년",
  parentEmail: "학부모 이메일",
  chatRoom: "카톡방 이름",
};

const HEADER_ALIASES: Record<StudentField, string[]> = {
  id: ["번호", "지정 번호", "학생 번호", "id"],
  name: ["이름", "name"],
  school: ["학교", "school"],
  grade: ["학년", "grade"],
  parentEmail: ["학부모 이메일", "이메일", "email", "parent email"],
  chatRoom: ["카톡방 이름", "카톡방", "chat room"],
};

const LEGACY_ORDER: StudentField[] = ["id", "name", "parentEmail", "chatRoom"];
const CSV_ORDER: StudentField[] = ["id", "name", "school", "grade", "parentEmail", "chatRoom"];

export interface RosterParse {
  students: Student[];
  errors: string[];
}

export function emptyStudent(): Student {
  return { id: "", name: "", school: "", grade: "", parentEmail: "", chatRoom: "" };
}

/** A row the user added but has not typed into yet. */
export function isBlankStudent(s: Student): boolean {
  return Object.values(s).every((v) => v.trim() === "");
}

/** Problems with one row, in the context of the whole list (for duplicate IDs). */
export function studentErrors(s: Student, all: Student[]): string[] {
  const errors: string[] = [];
  if (!/^\d{3}$/.test(s.id)) errors.push(`번호 "${s.id}"는 세 자리 숫자가 아닙니다`);
  else if (all.filter((o) => o.id === s.id).length > 1) errors.push(`번호 ${s.id}가 두 번 있습니다`);
  if (!s.name.trim()) errors.push("이름이 비어 있습니다");
  if (s.parentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.parentEmail)) errors.push(`이메일 "${s.parentEmail}" 형식이 아닙니다`);
  return errors;
}

export function parseRoster(csv: string): RosterParse {
  const students: Student[] = [];
  const errors: string[] = [];
  const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()).map(splitCsvLine);
  if (rows.length === 0) return { students, errors };

  let order = LEGACY_ORDER as (StudentField | null)[];
  let start = 0;
  if (!/^\d{3}$/.test(rows[0][0] ?? "")) {
    start = 1;
    order = rows[0].map((h) => {
      const key = h.trim().toLowerCase();
      return (Object.keys(HEADER_ALIASES) as StudentField[]).find((f) => HEADER_ALIASES[f].includes(key)) ?? null;
    });
    if (!order.includes("id") || !order.includes("name")) {
      return { students, errors: ["첫 줄(머리글)에 '번호'와 '이름' 열이 있어야 합니다"] };
    }
  }

  const seen = new Set<string>();
  for (let i = start; i < rows.length; i++) {
    const s = emptyStudent();
    order.forEach((field, c) => {
      if (field) s[field] = (rows[i][c] ?? "").trim();
    });
    if (!/^\d{3}$/.test(s.id)) {
      errors.push(`line ${i + 1}: student ID "${s.id}" is not 3 digits`);
      continue;
    }
    if (seen.has(s.id)) {
      errors.push(`line ${i + 1}: student ID ${s.id} appears twice in the roster`);
      continue;
    }
    seen.add(s.id);
    students.push(s);
  }
  return { students, errors };
}

export function rosterToCsv(students: Student[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [CSV_ORDER.map((f) => FIELD_LABELS[f]).join(",")];
  for (const s of [...students].sort((a, b) => a.id.localeCompare(b.id))) lines.push(CSV_ORDER.map((f) => esc(s[f])).join(","));
  return lines.join("\n") + "\n";
}

/** Minimal CSV: commas, double-quoted fields, "" inside quotes. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * How a student is shown in lists. School and grade are added when another
 * student has the same name, so same-name students are easy to tell apart.
 */
export function studentLabel(s: Student, all: Student[]): string {
  const twin = all.some((o) => o.id !== s.id && o.name === s.name);
  const extra = [s.school, s.grade && `${s.grade}학년`].filter(Boolean).join(" ");
  return `${s.id} ${s.name}${twin && extra ? ` (${extra})` : ""}`;
}

/**
 * Roster rule (DECISIONS.md): an ID that is not in the roster, or that more
 * than one bundle claims, sends every such bundle to review. None is picked.
 */
export function rosterIssues(
  claims: { bundleIndex: number; id: string | null }[],
  roster: Student[],
): Map<number, string[]> {
  const known = new Set(roster.map((s) => s.id));
  const byId = new Map<string, number[]>();
  for (const c of claims) if (c.id) byId.set(c.id, [...(byId.get(c.id) ?? []), c.bundleIndex]);

  const out = new Map<number, string[]>();
  const add = (b: number, r: string) => out.set(b, [...(out.get(b) ?? []), r]);
  for (const c of claims) {
    if (!c.id) continue;
    if (!known.has(c.id)) add(c.bundleIndex, `student ID ${c.id} is not in the roster`);
    const all = byId.get(c.id)!;
    if (all.length > 1) add(c.bundleIndex, `student ID ${c.id} was read on ${all.length} bundles (${all.map((b) => `#${b}`).join(", ")})`);
  }
  return out;
}

/** Roster students that no bundle is assigned to (SPEC.md 5.8, "누락"). */
export function missingStudents(assignedIds: Iterable<string | null | undefined>, roster: Student[]): Student[] {
  const assigned = new Set(assignedIds);
  return roster.filter((s) => !assigned.has(s.id));
}
