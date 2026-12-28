// qrService.js - Offline QR content parser, safety checker, image scanner, and contact helper.
// Never logs QR content, never sends it anywhere, and never opens anything automatically.

import { scanFromURLAsync } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const ALLOWED_OPEN_SCHEMES = new Set(['https', 'http', 'tel', 'sms', 'mailto']);

const SHORTENER_DOMAINS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'rebrand.ly', 'rb.gy', 'cutt.ly', 'shorturl.at', 'tiny.cc', 's.id', 'lnkd.in',
  'trib.al', 'adf.ly', 'bl.ink', 'short.io', 'v.gd', 'qr.ae', 'q-r.to', 'qr.link',
  'u.to', 'x.co', 'soo.gd', 'clicky.me', 'bc.vc', 't.ly', 'bitly.com', 'fb.me',
  'amzn.to', 'youtu.be',
]);

function unescapeWifiValue(value) {
  return String(value || '')
    .replace(/\\;/g, ';')
    .replace(/\\:/g, ':')
    .replace(/\\,/g, ',')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function unescapeVcardValue(value) {
  return String(value || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

// Pure JS UTF-8 byte decoder (works reliably in Hermes and Node without relying on TextDecoder).
function utf8BytesToString(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0 && i < bytes.length) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
    } else if ((b1 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const b4 = bytes[i++];
      let cp = ((b1 & 0x07) << 18) | ((b2 & 0x3f) << 12) | ((b3 & 0x3f) << 6) | (b4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += '\uFFFD';
    }
  }
  return out;
}

function decodeQuotedPrintableUtf8(input) {
  // Remove quoted-printable soft line breaks ("=\r\n" or "=\n") first.
  const joined = String(input || '').replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < joined.length; i += 1) {
    const ch = joined[i];
    if (ch === '=' && i + 2 < joined.length && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(joined.charCodeAt(i) & 0xff);
    }
  }
  return utf8BytesToString(bytes);
}

function isIpv4Host(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return false;
  }
  return [1, 2, 3, 4].every((i) => Number(match[i]) <= 255);
}

function isIpHost(host) {
  if (!host) {
    return false;
  }
  if (isIpv4Host(host)) {
    return true;
  }
  if (/^\[[0-9a-fA-F:]+\]$/.test(host) || /^[0-9a-fA-F:]+:[0-9a-fA-F:]+$/.test(host)) {
    return true;
  }
  return /^\d+$/.test(host) || /^0x[0-9a-fA-F]+$/i.test(host);
}

function isShortenerHost(host) {
  const lower = String(host || '').toLowerCase().replace(/^www\./, '');
  if (!lower) {
    return false;
  }
  if (SHORTENER_DOMAINS.has(lower)) {
    return true;
  }
  for (const domain of SHORTENER_DOMAINS) {
    if (lower.endsWith(`.${domain}`)) {
      return true;
    }
  }
  return false;
}

function hasPunycodeLabel(host) {
  const labels = String(host || '').toLowerCase().split('.');
  return labels.some((label) => label.startsWith('xn--'));
}

