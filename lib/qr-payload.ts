import { QR_PREFIX, QR_SEPARATOR } from "./layout";

/**
 * Page QR payload (SPEC.md 4).
 *   one shared set:    GS|<exam code>|<face>|<total faces>
 *   numbered copies:   GS|<exam code>|<copy>|<face>|<total faces>
 */
export interface FaceId {
  examCode: string;
  /** 1-based copy number, only with the numbered-copies option. */
  copy?: number;
  /** 1-based. Face 1 is the cover. */
  face: number;
  totalFaces: number;
}

export const MAX_COPIES = 999;

export function encodeFacePayload({ examCode, copy, face, totalFaces }: FaceId): string {
  if (!/^[A-Z0-9]+$/.test(examCode)) throw new Error(`invalid exam code: ${examCode}`);
  if (!Number.isInteger(totalFaces) || totalFaces < 1) throw new Error(`invalid total faces: ${totalFaces}`);
  if (!Number.isInteger(face) || face < 1 || face > totalFaces) {
    throw new Error(`face ${face} out of range 1..${totalFaces}`);
  }
  if (copy !== undefined) {
    if (!Number.isInteger(copy) || copy < 1 || copy > MAX_COPIES) throw new Error(`copy ${copy} out of range 1..${MAX_COPIES}`);
    return [QR_PREFIX, examCode, copy, face, totalFaces].join(QR_SEPARATOR);
  }
  return [QR_PREFIX, examCode, face, totalFaces].join(QR_SEPARATOR);
}

export type ParseResult =
  | { ok: true; value: FaceId }
  | { ok: false; reason: string };

/** Parses a scanned QR string. Never throws: returns a reason for the review screen instead. */
export function parseFacePayload(text: string): ParseResult {
  const parts = text.trim().split(QR_SEPARATOR);
  if (parts.length !== 4 && parts.length !== 5) return { ok: false, reason: `expected 4 or 5 fields, got ${parts.length}` };
  const [prefix, examCode, ...nums] = parts;
  if (prefix !== QR_PREFIX) return { ok: false, reason: `unknown prefix "${prefix}"` };
  if (!/^[A-Z0-9]+$/.test(examCode)) return { ok: false, reason: `invalid exam code "${examCode}"` };
  if (!nums.every((n) => /^\d+$/.test(n))) return { ok: false, reason: "numbers are not integers" };
  const [copy, face, totalFaces] = nums.length === 3 ? nums.map(Number) : [undefined, ...nums.map(Number)];
  if (totalFaces! < 1 || face! < 1 || face! > totalFaces!) {
    return { ok: false, reason: `face ${face} out of range 1..${totalFaces}` };
  }
  if (copy !== undefined && (copy < 1 || copy > MAX_COPIES)) return { ok: false, reason: `copy ${copy} out of range 1..${MAX_COPIES}` };
  const value: FaceId = { examCode, face: face!, totalFaces: totalFaces! };
  if (copy !== undefined) value.copy = copy;
  return { ok: true, value };
}
