/**
 * The student list is kept in this browser's localStorage only (DECISIONS.md):
 * nothing goes to a server. Scans, results and PDFs are never stored.
 */
import { useSyncExternalStore } from "react";
import type { Student } from "./roster";

export const ROSTER_STORAGE_KEY = "graderoute.roster.v1";

interface Stored {
  version: 1;
  savedAt: string;
  students: Student[];
}

export function serializeRoster(students: Student[], now = new Date()): string {
  return JSON.stringify({ version: 1, savedAt: now.toISOString(), students } satisfies Stored);
}

export function deserializeRoster(raw: string | null): { students: Student[]; savedAt: string | null } {
  if (!raw) return { students: [], savedAt: null };
  try {
    const v = JSON.parse(raw) as Stored;
    if (v.version !== 1 || !Array.isArray(v.students)) return { students: [], savedAt: null };
    const str = (x: unknown) => (typeof x === "string" ? x : "");
    return {
      savedAt: str(v.savedAt) || null,
      students: v.students.map((s) => ({
        id: str(s.id),
        name: str(s.name),
        school: str(s.school),
        grade: str(s.grade),
        parentEmail: str(s.parentEmail),
        chatRoom: str(s.chatRoom),
      })),
    };
  } catch {
    return { students: [], savedAt: null };
  }
}

const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cacheValue: ReturnType<typeof deserializeRoster> = { students: [], savedAt: null };
const EMPTY = { students: [], savedAt: null };

function snapshot() {
  const raw = localStorage.getItem(ROSTER_STORAGE_KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cacheValue = deserializeRoster(raw);
  }
  return cacheValue;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === ROSTER_STORAGE_KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveRoster(students: Student[]): void {
  localStorage.setItem(ROSTER_STORAGE_KEY, serializeRoster(students));
  listeners.forEach((l) => l());
}

export function clearRoster(): void {
  localStorage.removeItem(ROSTER_STORAGE_KEY);
  listeners.forEach((l) => l());
}

/** Saved student list; empty on the server and before the browser loads it. */
export function useSavedRoster() {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}
