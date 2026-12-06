import { QR_PREFIX, QR_SEPARATOR } from "./layout";

export interface FaceId {
  examCode: string;
  /** 1-based. Face 1 is the cover. */
  face: number;
  totalFaces: number;
}

export function encodeFacePayload({ examCode, face, totalFaces }: FaceId): string {
  if (!/^[A-Z0-9]+$/.test(examCode)) throw new Error(`invalid exam code: ${examCode}`);
  if (!Number.isInteger(totalFaces) || totalFaces < 1) throw new Error(`invalid total faces: ${totalFaces}`);
  if (!Number.isInteger(face) || face < 1 || face > totalFaces) {
    throw new Error(`face ${face} out of range 1..${totalFaces}`);
  }
  return [QR_PREFIX, examCode, face, totalFaces].join(QR_SEPARATOR);
}

export type ParseResult =
  | { ok: true; value: FaceId }
  | { ok: false; reason: string };

/** Parses a scanned QR string. Never throws: returns a reason for the review screen instead. */
export function parseFacePayload(text: string): ParseResult {
  const parts = text.trim().split(QR_SEPARATOR);
  if (parts.length !== 4) return { ok: false, reason: `expected 4 fields, got ${parts.length}` };
  const [prefix, examCode, faceText, totalText] = parts;
  if (prefix !== QR_PREFIX) return { ok: false, reason: `unknown prefix "${prefix}"` };
  if (!/^[A-Z0-9]+$/.test(examCode)) return { ok: false, reason: `invalid exam code "${examCode}"` };
  if (!/^\d+$/.test(faceText) || !/^\d+$/.test(totalText)) {
    return { ok: false, reason: "face numbers are not integers" };
  }
  const face = Number(faceText);
  const totalFaces = Number(totalText);
  if (totalFaces < 1 || face < 1 || face > totalFaces) {
    return { ok: false, reason: `face ${face} out of range 1..${totalFaces}` };
  }
  return { ok: true, value: { examCode, face, totalFaces } };
}
