// Formatting and filename helpers for dates, file sizes, page counts, and safe share names.

/**
 * Pads a number with a leading zero so it always has at least two digits.
 * Input: value (number).
 * Returns: two-digit (or longer) string.
 */
function padTwoDigits(value) {
  return String(value).padStart(2, '0');
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Builds the default document name in local time: "<prefix> 24 Dec 2026 11.40".
 * Inputs: date (Date, optional), prefix (string, optional; defaults to "Scan").
 * Returns: formatted default name string.
 */
export function formatDefaultDocumentName(date = new Date(), prefix = 'Scan') {
  const day = padTwoDigits(date.getDate());
  const month = SHORT_MONTHS[date.getMonth()] || 'Jan';
  const year = date.getFullYear();
  const hours = padTwoDigits(date.getHours());
  const minutes = padTwoDigits(date.getMinutes());
  return `${prefix} ${day} ${month} ${year} ${hours}.${minutes}`;
}

/**
 * Formats an ISO timestamp as a readable local date and time string.
 * Input: isoString (string).
 * Returns: formatted date/time string, or empty string if invalid.
 */
export function formatDateTime(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const year = date.getFullYear();
  const month = padTwoDigits(date.getMonth() + 1);
  const day = padTwoDigits(date.getDate());
  const hours = padTwoDigits(date.getHours());
  const minutes = padTwoDigits(date.getMinutes());
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

/**
 * Formats a byte count into a short human-readable string (B, KB, or MB).
 * Input: bytes (number).
 * Returns: formatted size string.
 */
export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Formats a page count with proper singular/plural wording.
 * Input: pageCount (number).
 * Returns: string such as "1 page" or "3 pages".
 */
export function formatPageCount(pageCount) {
  const safeCount = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 0;
  return safeCount === 1 ? '1 page' : `${safeCount} pages`;
}

/**
 * Converts a display name into a filesystem-safe PDF filename for sharing.
 * Input: displayName (string).
 * Returns: safe filename ending in ".pdf".
 */
export function toSafeFileName(displayName) {
  const raw = typeof displayName === 'string' ? displayName.trim() : '';
  const withoutExtension = raw.replace(/\.pdf$/i, '');
  const sanitized = withoutExtension
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80);

  const stem = sanitized.length > 0 ? sanitized : 'DocScan';
  return `${stem}.pdf`;
}

/**
 * Converts a display name into a filesystem-safe JPG filename for sharing a saved page.
 * Inputs: displayName (string), pageNumber (number, optional), totalPages (number, optional).
 * Returns: safe filename ending in ".jpg".
 */
export function toSafeJpgFileName(displayName, pageNumber = 1, totalPages = 1) {
  const raw = typeof displayName === 'string' ? displayName.trim() : '';
  const withoutExtension = raw.replace(/\.(pdf|jpe?g)$/i, '');
  const sanitized = withoutExtension
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 70);

  const stem = sanitized.length > 0 ? sanitized : 'DocScan';
  if (totalPages > 1) {
    return `${stem} - Page ${pageNumber}.jpg`;
  }
  return `${stem}.jpg`;
}
