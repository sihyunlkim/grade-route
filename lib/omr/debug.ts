import { readColumns } from "./decide";

/**
 * Helpers for choosing FILL_THRESHOLD and MARGIN from measurements.
 * The summary assumes each column on the test sheets has exactly one intended
 * mark (the darkest). Sheets with deliberate double marks or blanks should be
 * looked at in the per-bubble table instead.
 */

export interface FillSummary {
  covers: number;
  /** Smallest "darkest bubble" value over all columns: the faintest real mark. */
  minDarkest: number;
  /** Largest value of any non-darkest bubble: the darkest empty/erased bubble. */
  maxOther: number;
  /** Smallest (darkest - second darkest) over all columns. */
  minGap: number;
}

export function summarizeFills(allFills: number[][][]): FillSummary | null {
  if (allFills.length === 0) return null;
  let minDarkest = Infinity;
  let maxOther = -Infinity;
  let minGap = Infinity;
  for (const fills of allFills) {
    for (const c of readColumns(fills)) {
      minDarkest = Math.min(minDarkest, c.darkest);
      maxOther = Math.max(maxOther, c.second);
      minGap = Math.min(minGap, c.darkest - c.second);
    }
  }
  return { covers: allFills.length, minDarkest, maxOther, minGap };
}

/** CSV with one row per bubble, for spreadsheets. */
export function fillsCsv(rows: { label: string; fills: number[][] }[]): string {
  const out = ["cover,column,digit,fill"];
  for (const r of rows) {
    r.fills.forEach((col, c) => col.forEach((v, d) => out.push(`${r.label},${["hundreds", "tens", "ones"][c]},${d},${v.toFixed(4)}`)));
  }
  return out.join("\n") + "\n";
}
