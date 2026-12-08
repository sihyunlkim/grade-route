# GradeRoute

Sort batch-scanned graded test sheets by student (page QR + OMR student ID on a cover page),
catch missing students and missing faces, and deliver each student's PDF to their own
Google Drive folder with a parent email notification.

Portfolio side project. **Only fake test data is used.** See `SPEC.md` for the full design
and `DECISIONS.md` for the decisions made along the way.

## Numbered copies (option)

Enter a number of copies on the sheet generator and every set gets its own copy number in the QR
(`GS|<code>|<copy>|<face>|<total>`). Sets are handed out anonymously; at sort time faces are grouped
by copy number and the cover OMR links each copy to a student. A lost cover or two students' sheets
mixed together are then caught exactly. Leave it empty for the original one-shared-set mode.

## Status

- [x] Step 1: sheet generator (cover page + page QR stamping)
- [x] Step 2: scanned PDF -> QR read -> group by student -> missing-face check
- [x] Step 3: OMR read + review screen (thresholds 0.15 / 0.15, checked on 3 hand-filled batches incl. a real double mark)
- [x] Step 4: per-student PDFs (copied from the scan, upside-down faces turned upright, zip download)
- [x] Step 5: Google sign-in + Drive upload (tested with a real account) + sharing with the parent's account, link fallback
- [x] Step 6: parent email via Gmail API (gmail.send) after sharing + KakaoTalk notice copy button
- [x] Extra: `/split` cuts scans or photos with no QR/OMR into N-page PDFs (order only, visual check)
- [ ] Step 7: experiment and results (materials and scoring ready: `npm run experiment:make`, `npm run experiment -- <scan.pdf>`; waiting for the hand-filled scan)

## Develop

```bash
cp .env.example .env.local   # then put your OAuth client ID in it
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests (lib/)
```

Fake test data and quick checks without the UI:

```bash
npm run fake:exam                                   # writes test-data/fake_exam_*.pdf
npm run fake:packet -- test-data/fake_exam_3p.pdf test-data/fake_packet.pdf --duplex
npm run check:qr -- test-data/fake_packet.pdf       # needs pdftoppm (poppler)
npm run fake:scan                                   # writes test-data/fake_scan_{clean,anomalies}.pdf
npm run sort:scan -- test-data/fake_scan_anomalies.pdf   # step 2 pipeline in Node
npm run omr:debug -- my_scan.pdf --csv=fills.csv          # every bubble's fill ratio, for setting thresholds
```

## Layout

- `lib/layout.ts`: every sheet coordinate (SPEC.md section 4). Generator and recognizer share it.
- `lib/qr-payload.ts`: `GS|<exam code>|<face>|<total>` encode/parse.
- `lib/face-plan.ts`: which faces go in the packet (cover, pages, duplex blanks).
- `lib/page-geometry.ts`: viewed top-left mm -> PDF points, including rotated pages.
- `lib/generate-packet.ts`: builds the printable packet with pdf-lib.
- `lib/bundle.ts`: step 2 core. QR texts -> per-student bundles + issues with reasons.
- `lib/omr/`: alignment marks (Otsu + connected components), homography, bubble fill ratios, ID decision rules, unset thresholds.
- `lib/roster.ts`, `lib/review.ts`: roster CSV (header-based), roster rules, per-bundle review items and the export gate.
- `lib/roster-store.ts`, `components/RosterEditor.tsx`, `/students`: in-app student list saved in this browser's localStorage only (CSV import/export, clear button).
- `lib/export-plan.ts`, `lib/student-pdf.ts`: export gate (settled bundles go, the rest are held with a reason) + what goes in each student's PDF; builds it with pdf-lib.
- `lib/notify.ts`, `lib/google/gmail.ts`: parent email and KakaoTalk texts, MIME (RFC 2047 headers, base64 body) and the Gmail send call.
- `lib/review-text.ts`: plain-Korean problem sentences for the review cards, built from the structured review data.
- `app/globals.css`, `components/ui.tsx`, `components/TopBar.tsx`: design tokens and shared pieces from the Figma redesign (fonts via `@fontsource`).
- `lib/google/`, `lib/deliver.ts`: Google sign-in (token model, no secret), minimal Drive client, upload into `GradeRoute/<id>_<name>/`.
- `lib/scan/`: pixel helpers, QR search (corners first, then full face), pdf.js reader.
- `components/PacketGenerator.tsx`, `components/ScanSorter.tsx`: step 1 and 2 UI (`/`, `/sort`). All PDF work runs in the browser.

Font: Noto Sans KR (SIL OFL 1.1), subset, see `public/fonts/README.md`.