// Normalize backslashes to forward slashes so "evil.com\@google.com" parses host as evil.com.
function splitUrlParts(rawUrl) {
  const cleaned = String(rawUrl || '').trim().replace(/\\/g, '/');
  const match = /^(https?):\/\/([^/?#\s]+)(.*)?$/i.exec(cleaned);
  if (!match) {
    return null;
  }
  const scheme = match[1].toLowerCase();
  const authority = match[2];
  const rest = match[3] || '';
  const hasAtBeforeHost = authority.includes('@');
  const withoutUser = hasAtBeforeHost
    ? authority.slice(authority.lastIndexOf('@') + 1)
    : authority;

  let host = withoutUser;
  if (withoutUser.startsWith('[')) {
    const closeIdx = withoutUser.indexOf(']');
    host = closeIdx >= 0 ? withoutUser.slice(0, closeIdx + 1) : withoutUser;
  } else {
    const colonIdx = withoutUser.indexOf(':');
    host = colonIdx >= 0 ? withoutUser.slice(0, colonIdx) : withoutUser;
  }

  return {
    scheme,
    host,
    hasAtBeforeHost,
    fullUrl: `${scheme}://${authority}${rest}`,
  };
}

// EMVCo CRC-16/CCITT-FALSE check (poly 0x1021, init 0xFFFF).
function computeCrc16Ccitt(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= (text.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function isValidEmvPaymentQr(trimmed) {
  if (!trimmed.startsWith('000201') || trimmed.length < 16) {
    return false;
  }
  let pos = 0;
  let lastTag = '';
  let lastLen = 0;
  let lastVal = '';
  let fieldCount = 0;

  while (pos < trimmed.length) {
    if (pos + 4 > trimmed.length) {
      return false;
    }
    const tag = trimmed.slice(pos, pos + 2);
    const lenStr = trimmed.slice(pos + 2, pos + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return false;
    }
    const len = Number(lenStr);
    const valStart = pos + 4;
    const valEnd = valStart + len;
    if (valEnd > trimmed.length) {
      return false;
    }
    lastTag = tag;
    lastLen = len;
    lastVal = trimmed.slice(valStart, valEnd);
    pos = valEnd;
    fieldCount += 1;
  }

  if (fieldCount < 3 || lastTag !== '63' || lastLen !== 4 || !/^[0-9A-Fa-f]{4}$/.test(lastVal)) {
    return false;
  }
  const payloadForCrc = trimmed.slice(0, trimmed.length - 4);
  return computeCrc16Ccitt(payloadForCrc) === lastVal.toUpperCase();
}

function parseWifi(raw) {
  const body = raw.slice(5);
  const fields = { T: '', S: '', P: '', H: '' };
  let key = '';
  let val = '';
  let readingKey = true;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (readingKey) {
      if (ch === ':') {
        readingKey = false;
      } else {
        key += ch;
      }
    } else if (ch === '\\' && i + 1 < body.length) {
      val += ch + body[i + 1];
      i += 1;
    } else if (ch === ';') {
      const upperKey = key.trim().toUpperCase();
      if (upperKey in fields) {
        fields[upperKey] = unescapeWifiValue(val);
      }
      key = '';
      val = '';
      readingKey = true;
    } else {
      val += ch;
    }
  }
  if (!readingKey && key.trim()) {
    const upperKey = key.trim().toUpperCase();
    if (upperKey in fields) {
      fields[upperKey] = unescapeWifiValue(val);
    }
  }

  return {
    type: 'wifi',
    label: 'WiFi network',
    raw,
    wifi: {
      auth: fields.T || 'Unknown',
      ssid: fields.S || '',
      password: fields.P || '',
      hidden: /^true$/i.test(fields.H),
    },
    openScheme: null,
    openUri: null,
  };
}

function parseSemicolonKeyValues(body) {
  const fields = {};
  let key = '';
  let val = '';
  let readingKey = true;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (readingKey) {
      if (ch === ':') {
        readingKey = false;
      } else {
        key += ch;
      }
    } else if (ch === '\\' && i + 1 < body.length) {
      val += ch + body[i + 1];
      i += 1;
    } else if (ch === ';') {
      const upperKey = key.trim().toUpperCase();
      if (upperKey) {
        fields[upperKey] = unescapeWifiValue(val);
      }
      key = '';
      val = '';
      readingKey = true;
    } else {
      val += ch;
    }
  }
  if (!readingKey && key.trim()) {
    fields[key.trim().toUpperCase()] = unescapeWifiValue(val);
  }
  return fields;
}

function parseVcard(raw) {
  // First join quoted-printable soft line breaks ("=\r\n" or "=\n") on QP properties,
  // then unfold standard vCard folded lines (CRLF + space/tab).
  const rawLines = raw.split(/\r?\n/);
  const lines = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    let line = rawLines[i];
    const colonIdx = line.indexOf(':');
    const isQp = colonIdx > 0 && /QUOTED-PRINTABLE/i.test(line.slice(0, colonIdx));
    if (isQp) {
      while (line.endsWith('=') && i + 1 < rawLines.length) {
        line = `${line.slice(0, -1)}${rawLines[i + 1]}`;
        i += 1;
      }
    } else {
      while (i + 1 < rawLines.length && /^[ \t]/.test(rawLines[i + 1])) {
        line += rawLines[i + 1].slice(1);
        i += 1;
      }
    }
    lines.push(line);
  }

  let fullName = '';
  let structuredName = '';
  let org = '';
  let address = '';
  let website = '';
  const phones = [];
  const emails = [];

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      continue;
    }
    const prop = line.slice(0, colonIdx);
    const propUpper = prop.toUpperCase();
    // Strip optional group prefix like "item1.TEL" -> "TEL".
    const baseName = propUpper.split(';')[0].replace(/^[A-Z0-9-]+\./, '');
    const isQuotedPrintable = /QUOTED-PRINTABLE/i.test(propUpper);
    let rawValue = line.slice(colonIdx + 1);
    if (isQuotedPrintable) {
      rawValue = decodeQuotedPrintableUtf8(rawValue);
    }
    const value = unescapeVcardValue(rawValue);
    if (!value) {
      continue;
    }

    if (baseName === 'FN' && !fullName) {
      fullName = value;
    } else if (baseName === 'N' && !structuredName) {
      const parts = value.split(';').map((p) => p.trim()).filter(Boolean);
      structuredName = parts.length >= 2 ? `${parts[1]} ${parts[0]}` : parts[0] || '';
    } else if (baseName === 'TEL') {
      phones.push(value.replace(/^tel:/i, '').trim());
    } else if (baseName === 'EMAIL') {
      emails.push(value.replace(/^mailto:/i, '').trim());
    } else if (baseName === 'ORG' && !org) {
      org = value.replace(/;+/g, ' ').trim();
    } else if (baseName === 'ADR' && !address) {
      address = value.split(';').map((p) => p.trim()).filter(Boolean).join(', ');
    } else if (baseName === 'URL' && !website) {
      website = value;
    }
  }

  return {
    type: 'contact',
    label: 'Contact',
    raw,
    contact: {
      name: fullName || structuredName || 'Contact',
      phones: phones.filter(Boolean),
      emails: emails.filter(Boolean),
      org,
      address,
      website,
      vcard: raw,
    },
    openScheme: null,
    openUri: null,
  };
}

