# DocScan Security Note

**App:** DocScan (`com.docscan.poc`)  
**Platform:** Android (Expo SDK 58, React Native 0.88.2, Hermes, JavaScript + Kotlin native modules)  
**Scope:** Local offline pilot build (no server, no accounts, no ads, no analytics)

---

## 1. Data Stored on the Device

| Data | Location | Protection |
|---|---|---|
| Saved PDFs, page JPGs, thumbnails | App private storage (`files/scans/`) | Encrypted with **AES-256-GCM** (`.pdf.enc`, `.jpg.enc`), random 12-byte IV, 128-bit authentication tag. Master key lives in **Android Keystore** (`docscan_master_aes256_gcm`). |
| Document & folder index (names, folders, OCR text, metadata) | App private storage (`files/scans/`) | Encrypted with **AES-256-GCM** (`documents.enc`, `folders.enc`). |
| App Lock PIN verifier | App private storage | **PBKDF2-HMAC-SHA256** (120,000 iterations, 16-byte random salt), verified in constant time (`MessageDigest.isEqual`). The raw PIN is never stored. |
| Individual document / folder password verifiers | Inside encrypted metadata | **PBKDF2-HMAC-SHA256** (120,000 iterations, 16-byte random salt), constant-time verification. Separate from the App Lock PIN. |
| Temporary share / print / OCR / export files | App private cache (`cacheDir`) | Plaintext **only while needed** for Android share/print/ML Kit/export APIs. Deleted by `clearTempCacheFiles` on app start/background (`docscan_tmp_*`, `docscan_dec_*`, `docscan_export_*`, `docscan_ocr_*`, `.pdf`, `.docx`, `.xlsx`, `.pptx`). |
| Explicit user exports ("Save to phone") | Public `Documents/DocScan/` via `MediaStore` | **Unencrypted** so external apps can open them. Automatic background copies to public storage are **disabled**. |
| QR scan history | Local storage (only if user enables it) | **OFF by default.** Last 50 entries only. WiFi passwords and payment QR codes are never saved to history. |

- **Android Cloud Backup:** Disabled (`android:allowBackup="false"` in `AndroidManifest.xml`).
- **Screenshot & Recents Protection:** `FLAG_SECURE` enabled by default (`MainActivity.kt` + `DocScanCrypto.setSecureScreen`), toggleable in Settings.
- **Logging Policy:** Document text, names, filenames, file paths, QR content, PINs, passwords, salts, hashes, and encryption keys are not written to logs.

---

## 2. Android Permissions

| Permission | Reason | Release APK Status |
|---|---|---|
| `CAMERA` | Document scanning, CNIC/passport capture, QR scanning | Present |
| `INTERNET` | One-time ML Kit model downloads (Document Scanner / Translation) | Present (no app telemetry or cloud upload) |
| `VIBRATE` | Short haptic feedback when a QR code is detected | Present |
| `READ_EXTERNAL_STORAGE` (maxSdk 32) | Gallery import on Android 12 and older | Present |
| `WRITE_EXTERNAL_STORAGE` (maxSdk 32) | Explicit "Save to phone" export on Android 12 and older | Present |
| `RECORD_AUDIO` | Added by React Native / Expo base template | **Removed in release** (`android/app/src/release/AndroidManifest.xml`) |
| `SYSTEM_ALERT_WINDOW` | Used only by React Native dev overlay | **Removed in release** (`android/app/src/release/AndroidManifest.xml`) |

---

## 3. Third-Party Packages & Native SDKs

### Core Native / On-Device ML SDKs
- **Google ML Kit Document Scanner** (`expo-document-scanner` / Google Play services) — on-device edge detection and cropping. Uses on-device ML; requires Google Play services.
- **Google ML Kit Text Recognition v2 (Latin)** (`com.google.mlkit:text-recognition:16.0.1`) — bundled offline English OCR (no network call for scanned pages).
- **Google ML Kit Translation** (`com.google.mlkit:translate:17.0.3`) — on-device English ↔ Urdu translation (requires one-time model download; works offline afterwards).
- **AndroidX Biometric** (`androidx.biometric:biometric:1.1.0`) — native fingerprint / strong biometric prompt.
- **Android Keystore & JCA** — `AES/GCM/NoPadding` (256-bit) and `PBKDF2WithHmacSHA256`.

### Key JavaScript / React Native Libraries
- `expo` (~58.1.5), `react-native` (0.88.2), `react` (19.3.0)
- `@shopify/react-native-skia` (2.14.0) — offline image processing, enhancement rendering, annotations, signatures, redaction.
- `expo-camera` (~58.0.15), `expo-image-picker` (~58.0.10), `expo-file-system` (~58.0.18), `expo-print` (~58.0.9), `expo-sharing` (~58.0.25), `expo-clipboard` (~58.0.4)
- `pdf-lib` (^1.17.1) — local PDF generation and page embedding.
- `jszip` (^3.10.2) + `buffer` (^6.0.3) — local `.docx`, `.xlsx`, and `.pptx` generation.
- `react-native-gesture-handler` (~3.3.0), `react-native-reanimated` (4.7.1), `react-native-sortables` (^1.11.0), `react-native-worklets` (0.13.3)

### Image Enhancement
- `src/services/enhanceService.js` and `src/services/lightMap.js` are pure deterministic mathematics (no AI, no network).

---

## 4. Known Limits & Open Risks

1. **Signing key:** Local test APKs fall back to the public Android debug keystore until NTC supplies a production keystore in `android/keystore.properties` (outside Git). Do **not** distribute debug-signed APKs for production or Play Store upload.
2. **Unrecoverable PINs/passwords:** Because there is no server, a forgotten App Lock PIN or document/folder password cannot be reset or recovered.
3. **Device root / physical compromise:** Files are protected by Android Keystore AES-256-GCM at rest, and Android Keystore prevents simple file extraction, but no mobile app can defend fully against a rooted device or compromised OS.
4. **Password-protected PDFs:** Sharing a password-encrypted PDF file is not yet supported (`pdf-lib` does not natively write encrypted PDFs). Explicit exports and shared files leave DocScan's encrypted container as standard unencrypted files.
5. **No server / audit log yet:** Staff login, NTC server sync, traceable server-backed links, remote wipe, and centralised audit logs are blocked pending NTC infrastructure (see `docs/NTC-REQUIREMENTS.md`).
6. **Urdu OCR:** Not released yet. ML Kit does not support Urdu script; Tesseract accuracy testing on ≥ 30 real pages is still pending.
7. **On-device ML attribution & Play services:** Document scanning relies on Google Play services; English OCR and translation use Google ML Kit on-device models.
8. **Not formally audited:** Code and security controls have been unit-tested in Node, but a formal NTC security review and penetration test on real pilot phones are still required before official document use.
