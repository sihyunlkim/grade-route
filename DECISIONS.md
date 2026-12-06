# Decisions

Decisions from SPEC.md section 11, made by the project owner. One line each: date, decision, reason.

| Date | Decision | Reason |
|---|---|---|
| 2026-12-06 | Exam code is "E" + 4 random characters (e.g. `E7K2Q`) from an alphabet without 0/O/1/I/L | SPEC text says "E + 4자" while its example `E7K2` has 3; followed the text. Look-alike characters removed so a code read by eye is unambiguous |
| 2026-12-06 | OMR digit labels (0-9) are printed left of the bubble rows, not inside the bubbles | Empty bubble interiors mean OMR only measures the student's pencil, not printed ink |
| 2026-12-06 | Page QR "14 mm" is the code itself; the 1 mm white margin sits outside it | Reading of SPEC section 4 |
| 2026-12-06 | OMR review rule 1 (blank / too light): if in any column the darkest bubble's fill ratio is below `FILL_THRESHOLD`, the bundle is `needs_review` | A missing or faint mark must never become a guessed digit |
| 2026-12-06 | OMR review rule 2 (ambiguous): if in any column (darkest - second darkest) is below `MARGIN`, the bundle is `needs_review`; never auto-pick the darker bubble | Double marks and erasures go to a human |
| 2026-12-06 | Roster rule: an ID not in the roster, or the same ID in more than one bundle, makes ALL bundles with that ID `needs_review` (none is picked) | Picking one of two claimants could send one student's sheets to another family |
| 2026-12-06 | Any `needs_review` bundle cannot be exported or sent until a human picks the student from a roster dropdown | Ambiguity is resolved by a person, not by the system |
| 2026-12-06 | `FILL_THRESHOLD` and `MARGIN`: not set yet. To be set between the max empty value and the min filled value measured on hand-filled test scans (debug view / `npm run omr:debug`) | Thresholds come from measurements, not guesses. Until set, every cover is `needs_review` |
