# DocScan Pilot & Security Review Pack (`v2.0.0`)

Use this pack to roll out the DocScan pilot to 10–20 NTC users and complete the security review before approving the app for official documents.

> **Important:** Do **not** test with real personal IDs, confidential letters, or official secrets during the pilot. Use sample printed documents only.

---

## 1. Pilot Rollout Steps (10–20 Users)

1. **Build the signed pilot APK** (with NTC keystore in `android/keystore.properties` once available; keep `armeabi-v7a` for older 32-bit phones).
2. **Pre-install check:** Confirm the APK installs cleanly **over** an earlier version without losing saved documents (zero-loss migration from plaintext to `.enc` files).
3. **Distribute:**
   - The `DocScan-v2.0.0` APK
   - [USER_GUIDE.md](USER_GUIDE.md) (one-page guide)
   - [SECURITY.md](SECURITY.md) (security note)
4. **Assign roles:**
   - **Pilot lead (NTC contact):** collects feedback and crash/bug reports.
   - **Security reviewer:** executes Section 3 below and signs off before official use.
5. **Run duration:** 1–2 weeks across at least 2 low-cost Android phones (3–4 GB RAM) and 1 modern phone (Android 13+).

---

## 2. Low-Cost Phone Test Matrix

Record phone model, Android version, RAM, and result (`PASS` / `FAIL` / `NOTES`) for each row.

| # | Test Case | Pass Condition | Low-cost #1 | Low-cost #2 | Modern Phone |
|---|---|---|---|---|---|
| 1 | Fresh install + App Lock (6+ digit PIN + Fingerprint) | Locks on cold start and after background timeout; 5 wrong PINs trigger delay | ☐ | ☐ | ☐ |
| 2 | Upgrade over `v1.9.3` (migration) | All previously saved PDFs and folders still open and are migrated to `.enc` | ☐ | ☐ | ☐ |
| 3 | Normal scan (1 page + 5 pages) | Auto edge detection, crop, enhance, save PDF without freezing | ☐ | ☐ | ☐ |
| 4 | CNIC mode (front + back) | Retake works per side; both centred on 1 A4 page at real card size (85.6 × 54 mm) | ☐ | ☐ | ☐ |
| 5 | Passport mode | Full tools (Filter/Colour, Re-crop, Rotate, Retake) work; 125 × 88 mm on A4 | ☐ | ☐ | ☐ |
| 6 | Mixed orientation + Arrange | Portrait + landscape + portrait PDF keeps each page's shape after reorder & rotate | ☐ | ☐ | ☐ |
| 7 | Blur warning | Sharp text = no warning; motion-blurred photo = banner shown | ☐ | ☐ | ☐ |
| 8 | 20-page stress test | Scan/import 20 pages, enhance, save PDF with no crash or OOM | ☐ | ☐ | ☐ |
| 9 | Document & folder passwords | Wrong password rejected; unlocked doc opens; removal works | ☐ | ☐ | ☐ |
| 10 | QR scan (offline / airplane mode) | Link warning shown for `http://` / `@` / `xn--`; nothing opens automatically | ☐ | ☐ | ☐ |
| 11 | Redaction (masking) | Masked text/image is gone from exported PDF and cannot be undone | ☐ | ☐ | ☐ |
| 12 | English OCR + Searchable PDF + Export | `.docx`, `.xlsx`, `.pptx` open cleanly; CNIC leading zeros preserved in Excel | ☐ | ☐ | ☐ |
| 13 | Dark & Light theme | All screens readable, instant toggle, no restart required | ☐ | ☐ | ☐ |
| 14 | Timing benchmark | Record seconds to enhance 1 page and seconds to save 10 pages | `___s / ___s` | `___s / ___s` | `___s / ___s` |
| 15 | Low-memory / interrupted scan | Phone call or app switch during scan does not lose saved docs | ☐ | ☐ | ☐ |

---

## 3. Security Reviewer Checklist

Run these checks on the **release APK** (`DocScan-v2.0.0`):

- [ ] **Permissions check:** Run `aapt dump permissions <apk>` and confirm `RECORD_AUDIO` and `SYSTEM_ALERT_WINDOW` are **absent**.
- [ ] **Cloud backup disabled:** Confirm `android:allowBackup="false"` in the merged release manifest.
- [ ] **Screenshot & Recents blocking:** Turn App Lock / privacy ON, try taking a screenshot (must be blocked), and open Recent Apps switcher (content must be hidden).
- [ ] **Encrypted storage at rest:** Copy files from the app's private `files/scans/` directory (using `adb` on a debuggable/rooted test device) and confirm:
  - PDFs are stored as `.pdf.enc`, images as `.jpg.enc`, metadata as `documents.enc` / `folders.enc`.
  - Opening any `.enc` file in a PDF viewer, image viewer, or text editor fails (no plaintext headers like `%PDF-` or JPEG magic bytes).
- [ ] **Temporary cache cleanup:** Share or print a document, then close/reopen DocScan. Confirm `cacheDir` no longer contains `docscan_tmp_*`, `docscan_dec_*`, `docscan_export_*`, `docscan_ocr_*`, or leftover `.pdf`/`.docx`/`.xlsx`/`.pptx` files.
- [ ] **No unintended public copies:** Saving a document inside DocScan must **not** create an unencrypted copy in `Documents/DocScan/`. Only explicit **Save to phone** exports should write there.
- [ ] **PIN & password storage:** Inspect metadata/preferences — verify no plaintext PIN or document password exists anywhere (only PBKDF2-HMAC-SHA256 salt + hash).
- [ ] **No sensitive logging:** Review `adb logcat` during scanning, locking, OCR, and QR scanning — confirm no document text, filenames, QR payloads, PINs, passwords, or keys appear in logs.
- [ ] **Offline verification:** Turn on Airplane Mode — scanning, enhancement, saving, searching, locking, English OCR, and QR detection must all work with zero network calls.
- [ ] **Signing key check:** Before any official rollout, confirm the APK is signed with NTC's production keystore (`android/keystore.properties`), **not** the public Android debug key.

---

## 4. Sign-Off

| Role | Name | Signature / Approval | Date |
|---|---|---|---|
| NTC Pilot Contact | | | |
| Security Reviewer | | | |
| Release Owner | | | |

**Decision:** ☐ Approved for pilot · ☐ Approved for official use · ☐ Hold (see issues below)
