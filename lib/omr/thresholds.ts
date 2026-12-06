/**
 * OMR decision thresholds (DECISIONS.md, 2026-12-06, provisional).
 * Measured on 5 hand-filled covers (test-data/fake_omr_fills_2026-12-06.csv):
 * max empty bubble 0.000, faintest filled bubble 0.275, smallest gap 0.275.
 * Second batch, 12 covers with erasures and light marks
 * (test-data/fake_omr_fills_2026-12-06_b.csv): erasure residue up to 0.082,
 * faintest filled 0.328. Both values still sit inside the gap. No real
 * double-mark sample yet. Set to null to send every cover to review again.
 */
export interface OmrThresholds {
  /** The darkest bubble in a column must reach this fill ratio. */
  fillThreshold: number;
  /** Darkest minus second darkest must be at least this. */
  margin: number;
}

export const OMR_THRESHOLDS: OmrThresholds | null = { fillThreshold: 0.15, margin: 0.15 };