function parseMecard(raw) {
  const body = raw.slice(7);
  const parts = body.split(/(?<!\\);/);
  let name = '';
  let org = '';
  let address = '';
  let website = '';
  const phones = [];
  const emails = [];

  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).toUpperCase();
    const value = unescapeWifiValue(part.slice(idx + 1)).trim();
    if (!value) {
      continue;
    }
    if (key === 'N' && !name) name = value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    else if (key === 'TEL') phones.push(value.replace(/^tel:/i, '').trim());
    else if (key === 'EMAIL') emails.push(value.replace(/^mailto:/i, '').trim());
    else if (key === 'ORG' && !org) org = value;
    else if (key === 'ADR' && !address) address = value;
    else if (key === 'URL' && !website) website = value;
  }

  const vcardLines = ['BEGIN:VCARD', 'VERSION:3.0'];
  if (name) {
    vcardLines.push(`FN:${name}`);
    vcardLines.push(`N:${name};;;;`);
  }
  phones.forEach((p) => vcardLines.push(`TEL:${p}`));
  emails.forEach((e) => vcardLines.push(`EMAIL:${e}`));
  if (org) vcardLines.push(`ORG:${org}`);
  if (address) vcardLines.push(`ADR:;;${address};;;;`);
  if (website) vcardLines.push(`URL:${website}`);
  vcardLines.push('END:VCARD');

  return {
    type: 'contact',
    label: 'Contact',
    raw,
    contact: {
      name: name || 'Contact',
      phones,
      emails,
      org,
      address,
      website,
      vcard: vcardLines.join('\r\n'),
    },
    openScheme: null,
    openUri: null,
  };
}

function parseQueryParam(query, paramName) {
  if (!query) {
    return '';
  }
  const pairs = query.split('&');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    const k = (eq >= 0 ? pair.slice(0, eq) : pair).toLowerCase();
    if (k === paramName.toLowerCase()) {
      const v = eq >= 0 ? pair.slice(eq + 1) : '';
      try {
        return decodeURIComponent(v.replace(/\+/g, ' '));
      } catch {
        return v;
      }
    }
  }
  return '';
}

function buildPlainText(raw) {
  return {
    type: 'text',
    label: 'Plain text',
    raw,
    openScheme: null,
    openUri: null,
  };
}

