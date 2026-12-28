# DocScan User Guide (One-Page)

**DocScan** is an offline Android document scanner for NTC. Your scans stay encrypted on your phone unless you choose to share or export them. No account, no ads, and no cloud upload.

---

## 1. First Time Setup & Locking the App
- Open **Settings** (gear icon on Home) → **App Lock**.
- Turn on **App Lock** and choose a **PIN (at least 6 digits)**.
- Optional: enable **Fingerprint** to unlock faster.
- You can choose how long DocScan waits before locking when you switch away (default: 1 minute).
- After 5 wrong PIN attempts, the app adds a short growing delay.
- **Important:** A forgotten PIN **cannot be recovered**. You would have to clear app data and lose saved documents.

## 2. Scanning Documents
Tap **Scan** on the Home screen and choose:
- **Document:** Multi-page camera scanner with automatic edge detection and corner cropping (up to 20 pages per batch).
- **ID card (CNIC):** Scan **1. Front**, then **2. Back**. You can retake either side. Both are placed on one A4 page at real card size (85.6 × 54 mm).
- **Passport:** Scan the open photo page (placed on A4 at real size, 125 × 88 mm).
- **From gallery:** Import existing photos from your phone.

On the **Preview** screen:
- **Auto / Colour / Greyscale / B&W / Original:** Choose the best look for the page (use **Colour** for CNIC, passport, and certificates).
- **Hold to compare:** Press and hold the page to see the original before enhancement.
- **Blur warning:** If a page looks blurry, you can **Retake** or **Keep** it.
- **Rotate / Re-crop / Retake / Delete / Move:** Adjust any page before saving.
- **Arrange:** Drag and drop pages into a new order (available for 2+ pages).
- **Save:** Choose a name, optional folder, page size (**Auto A4**, **Fit to scan**, or **A4 portrait**), and file size (**Small / Medium / Best**).

## 3. QR Codes
- Tap **QR Scan** on the Home screen to scan with the camera or pick a picture from the gallery.
- DocScan never opens links, calls numbers, or pays automatically. Review the warning messages (for example, `http://`, look-alike names, or `@` links) before opening a web link.
- If a scanned document contains a QR code, a **QR found** button appears on it.
- QR history is **OFF** by default (can be turned on in Settings; WiFi passwords and payment codes are never saved).

## 4. Organising & Protecting Files
- **Folders:** Tap **+ Folder** to create folders. Search documents by name (and extracted English text) or sort by date/name.
- **Document menu (`⋯ More`):** Rename, Move to folder, Edit tools, Text & Export (OCR), Set password, or Delete.
- **Document & Folder Passwords:** Set a separate password (minimum 6 characters) on sensitive files or folders.
  - **Important:** A forgotten document or folder password **cannot be recovered**.

## 5. PDF Tools (Edit)
Open any document → **Edit** to add:
- **Signature image:** Draw or import a signature photo (not a certified digital signature).
- **Annotation:** Pen, highlighter, text box, or arrow.
- **Watermark:** Custom text or **Traceable** watermark (your name, office, date/time, and ID from Settings).
- **Mask / Redact:** Permanently blacks out private details from the image and removes hidden OCR text underneath. **Redaction cannot be undone.**

## 6. Text Recognition (OCR), Export & Translation
Open a document → **Text & Export**:
- **English OCR:** Runs fully offline on your phone. Works best on clear **printed** text (handwriting is less accurate). Check and correct the text before official use.
- **Searchable PDF:** Adds an invisible text layer behind the page image so PDF viewers can search and copy text.
- **Export:** Create `.docx` (Word), `.xlsx` (Excel, with table preview), or `.pptx` (PowerPoint) files, or share **PDF / JPG / Print**.
- **Translate (En ↔ Ur):** Uses on-device models (one-time download required, Wi-Fi option available). Always review: *Machine translation. Check before official use.*

## 7. Keeping Your Data Safe
- **Screenshots** are blocked by default (can be changed in Settings).
- When you **Share** or **Print**, DocScan makes a temporary unencrypted copy in private cache and cleans it up when you leave or restart the app.
- Files you explicitly **Save to phone** (`Documents/DocScan/`) or send via another app are **no longer encrypted** by DocScan. Only export official documents to trusted places.
