/** Roster CSV (SPEC.md section 6): 번호, 이름, 학부모 이메일, 카톡방 이름 */

export interface Student {
  id: string;
  name: string;
  parentEmail: string;
  chatRoom: string;
}

export interface RosterParse {
  students: Student[];
  errors: string[];
}

export function parseRoster(csv: string): RosterParse {
  const students: Student[] = [];
  const errors: string[] = [];
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Set<string>();
  lines.forEach((line, i) => {
    const cells = line.split(",").map((c) => c.trim());
    if (i === 0 && !/^\d{3}$/.test(cells[0])) return; // header row
    const [id, name = "", parentEmail = "", chatRoom = ""] = cells;
    if (!/^\d{3}$/.test(id)) {
      errors.push(`line ${i + 1}: student ID "${id}" is not 3 digits`);
      return;
    }
    if (seen.has(id)) {
      errors.push(`line ${i + 1}: student ID ${id} appears twice in the roster`);
      return;
    }
    seen.add(id);
    students.push({ id, name, parentEmail, chatRoom });
  });
  return { students, errors };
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