function buildUrlResult(raw, urlCandidate) {
  const parts = splitUrlParts(urlCandidate);
  if (!parts) {
    return buildPlainText(raw);
  }
  const isHttp = parts.scheme === 'http';
  const isIpAddress = isIpHost(parts.host);
  const isShortener = isShortenerHost(parts.host);
  const isPunycode = hasPunycodeLabel(parts.host);
  const warnings = [];

  if (parts.hasAtBeforeHost) {
    warnings.push(`Link contains "@" before the host. The real site is ${parts.host}.`);
  }
  if (isHttp) {
    warnings.push('Uses HTTP (not encrypted). Avoid entering passwords or personal details.');
  }
  if (isIpAddress) {
    warnings.push('Uses a number (IP) address instead of a normal site name.');
  }
  if (isShortener) {
    warnings.push('Shortened link — the final destination is hidden.');
  }
  if (isPunycode) {
    warnings.push('Uses an encoded (xn--) site name — could be a look-alike address.');
  }

  return {
    type: 'url',
    label: 'Web link',
    raw,
    url: parts.fullUrl,
    host: parts.host,
    isHttp,
    isIpAddress,
    isShortener,
    isPunycode,
    hasAtBeforeHost: parts.hasAtBeforeHost,
    warnings,
    openScheme: parts.scheme,
    openUri: parts.fullUrl,
  };
}

/**
 * Classifies and parses raw QR text without altering or logging it.
 * Only allows opening https, http, tel, sms, and mailto schemes.
 */
