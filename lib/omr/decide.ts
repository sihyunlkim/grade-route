import type { OmrThresholds } from "./thresholds";

export const COLUMN_NAMES = ["hundreds", "tens", "ones"] as const;

export interface ColumnReading {
  column: (typeof COLUMN_NAMES)[number];
  darkestDigit: number;
  darkest: number;
  secondDigit: number;
  second: number;
}

export type OmrDecision =
  | { status: "ok"; id: string; columns: ColumnReading[]; reasons: [] }
  | { status: "needs_review"; columns: ColumnReading[]; reasons: string[] };

const f = (x: number) => x.toFixed(2);

export function readColumns(fills: number[][]): ColumnReading[] {
  return fills.map((col, i) => {
    const order = col.map((v, d) => ({ v, d })).sort((a, b) => b.v - a.v);
    return {
      column: COLUMN_NAMES[i],
      darkestDigit: order[0].d,
      darkest: order[0].v,
      secondDigit: order[1].d,
      second: order[1].v,
    };
  });
}

/**
 * Review rules 1 and 2 (DECISIONS.md). Never picks the darker of two close
 * bubbles: an ambiguous column always goes to a human.
 */
export function decideId(fills: number[][], thresholds: OmrThresholds | null): OmrDecision {
  const columns = readColumns(fills);
  if (!thresholds) {
    return { status: "needs_review", columns, reasons: ["OMR thresholds are not set yet (FILL_THRESHOLD, MARGIN)"] };
  }
  const reasons: string[] = [];
  for (const c of columns) {
    if (c.darkest < thresholds.fillThreshold) {
      reasons.push(`${c.column} column: no bubble filled enough (darkest ${c.darkestDigit} at ${f(c.darkest)} < ${f(thresholds.fillThreshold)})`);
    } else if (c.darkest - c.second < thresholds.margin) {
      reasons.push(
        `${c.column} column: two bubbles similarly dark (${c.darkestDigit} at ${f(c.darkest)}, ${c.secondDigit} at ${f(c.second)}; gap ${f(c.darkest - c.second)} < ${f(thresholds.margin)})`,
      );
    }
  }
  if (reasons.length > 0) return { status: "needs_review", columns, reasons };
  return { status: "ok", id: columns.map((c) => c.darkestDigit).join(""), columns, reasons: [] };
}
