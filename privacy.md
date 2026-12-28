# DocScan Privacy Policy

**Last updated:** 28 December 2026

DocScan is an offline-first Android document scanner. Your privacy is central to how the app works.

## 1. Data We Collect
- **Google Sign-In:** When you sign in with Google, DocScan reads only your basic **name** and **email address** to identify your local session and optionally pre-fill traceable watermarks.
- **No cloud upload:** Your scanned documents, images, PDFs, OCR text, and QR scans stay **on your phone** and are **never uploaded** to Google or any external server.

## 2. How Data Is Stored & Protected
- Saved documents, images, and metadata are encrypted on the device with **AES-256-GCM** using a key stored in the **Android Keystore**.
- App Lock PINs and document/folder passwords are stored only as salted **PBKDF2-HMAC-SHA256** hashes.
- Android cloud backup is disabled (`allowBackup="false"`).
- Temporary unencrypted files created for sharing or printing are deleted automatically from private cache.

## 3. Permissions Used
- **Camera:** Scanning documents, ID cards, passports, and QR codes.
- **Storage / Photos:** Importing photos from the gallery and saving files you explicitly choose to export.
- **Internet:** Google Sign-In and one-time on-device ML Kit model downloads.

## 4. Third-Party Services & Ads
- **No ads, no analytics, and no tracking SDKs.**
- Document edge detection, English OCR, and translation use **Google ML Kit** on-device.

## 5. Contact & Data Deletion
- Signing out removes your saved account info from the device.
- Uninstalling DocScan or clearing app data permanently deletes all app-stored documents and settings.