export function parseQrContent(rawInput) {
  const raw = typeof rawInput === 'string' ? rawInput : String(rawInput ?? '');
  const trimmed = raw.trim();

  if (!trimmed) {
    return buildPlainText(raw);
  }

  // EMVCo / RAAST / bank payment QR code — only when TLV structure and CRC-16 checksum are valid.
  if (isValidEmvPaymentQr(trimmed)) {
    return {
      type: 'payment',
      label: 'Payment QR',
      raw,
      openScheme: null,
      openUri: null,
    };
  }

  if (/^WIFI:/i.test(trimmed)) {
    return parseWifi(trimmed);
  }

  if (/^BEGIN:VCARD/i.test(trimmed)) {
    return parseVcard(trimmed);
  }

  if (/^MECARD:/i.test(trimmed)) {
    return parseMecard(trimmed);
  }

  if (/^tel:/i.test(trimmed)) {
    const number = trimmed.slice(4).trim();
    const safeNumber = number.replace(/[^0-9+*#().,;\-\s]/g, '').trim();
    if (!safeNumber) {
      return buildPlainText(raw);
    }
    return {
      type: 'phone',
      label: 'Phone number',
      raw,
      phone: safeNumber,
      openScheme: 'tel',
      openUri: `tel:${safeNumber.replace(/\s+/g, '')}`,
    };
  }

  if (/^SMSTO:/i.test(trimmed)) {
    const rest = trimmed.slice(6);
    const colonIdx = rest.indexOf(':');
    const number = (colonIdx >= 0 ? rest.slice(0, colonIdx) : rest)
      .replace(/[^0-9+*#()\-\s]/g, '')
      .trim();
    const body = colonIdx >= 0 ? rest.slice(colonIdx + 1) : '';
    const uri = number
      ? `sms:${number.replace(/\s+/g, '')}${body ? `?body=${encodeURIComponent(body)}` : ''}`
      : null;
    return {
      type: 'sms',
      label: 'SMS message',
      raw,
      smsNumber: number,
      smsBody: body,
      openScheme: uri ? 'sms' : null,
      openUri: uri,
    };
  }

  if (/^sms:/i.test(trimmed)) {
    const rest = trimmed.slice(4);
    const qIdx = rest.indexOf('?');
    let numberRaw = rest;
    let body = '';
    if (qIdx >= 0) {
      numberRaw = rest.slice(0, qIdx);
      body = parseQueryParam(rest.slice(qIdx + 1), 'body');
    } else {
      const colonIdx = rest.indexOf(':');
      if (colonIdx >= 0) {
        numberRaw = rest.slice(0, colonIdx);
        body = rest.slice(colonIdx + 1);
      }
    }
    const number = numberRaw.replace(/[^0-9+*#()\-\s]/g, '').trim();
    const uri = number
      ? `sms:${number.replace(/\s+/g, '')}${body ? `?body=${encodeURIComponent(body)}` : ''}`
      : null;
    return {
      type: 'sms',
      label: 'SMS message',
      raw,
      smsNumber: number,
      smsBody: body,
      openScheme: uri ? 'sms' : null,
      openUri: uri,
    };
  }

  if (/^mailto:/i.test(trimmed)) {
    const rest = trimmed.slice(7);
    const qIdx = rest.indexOf('?');
    const email = (qIdx >= 0 ? rest.slice(0, qIdx) : rest).trim();
    const query = qIdx >= 0 ? rest.slice(qIdx + 1) : '';
    const subject = parseQueryParam(query, 'subject');
    const body = parseQueryParam(query, 'body');
    const queryParts = [];
    if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
    if (body) queryParts.push(`body=${encodeURIComponent(body)}`);
    const openUri = email
      ? `mailto:${email}${queryParts.length ? `?${queryParts.join('&')}` : ''}`
      : null;
    return {
      type: 'email',
      label: 'Email',
      raw,
      email,
      emailSubject: subject,
      emailBody: body,
      openScheme: openUri ? 'mailto' : null,
      openUri,
    };
  }

  if (/^MATMSG:/i.test(trimmed)) {
    const fields = parseSemicolonKeyValues(trimmed.slice(7));
    const email = (fields.TO || '').trim();
    const subject = fields.SUB || '';
    const body = fields.BODY || '';
    const queryParts = [];
    if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
    if (body) queryParts.push(`body=${encodeURIComponent(body)}`);
    const openUri = email
      ? `mailto:${email}${queryParts.length ? `?${queryParts.join('&')}` : ''}`
      : null;
    return {
      type: 'email',
      label: 'Email',
      raw,
      email,
      emailSubject: subject,
      emailBody: body,
      openScheme: openUri ? 'mailto' : null,
      openUri,
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return buildUrlResult(raw, trimmed);
  }

  // Bare "www.example.com" link: treat as HTTPS web link.
  if (/^www\.[a-z0-9-]+(\.[a-z0-9-]+)+([/?#\\][^\s]*)?$/i.test(trimmed)) {
    return buildUrlResult(raw, `https://${trimmed}`);
  }

  return buildPlainText(raw);
}

export function isAllowedOpenScheme(parsed) {
  return Boolean(
    parsed &&
      parsed.openScheme &&
      ALLOWED_OPEN_SCHEMES.has(parsed.openScheme) &&
      typeof parsed.openUri === 'string' &&
      parsed.openUri.length > 0
  );
}

export function canSaveQrToHistory(parsed) {
  if (!parsed || !parsed.raw) {
    return false;
  }
  return parsed.type !== 'wifi' && parsed.type !== 'payment';
}

export async function scanQrFromImageUri(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    return [];
  }
  try {
    const results = await scanFromURLAsync(uri, ['qr']);
    if (!Array.isArray(results) || results.length === 0) {
      return [];
    }
    const seen = new Set();
    const out = [];
    for (const item of results) {
      const value = typeof item?.data === 'string' ? item.data : '';
      if (value && !seen.has(value)) {
        seen.add(value);
        out.push(value);
      }
    }
    return out;
  } catch (error) {
    console.warn('QR image scan failed:', error?.message || 'unknown_error');
    return [];
  }
}

export async function saveContactViaSystem(parsed) {
  const vcard = parsed?.contact?.vcard;
  if (!vcard) {
    throw new Error('No contact details found.');
  }
  const vcfFile = new File(Paths.cache, `docscan_contact_${Date.now()}.vcf`);
  await vcfFile.write(vcard);

  const canPreview = await vcfFile.canPreview({ mimeType: 'text/vcard' });
  if (canPreview) {
    await vcfFile.preview({ mimeType: 'text/vcard', title: 'Save Contact' });
    return;
  }
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('No Contacts app is available on this device.');
  }
  await Sharing.shareAsync(vcfFile.uri, {
    mimeType: 'text/vcard',
    dialogTitle: 'Save Contact',
  });
}
