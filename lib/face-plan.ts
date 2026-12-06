/**
 * Decides which physical faces the printed packet contains, in order.
 * Blank faces carry no QR and are skipped by the sorter (SPEC.md 4, duplex option).
 */

export type PlannedFace =
  | { kind: "cover"; face: 1 }
  | { kind: "original"; face: number; sourcePageIndex: number }
  | { kind: "blank"; reason: string };

export interface FacePlan {
  faces: PlannedFace[];
  /** Number of faces that carry a QR (cover + original pages). */
  totalFaces: number;
}

export function planFaces(originalPageCount: number, duplex: boolean): FacePlan {
  if (!Number.isInteger(originalPageCount) || originalPageCount < 0) {
    throw new Error(`invalid page count: ${originalPageCount}`);
  }
  const faces: PlannedFace[] = [{ kind: "cover", face: 1 }];
  if (duplex) faces.push({ kind: "blank", reason: "back of cover" });
  for (let i = 0; i < originalPageCount; i++) {
    faces.push({ kind: "original", face: i + 2, sourcePageIndex: i });
  }
  if (duplex && originalPageCount % 2 === 1) {
    faces.push({ kind: "blank", reason: "pad to even so next cover is a front side" });
  }
  return { faces, totalFaces: originalPageCount + 1 };
}
