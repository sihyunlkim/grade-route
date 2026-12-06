# Decisions

Decisions from SPEC.md section 11, made by the project owner. One line each: date, decision, reason.

| Date | Decision | Reason |
|---|---|---|
| 2026-12-06 | Exam code is "E" + 4 random characters (e.g. `E7K2Q`) from an alphabet without 0/O/1/I/L | SPEC text says "E + 4자" while its example `E7K2` has 3; followed the text. Look-alike characters removed so a code read by eye is unambiguous |
| 2026-12-06 | OMR digit labels (0-9) are printed left of the bubble rows, not inside the bubbles | Empty bubble interiors mean OMR only measures the student's pencil, not printed ink |
| 2026-12-06 | Page QR "14 mm" is the code itself; the 1 mm white margin sits outside it | Reading of SPEC section 4 |
