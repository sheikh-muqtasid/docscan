# DocScan One-Page Phone Test Checklist (`v1.9.0`, build `13`)

Use **sample documents only** (never real personal papers). Test on a real Android phone (including a **4 GB RAM** device for the 20-page test).

**Device:** ___________________ &nbsp;&nbsp; **Android:** ________ &nbsp;&nbsp; **RAM:** ______ GB &nbsp;&nbsp; **Date:** ____________

---

## 1. Upgrade & Startup
- [ ] Install over previous version; all existing saved PDFs still open.
- [ ] **Settings** shows `Version 1.9.0 (build 13)`.
- [ ] **Release permissions:** Android App Info shows no Microphone (`RECORD_AUDIO`) or Display Over Other Apps (`SYSTEM_ALERT_WINDOW`).

## 2. Core Scanning & Editing (Both Light & Dark Themes)
- [ ] Switch **System default / Light / Dark** in Settings — instant switch, contrast readable everywhere, **cold-start in Dark mode has no white flash**.
- [ ] Scanned page previews and PDFs stay **white** in Dark mode; QR camera stays **dark**.
- [ ] **Camera scan (auto edge crop)** — scan 3 pages (Portrait → Landscape → Portrait).
- [ ] **Gallery import** — import up to 20 photos at once.
- [ ] **4-corner Re-crop** & **Rotate 90°** — edits stay non-destructive before saving.
- [ ] **Filters:** `Auto`, `Colour`, `Original`, `Greyscale`, `B&W`, plus `Apply to all`.
- [ ] **Blur warning:** Sharp page = no warning; blank page = no warning; motion-blurred / half-blurred page = warning banner + thumbnail icon + pre-save reminder. *(Record `__DEV__` blur scores if calibrating `blurConfig.js`.)*
- [ ] **Mixed PDF sizes (`Auto A4`):** Portrait → Landscape → Portrait keeps each page's orientation, including after **Arrange** reorder and rotating one page. Try `Fit to scan` and `A4 portrait`.
- [ ] **ID Card (CNIC):** Guided `1. Front` → `2. Back` screen appears first, toast shows side, **Retake Front** & **Retake Back** work, PDF has **Front on top** and **Back on bottom** at real size (`85.6 × 54 mm`).
- [ ] **Passport:** Photo page saved at real size (`125 × 88 mm`) on A4.

## 3. Organise, Share & QR
- [ ] **Folders:** create, rename, move doc, delete (both *Move to Unfiled* and *Delete documents*).
- [ ] **Search & Sort:** search by name **and** OCR text; cycle Newest / Oldest / A–Z / Z–A.
- [ ] **Document `More` sheet:** Rename, Move, Delete, **Cancel**, **X**, tap outside, and Back button all dismiss cleanly.
- [ ] **Share & Print:** Share PDF, Share as JPG (single & multi-page picker), Print menu opens.
- [ ] **QR Scan (offline / Airplane mode):**
  - [ ] `https://evil.com\@google.com/login` → shows `evil.com`, opens cleaned URL.
  - [ ] `https://google.com@evil.example` → warns real site is after `@`.
  - [ ] `https://xn--ggle-0nda.com` → warns about look-alike name.
  - [ ] `www.google.com` → opens as `https://` web link.
  - [ ] `sms:+92300123:Meet at 5` → number `+92300123`, body `Meet at 5`.
  - [ ] `000201 is my order number` → plain text (NOT payment).
  - [ ] Valid EMVCo payment QR → payment card, excluded from history.
  - [ ] WiFi QR → hidden password, Show/Copy, excluded from history.
  - [ ] vCard 2.1 Urdu QP + `item1.TEL:` + vCard 4 `VALUE=uri:tel:`.

## 4. Phase 2 PDF Tools
- [ ] **Signature image:** draw with finger + import photo (white bg removed), switch Black/Blue, move/resize/rotate/delete; labelled *"Signature image"*.
- [ ] **Annotation:** Pen, transparent Highlighter (text underneath readable), Arrow, English & Urdu text (`منظور شدہ`), Zoom (`1×/2×/3×`) + Pan, Undo/Redo.
- [ ] **Watermark:** Normal (single/tiled, page/all) and Traceable (User name + Office from Settings, date/time, short doc ID).
- [ ] **Redaction:** Draw black boxes → confirm warning → test **Save as redacted copy** (original stays) and **Apply permanently** (open PDF & JPG; verify masked area is solid black, old OCR text cleared).

## 5. Phase 3 OCR, Exports & Translation
- [ ] **English OCR (Airplane mode):** extract text, edit & save, Copy/Share, Home search finds OCR words.
- [ ] **Searchable PDF:** looks identical; search/select words in PDF viewer.
- [ ] **Exports:** `.docx` (with & without images), `.xlsx` (preview/edit table; CNIC & phone leading zeros intact), `.pptx` (1 slide per page).
- [ ] **Translation (En ↔ Ur):** download ~30 MB models with Wi-Fi-only option, turn on Airplane mode, translate both directions (typed Urdu for Ur → En); disclaimer & Google attribution visible.

## 6. 20-Page Stress Test (4 GB RAM)
- [ ] Import/scan **20 mixed portrait/landscape pages**, add signature + watermark, save PDF, run OCR, close & reopen app.
- [ ] **Time to enhance 1 page:** ______ s &nbsp;&nbsp; **Time to save 20 pages:** ______ s &nbsp;&nbsp; **No crash?** [ ] Yes / [ ] No
