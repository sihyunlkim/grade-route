/**
 * Plain-Korean sentences for the review screen, built from the structured
 * review data (not by parsing the English reasons, which stay on screen as
 * the detailed "why").
 */
import type { Issue } from "./bundle";
import { COLUMN_NAMES } from "./omr/decide";
import type { OmrThresholds } from "./omr/thresholds";
import type { ReviewItem } from "./review";
import type { Student } from "./roster";

const PLACE: Record<(typeof COLUMN_NAMES)[number], string> = { hundreds: "백의", tens: "십의", ones: "일의" };

export interface ReviewText {
  /** Every problem, most important first. Empty for a ready bundle. */
  problems: string[];
  /** What the person should do. */
  hint: string;
  /** OMR columns (0 = hundreds) that caused a problem, to highlight. */
  flaggedColumns: number[];
}

/** Face numbers 1..total that no scanned page carried. */
export function missingFaceNumbers(item: ReviewItem): number[] {
  const { totalFaces, facePages } = item.bundle;
  return Array.from({ length: totalFaces }, (_, i) => i + 1).filter((f) => !facePages[f]?.length);
}

export function reviewText(item: ReviewItem, all: ReviewItem[], roster: Student[], thresholds: OmrThresholds | null): ReviewText {
  const problems: string[] = [];
  const flaggedColumns: number[] = [];
  const { bundle } = item;
  const has = (code: Issue["code"]) => bundle.issues.some((i) => i.code === code && i.severity === "review");
  let hint = "표지를 보고 학생을 직접 선택하세요.";

  if (bundle.coverPageIndex === null) problems.push("표지가 없는 사본이에요");
  const missing = missingFaceNumbers(item);
  if (missing.length > 0) {
    problems.push(`${missing.join(", ")}면이 없어요`);
    hint = "누락 면을 다시 스캔한 뒤 학생을 확인하세요.";
  }
  for (const [face, pages] of Object.entries(bundle.facePages)) {
    if (pages.length > 1) problems.push(`${face}면이 두 번 스캔됐어요`);
  }
  if (has("total_mismatch")) problems.push("면 수가 표지와 달라요");

  if (bundle.coverPageIndex !== null) {
    if (!item.omr || !item.omr.ok) problems.push("표지의 번호 칸을 읽지 못했어요");
    else if (!thresholds) problems.push("OMR 기준값이 아직 없어 번호를 확정하지 않았어요");
    else if (item.decision) {
      item.decision.columns.forEach((c, i) => {
        if (c.darkest < thresholds.fillThreshold) {
          problems.push(`${PLACE[c.column]} 자리가 너무 연하거나 비어 있어요`);
          flaggedColumns.push(i);
        } else if (c.darkest - c.second < thresholds.margin) {
          problems.push(`${PLACE[c.column]} 자리에 두 칸이 비슷하게 칠해져 있어요`);
          flaggedColumns.push(i);
        }
      });
    }
  }

  const id = item.readId;
  if (id) {
    if (!roster.some((s) => s.id === id)) problems.push(`번호 ${id}는 명단에 없어요`);
    if (all.filter((o) => o.readId === id).length > 1) problems.push(`번호 ${id}가 다른 묶음에도 있어요`);
  }
  return { problems, hint, flaggedColumns };
}

/** Sentence for a scan-level problem outside any bundle. */
export function issueText(issue: Issue): string {
  switch (issue.code) {
    case "foreign_exam":
      return "다른 시험의 종이가 섞였어요";
    case "unparseable_qr":
      return "GradeRoute QR이 아닌 면이 있어요";
    case "face_before_first_cover":
      return "첫 표지보다 앞에 온 면이 있어요";
    case "mixed_qr_format":
      return "사본 번호가 없는 면이 섞였어요";
    case "reordered":
      return "면 순서가 섞여 있어 다시 정렬했어요";
    case "copies_mixed":
      return "섞인 사본을 사본 번호로 다시 묶었어요";
    case "missing_faces":
      return "빠진 면이 있어요";
    case "duplicate_face":
      return "두 번 스캔된 면이 있어요";
    case "total_mismatch":
      return "면 수가 표지와 달라요";
    case "no_cover":
      return "표지가 없는 사본이에요";
  }
}
