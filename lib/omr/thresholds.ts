/**
 * OMR decision thresholds (DECISIONS.md). Deliberately unset: they will be
 * chosen between the largest empty-bubble value and the smallest filled-bubble
 * value measured on hand-filled test scans. While null, every cover goes to
 * review.
 */
export interface OmrThresholds {
  /** The darkest bubble in a column must reach this fill ratio. */
  fillThreshold: number;
  /** Darkest minus second darkest must be at least this. */
  margin: number;
}

export const OMR_THRESHOLDS: OmrThresholds | null = null;
