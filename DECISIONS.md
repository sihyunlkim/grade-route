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
| 2026-12-06 | (Claude, delegated) Also `needs_review`: a QR that is not a GradeRoute code, faces before the first cover, a face whose total disagrees with its cover | Not listed in SPEC 5; follows principle 3 ("when unsure, a human checks") |
| 2026-12-06 | (Claude, delegated) Fill ratio = mean darkness inside 70% of the bubble radius, 0 = this scan's paper (p90 luma), 1 = this scan's printed black (alignment marks) | Comparable across scanners and brightness settings; the outline is left out |
| 2026-12-06 | (Claude, delegated) Per-student PDFs include the cover by default (setting on the export screen) | The parent sees the student's handwritten name and ID, one more chance to catch a misdelivery; can be turned off |
| 2026-12-06 | (Claude, delegated) Faces scanned upside down are turned upright in the student PDF, judged from where the QR was found versus where it was printed | Parents should not get rotated pages; the QR position is already known |
| 2026-12-06 | `FILL_THRESHOLD` = 0.15, `MARGIN` = 0.15 (provisional) | 5 hand-filled covers, 150 bubbles (`test-data/fake_omr_fills_2026-12-06.csv`): max empty 0.000, faintest filled 0.275 (light pencil), smallest darkest-second gap 0.275. Both set inside 0..0.275 with ~0.13 headroom each side. No erasure or double-mark samples yet: re-check when those are scanned |
| 2026-12-06 | (Claude) A face with no QR at 150 dpi is rendered again at 300 dpi before it is treated as blank | On the fake skewed scan one 14 mm QR was missed at 150 dpi and read at 250/300 dpi. Costs time only on blank faces (36-face scan: 7 s -> 17 s) |
| 2026-12-06 | Optional numbered copies: QR `GS|<code>|<copy>|<face>|<total>`; the sorter groups by copy number, the cover OMR links copy to student. One shared set (old 4-field QR) stays available | Without copy numbers a lost cover silently merges a student into the previous one and is only hinted at. With them every face knows its set, so a coverless copy and mixed sets are caught exactly. Sets are still handed out anonymously |
| 2026-12-06 | (Claude) A copy with no cover is `needs_review` (a human picks the student from its pages) | Its student cannot be read without the cover OMR |
| 2026-12-06 | Keep `FILL_THRESHOLD` = 0.15, `MARGIN` = 0.15 after a second scan | 12 hand-filled covers incl. erasures (`test-data/fake_omr_fills_2026-12-06_b.csv`): erasure residue / darkest empty bubble 0.082, faintest filled 0.328, smallest gap 0.328. 0.15 leaves 0.068 above the worst erasure and 0.18 below the faintest mark. Still no real double-mark sample (rule 2 only tested with drawn marks) |
