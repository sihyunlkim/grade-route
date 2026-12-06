import type { Bundle, GroupResult } from "./bundle";
import { OmrDecision, decideId } from "./omr/decide";
import type { OmrResult } from "./omr/measure";
import type { OmrThresholds } from "./omr/thresholds";
import { Student, rosterIssues } from "./roster";

/**
 * Step 3: combines face checks (step 2), the OMR reading of each cover and the
 * roster into one review item per bundle. A bundle is "ready" only when every
 * check passed; anything else needs a human to pick the student.
 */

export interface Reason {
  source: "faces" | "omr" | "roster";
  text: string;
}

export interface ReviewItem {
  bundle: Bundle;
  omr: OmrResult | null;
  decision: OmrDecision | null;
  /** The ID read from the cover, only when OMR rules passed. */
  readId: string | null;
  status: "ready" | "needs_review";
  reasons: Reason[];
}

export function buildReview(
  grouped: GroupResult,
  omrByPage: Map<number, OmrResult>,
  roster: Student[],
  thresholds: OmrThresholds | null,
): ReviewItem[] {
  const items = grouped.bundles.map((bundle) => {
    const reasons: Reason[] = bundle.issues
      .filter((i) => i.severity === "review")
      .map((i) => ({ source: "faces" as const, text: i.reason }));
    const omr = bundle.coverPageIndex === null ? null : (omrByPage.get(bundle.coverPageIndex) ?? null);
    let decision: OmrDecision | null = null;
    // A missing cover is already reported by the face checks (no_cover).
    if (!omr) {
      if (bundle.coverPageIndex !== null) reasons.push({ source: "omr", text: "cover was not measured" });
    }
    else if (!omr.ok) reasons.push({ source: "omr", text: omr.reason });
    else {
      decision = decideId(omr.fills, thresholds);
      for (const r of decision.reasons) reasons.push({ source: "omr", text: r });
    }
    return { bundle, omr, decision, readId: decision?.status === "ok" ? decision.id : null, reasons };
  });

  const issues = rosterIssues(items.map((i) => ({ bundleIndex: i.bundle.index, id: i.readId })), roster);
  return items.map((i) => {
    const reasons = [...i.reasons, ...(issues.get(i.bundle.index) ?? []).map((text) => ({ source: "roster" as const, text }))];
    return { ...i, reasons, status: reasons.length === 0 ? "ready" : "needs_review" };
  });
}

/**
 * Who each bundle goes to. Ready bundles use the ID read from the cover;
 * needs_review bundles have no student until a human picks one.
 */
export function resolveStudent(item: ReviewItem, humanChoice: string | undefined): string | null {
  if (humanChoice) return humanChoice;
  return item.status === "ready" ? item.readId : null;
}

/** Export/send gate: every bundle must resolve to a student. */
export function canExport(item: ReviewItem, humanChoice: string | undefined): boolean {
  return resolveStudent(item, humanChoice) !== null;
}
