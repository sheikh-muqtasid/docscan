# NTC Document Scanner — Blocked Requirements & Architecture Plan (Phase 5)

This document specifies **only** the items blocked on NTC servers, staff accounts, external certificates, or app store accounts. **No fake logins, mock screens, or placeholder cloud buttons exist in the app.**

Existing local storage and document logic live behind a small service layer (`src/services/storageService.js`, `src/services/settingsService.js`, `src/services/signatureService.js`) so a future sync client can plug in without rewriting UI screens.

---

## 1. Staff Login & Roles

- **What NTC must provide:** Identity provider (OIDC/OAuth2 or JWT API) hosted inside Pakistan, approved password/MFA policy, role definitions (`staff`, `officer`, `admin`, `auditor`), and account provisioning/deprovisioning owner.
- **Proposed API:**
  - `POST /api/v1/auth/login` → `{ accessToken, refreshToken, expiresIn, user: { id, name, office, role } }`
  - `POST /api/v1/auth/refresh` → rotate tokens
  - `POST /api/v1/auth/logout` → revoke current device session
  - `GET  /api/v1/auth/me` → current staff profile & permissions
- **Data model:** `users(id, email, display_name, office_id, role, active, created_at)`, `sessions(id, user_id, device_id, refresh_hash, expires_at, revoked_at)`.
- **Open questions:** Should the app stay usable offline without login for pilot users? Is Active Directory / LDAP federation required?
- **Estimated work:** 2–3 weeks (backend + mobile auth & Keystore token storage).

## 2. NTC Cloud Upload & Sync Across Devices

- **What NTC must provide:** On-premise / Pakistan-hosted object storage (S3-compatible or NAS gateway), TLS certificate, retention policy, backup policy, and upload quota per user/office.
- **Proposed API:**
  - `GET  /api/v1/documents?since=<cursor>` → list changed metadata + tombstones
  - `PUT  /api/v1/documents/{id}` → upload metadata + version (`If-Match` ETag for conflict detection)
  - `PUT  /api/v1/documents/{id}/blob` → chunked/resumable encrypted upload (SHA-256 verified)
  - `GET  /api/v1/documents/{id}/blob` → download specific version
  - `DELETE /api/v1/documents/{id}` → soft-delete tombstone for sync
- **Conflict handling:** Optimistic locking via `version` / `ETag`. On `409 Conflict`, keep **both** copies locally (`"Doc (Server)"` and `"Doc (This phone)"`) so no official document is ever silently overwritten.
- **Data model:** `documents(id, owner_id, office_id, folder_id, name, version, sha256, size_bytes, deleted_at, updated_at)`, `folders(id, owner_id, name, version, deleted_at, updated_at)`.
- **Open questions:** End-to-end encryption (server cannot read PDFs) vs server-side encryption at rest? Max document size? Retention period?
- **Estimated work:** 4–6 weeks (including offline queue, retry, and conflict UI).

## 3. Share by Link (Expiry, Password, Cancel)

- **What NTC must provide:** Public/intranet HTTPS gateway URL, short-link domain owned by NTC, rate limiting, and malware/size policy.
- **Proposed API:**
  - `POST   /api/v1/shares` `{ documentId, expiresAt, password?, maxDownloads? }` → `{ shareId, url }`
  - `GET    /api/v1/shares?documentId=...` → list active links
  - `DELETE /api/v1/shares/{shareId}` → revoke immediately
  - `GET    /s/{token}` → password gate (if set) + watermarked PDF stream
- **Data model:** `share_links(id, document_id, created_by, token_hash, password_hash, expires_at, revoked_at, download_count, max_downloads)`.
- **Open questions:** Should links work only inside NTC VPN/network or over public internet? Mandatory expiry (e.g., 7 days)?
- **Estimated work:** 2–3 weeks.

## 4. Audit Log & Remote Sign-Out

- **What NTC must provide:** Append-only log store (immutable retention policy), SIEM export format if required, and admin console owner.
- **Proposed API:**
  - `POST /api/v1/audit/events` (batched offline queue) → `{ eventType, documentId, deviceId, occurredAt, meta }`
  - `GET  /api/v1/audit/events?documentId=...` (admin/auditor role)
  - `POST /api/v1/devices/{deviceId}/revoke` → remote sign-out + wipe flag on next check-in
