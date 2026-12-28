// officeExportService.js - Offline pure-JS Word (.docx), Excel (.xlsx), and PowerPoint (.pptx) exporter.
// Uses JSZip to emit standards-compliant OOXML archives that work in Hermes with Buffer polyfill.
// Never logs document text or paths.

import JSZip from 'jszip';
import { NativeModules } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const { DocScanStorage } = NativeModules;

export const OFFICE_MIME_TYPES = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanBase64(b64) {
  const s = String(b64 || '');
  const idx = s.indexOf(',');
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function toColumnLetters(indexZeroBased) {
  let n = indexZeroBased + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

/**
 * Rebuilds table rows and columns from OCR word bounding boxes.
 * Keeps all values as strings so CNIC numbers and leading zeros in phone numbers are never lost.
 */
export function groupWordsIntoTable(words = []) {
  const valid = (Array.isArray(words) ? words : []).filter(
    (w) => w && typeof w.text === 'string' && w.text.trim().length > 0
  );
  if (valid.length === 0) {
    return [['']];
  }

  const heights = valid.map((w) => Math.max(8, Number(w.height) || 12)).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 14;
  const rowThreshold = medianH * 0.65;

  const sortedByY = [...valid].sort((a, b) => (a.y || 0) - (b.y || 0));
  const rawRows = [];
  for (const w of sortedByY) {
    const cy = (w.y || 0) + (w.height || medianH) / 2;
    let targetRow = rawRows.find((r) => Math.abs(r.cy - cy) <= rowThreshold);
    if (!targetRow) {
      targetRow = { cy, words: [] };
      rawRows.push(targetRow);
    }
    targetRow.words.push(w);
    targetRow.cy =
      targetRow.words.reduce((s, it) => s + (it.y || 0) + (it.height || medianH) / 2, 0) /
      targetRow.words.length;
  }

  rawRows.sort((a, b) => a.cy - b.cy);

  // Cluster horizontal gaps into columns: gap > 2.0 * medianH starts a new column cell.
  const colGapThreshold = medianH * 1.8;
  const rows = rawRows.map((row) => {
    const ws = row.words.sort((a, b) => (a.x || 0) - (b.x || 0));
    const cells = [];
    let currentText = ws[0].text.trim();
    let prevEnd = (ws[0].x || 0) + (ws[0].width || 0);
    for (let i = 1; i < ws.length; i += 1) {
      const w = ws[i];
      const gap = (w.x || 0) - prevEnd;
      if (gap > colGapThreshold) {
        cells.push(currentText);
        currentText = w.text.trim();
      } else {
        currentText = `${currentText} ${w.text.trim()}`;
      }
      prevEnd = Math.max(prevEnd, (w.x || 0) + (w.width || 0));
    }
    cells.push(currentText);
    return cells;
  });

  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

// -------------------- Word (.docx) --------------------
export async function buildDocxBytes({ pages = [], includeImages = true }) {
  const zip = new JSZip();
  const safePages = pages.length > 0 ? pages : [{ text: '' }];

  const mediaItems = [];
  const docRels = [];
  const bodyParts = [];

  safePages.forEach((p, idx) => {
    const pageNum = idx + 1;
    const paragraphs = String(p.text || '')
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (includeImages && p.jpgBase64) {
      const rId = `rIdImg${pageNum}`;
      const fileName = `page${pageNum}.jpg`;
      mediaItems.push({ fileName, base64: cleanBase64(p.jpgBase64) });
      docRels.push(
        `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/>`
      );
      const cx = 5486400; // ~6 inches in EMU
      const aspect = p.width && p.height ? p.height / p.width : 1.414;
      const cy = Math.min(7315200, Math.round(cx * aspect));
      bodyParts.push(
        `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pageNum}" name="Page ${pageNum}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${pageNum}" name="${fileName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
      );
    }

    if (paragraphs.length === 0) {
      bodyParts.push(`<w:p><w:r><w:t></w:t></w:r></w:p>`);
    } else {
      for (const line of paragraphs) {
        bodyParts.push(
          `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
        );
      }
    }

    if (idx < safePages.length - 1) {
      bodyParts.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    }
  });

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${docRels.join('\n')}
</Relationships>`
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>
  </w:body>
</w:document>`
  );

  for (const m of mediaItems) {
    zip.file(`word/media/${m.fileName}`, m.base64, { base64: true });
  }

  return zip.generateAsync({ type: 'uint8array' });
}

// -------------------- Excel (.xlsx) --------------------
export async function buildXlsxBytes({ rows = [['']], sheetName = 'DocScan' }) {
  const zip = new JSZip();
  const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [['']];
  const safeSheet = escapeXml(String(sheetName || 'DocScan').slice(0, 31));

  // Explicit inlineStr + text number format (@) preserves CNIC & phone leading zeros!
  const rowXml = safeRows
    .map((cells, rIdx) => {
      const rNum = rIdx + 1;
      const cellXml = (Array.isArray(cells) ? cells : [String(cells ?? '')])
        .map((val, cIdx) => {
          const ref = `${toColumnLetters(cIdx)}${rNum}`;
          return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellXml}</row>`;
    })
    .join('\n    ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheet}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // numFmtId="49" is Excel's built-in Text format ("@") so leading zeros stay intact.
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="49" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowXml}
  </sheetData>
</worksheet>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

// -------------------- PowerPoint (.pptx) --------------------
export async function buildPptxBytes({ pages = [], includeText = true }) {
  const zip = new JSZip();
  const safePages = pages.length > 0 ? pages : [{ text: '' }];
  const slideOverrides = [];
  const presRels = [];
  const sldIds = [];

  safePages.forEach((p, idx) => {
    const n = idx + 1;
    const rId = `rIdSlide${n}`;
    slideOverrides.push(
      `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
    presRels.push(
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/>`
    );
    sldIds.push(`<p:sldId id="${255 + n}" r:id="${rId}"/>`);

    const slideRels = [];
    const shapes = [];

    if (p.jpgBase64) {
      const imgFile = `slide${n}.jpg`;
      zip.file(`ppt/media/${imgFile}`, cleanBase64(p.jpgBase64), { base64: true });
      slideRels.push(
        `<Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgFile}"/>`
      );
      const boxW = includeText && String(p.text || '').trim() ? 4572000 : 8229600;
      const boxH = 6000000;
      shapes.push(
        `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${n}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="304800" y="428625"/><a:ext cx="${boxW}" cy="${boxH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
      );
    }

    if (includeText && String(p.text || '').trim()) {
      const textX = p.jpgBase64 ? 5100000 : 457200;
      const textW = p.jpgBase64 ? 3600000 : 8229600;
      const textLines = String(p.text || '')
        .split(/\r?\n/)
        .map((line) => `<a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`)
        .join('');
      shapes.push(
        `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Text ${n}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${textX}" y="428625"/><a:ext cx="${textW}" cy="6000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${textLines}</p:txBody></p:sp>`
      );
    }

    zip.file(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${slideRels.join('\n')}
</Relationships>`
    );

    zip.file(
      `ppt/slides/slide${n}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  });

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideOverrides.join('\n  ')}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels.join('\n  ')}
</Relationships>`
  );

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>
    ${sldIds.join('\n    ')}
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="6858000" type="screen4x3"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  return zip.generateAsync({ type: 'uint8array' });
}

function sanitizeOfficeFileName(fileName) {
  return String(fileName || 'DocScan_export')
    .replace(/[<>:"/\\|?*\x00-\x1F\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '') || 'DocScan_export';
}

/**
 * Saves the real Office (.docx/.xlsx/.pptx) file directly to the phone's public
 * Documents/DocScan folder (survives app uninstall / Clear Data) with no picker needed.
 * Falls back to the system folder picker if the native module is unavailable.
 */
export async function saveOfficeFileToPhone({ bytes, fileName, mimeType }) {
  const safeName = sanitizeOfficeFileName(fileName);

  if (DocScanStorage && typeof DocScanStorage.saveCopyToDocuments === 'function') {
    const tempFile = new File(Paths.cache, `docscan_export_${Date.now()}_${safeName}`);
    await tempFile.write(bytes);
    try {
      const res = await DocScanStorage.saveCopyToDocuments(tempFile.uri, safeName, mimeType);
      return {
        saved: true,
        uri: res?.uri || '',
        folder: res?.folder || 'Documents/DocScan',
        fileName: res?.fileName || safeName,
      };
    } finally {
      try {
        if (tempFile.exists) tempFile.delete();
      } catch {
        // Ignore temp cleanup failure.
      }
    }
  }

  let pickedDir;
  try {
    pickedDir = await Directory.pickDirectoryAsync();
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('cancel') || msg.includes('dismiss')) {
      return { saved: false, canceled: true };
    }
    throw err;
  }
  if (!pickedDir) {
    return { saved: false, canceled: true };
  }

  const targetFile = pickedDir.createFile(safeName, mimeType);
  await targetFile.write(bytes);
  return { saved: true, uri: targetFile.uri, folder: 'Selected folder', fileName: safeName };
}

export async function saveAndShareOfficeFile({ bytes, fileName, mimeType, dialogTitle }) {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device.');
  }
  const safeName = sanitizeOfficeFileName(fileName);
  const file = new File(Paths.cache, safeName);
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: dialogTitle || safeName,
  });
  return file.uri;
}