- **Data model:** `audit_events(id, actor_user_id, office_id, device_id, event_type, document_id, ip, occurred_at)`.
- **Open questions:** Which events are mandatory (view, scan, export, print, share, redact, delete)? Retention duration (1–7 years)?
- **Estimated work:** 2 weeks.

## 5. Certified Digital Signature

- **What NTC must provide:** Licensed Certificate Authority (CA) contract in Pakistan (under Electronic Transactions Ordinance 2002), HSM/signing API or user PKCS#12 provisioning, and legal sign-off on LTV/timestamping requirements.
- **Proposed API:**
  - `POST /api/v1/sign/hash` `{ documentId, digestSha256, reason, location }` → CMS/PAdES detached signature
  - `GET  /api/v1/sign/verify/{documentId}` → certificate chain & revocation status
- **Data model:** `signatures(id, document_id, signer_id, cert_serial, signed_at, digest_sha256, ltv_status)`.
- **Open questions:** Server-side HSM signing vs on-device smartcard/USB token? Mandatory RFC 3161 TSA timestamp server?
- **Estimated work:** 3–6 weeks (plus CA procurement & legal approval).

## 6. e-Office Integration

- **What NTC must provide:** Written approval from the responsible government authority, sandbox credentials, API specification (REST/SOAP), field mapping (file number, diary number, subject, recipient office), and attachment size/format rules.
- **Proposed API:** Adapter microservice translating DocScan PDFs + metadata into e-Office diary/attachment endpoints.
- **Open questions:** Does e-Office accept searchable PDF/A-2b? What authentication scheme (mTLS, OAuth2, API key)?
- **Estimated work:** 3–5 weeks after receiving API docs and sandbox access.

## 7. iPhone Build & App Store Release

- **What NTC must provide:** Organization Apple Developer Program account ($99/year), D-U-N-S number, privacy policy URL, App Store metadata/screenshots, and macOS build machine or cloud build (EAS Build).
- **Android-only parts & iOS replacements:**

| Current Android part | Status on iOS | Required iOS replacement |
|---|---|---|
| `expo-document-scanner` (Google ML Kit Document Scanner) | Unsupported on Expo Go; native build uses Apple VisionKit | Build native iOS dev/release client (VisionKit `VNDocumentCameraViewController` is already supported by `expo-document-scanner` natively) |
| `DocScanOcrModule.kt` (`com.google.mlkit:text-recognition:16.0.1`) | Android only | Swift Expo/RN module using Apple **Vision** (`VNRecognizeTextRequest`, built-in offline on iOS) |
| `DocScanTranslateModule.kt` (`com.google.mlkit:translate:17.0.3`) | Android only | Apple **Translation** framework (iOS 17.4+) or Google ML Kit iOS pod |
| `ToastAndroid` in `scannerService.js` | Android only | Guarded by `Platform.OS === 'android'`; use inline banner/label on iOS (already shown in `IdCardPreviewModal`) |
| `android/app/src/release/AndroidManifest.xml` & Gradle signing | Android only | `Info.plist` usage strings + Xcode provisioning profile / App Store signing |
| `allowBackup`, `FLAG_SECURE` (future Phase 3 hardening) | Android only | iOS Data Protection class + blur overlay on `AppState` inactive |

- **Estimated work:** 3–5 weeks (with Mac or EAS Build access).

## 8. Google Play Release

- **What NTC must provide:** NTC Organization Google Play Developer account, identity verification, **production release keystore** (created and held by NTC, never committed to Git), public privacy policy URL, Data Safety form answers, and formal security/penetration review sign-off.
- **Prepared now:**
  - `android/app/build.gradle` reads optional `android/keystore.properties` (outside Git) for release signing.
  - Template provided in `android/keystore.properties.example`.
  - Release `.aab` command (after placing real `keystore.properties` and keystore outside Git):
    ```powershell
    cd android
    .\gradlew.bat bundleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
    ```
    Output: `android\app\build\outputs\bundle\release\app-release.aab`.
- **Estimated work:** 1–2 weeks once NTC accounts and security review are approved.
