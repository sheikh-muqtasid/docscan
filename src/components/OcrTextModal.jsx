// OcrTextModal.jsx - Phase 3.1 English OCR, Searchable PDF, and Phase 3.3 Word/Excel/PowerPoint export.
// Runs bundled offline ML Kit Text Recognition v2 (Latin). Never logs document text.

import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  loadAiOcrKey,
  recognizeImageWithAiOcr,
} from '../services/aiOcrService';
import {
  createSearchablePdfFile,
  recognizeImageText,
  recognizeImageTextUrdu,
} from '../services/ocrService';
import { base64ToBytes } from '../services/pdfService';
import {
  OFFICE_MIME_TYPES,
  buildDocxBytes,
  buildPptxBytes,
  buildXlsxBytes,
  groupWordsIntoTable,
  saveAndShareOfficeFile,
  saveOfficeFileToPhone,
} from '../services/officeExportService';
import { decryptStoredFileToTemp } from '../services/storageService';
import { toSafeFileName } from '../utils/format';

export function OcrTextModal({
  visible,
  document,
  pageSizeMode,
  onSaveOcrMetadata, // ({ docId, ocrText, ocrPages })
  onSaveSearchablePdf, // ({ doc, tempPdfUri, jpgUris, pageCount })
  onOpenTranslate, // (text)
  onClose,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [tab, setTab] = useState('text'); // 'text' | 'excel'
  const [ocrPages, setOcrPages] = useState([]);
  const [fullText, setFullText] = useState('');
  const [includeWordImages, setIncludeWordImages] = useState(true);
  const [includePptText, setIncludePptText] = useState(true);
  const [tableRows, setTableRows] = useState([['']]);
  const [isBusy, setIsBusy] = useState(false);
  const [busyLang, setBusyLang] = useState(''); // 'en' | 'ur' | ''
  const [busyMessage, setBusyMessage] = useState('');

  useEffect(() => {
    if (!visible || !document) return;
    setTab('text');
    const existingPages = Array.isArray(document.ocrPages) ? document.ocrPages : [];
    setOcrPages(existingPages);
    setFullText(typeof document.ocrText === 'string' ? document.ocrText : '');
    const allWords = existingPages.flatMap((p) => (Array.isArray(p?.words) ? p.words : []));
    setTableRows(allWords.length > 0 ? groupWordsIntoTable(allWords) : [['']]);
  }, [visible, document]);

  const runOcr = async (lang = 'en') => {
    const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
    if (jpgs.length === 0) {
      Alert.alert('No page images', 'This document has no saved page images to scan for text.');
      return;
    }

    const isAi = lang === 'ai';
    const isUrdu = lang === 'ur';
    let apiKey = '';
    if (isAi) {
      apiKey = await loadAiOcrKey();
      if (!apiKey) {
        Alert.alert(
          'Gemini API key needed',
          'Add your free Gemini API key in Settings → High-Accuracy AI OCR first.'
        );
        return;
      }
    }

    setIsBusy(true);
    setBusyLang(lang);
    const label = isAi ? 'AI OCR' : isUrdu ? 'Urdu' : 'English';
    setBusyMessage(`Reading ${label} (page 1 of ${jpgs.length})...`);
    try {
      const results = [];
      for (let i = 0; i < jpgs.length; i += 1) {
        setBusyMessage(`Reading ${label} (page ${i + 1} of ${jpgs.length})...`);
        const uri = await decryptStoredFileToTemp(jpgs[i]);
        const pageOcr = isAi
          ? await recognizeImageWithAiOcr(uri, apiKey)
          : isUrdu
            ? await recognizeImageTextUrdu(uri)
            : await recognizeImageText(uri);
        results.push(pageOcr);
        const partialJoined = results
          .map((r, idx) => (jpgs.length > 1 ? `--- Page ${idx + 1} ---\n${r.text}` : r.text))
          .join('\n\n')
          .trim();
        setFullText(partialJoined);
      }
      const joined = results
        .map((r, i) => (results.length > 1 ? `--- Page ${i + 1} ---\n${r.text}` : r.text))
        .join('\n\n')
        .trim();
      setOcrPages(results);
      setFullText(joined);
      const allWords = results.flatMap((r) => (Array.isArray(r.words) ? r.words : []));
      setTableRows(allWords.length > 0 ? groupWordsIntoTable(allWords) : [['']]);
      await onSaveOcrMetadata?.({ docId: document.id, ocrText: joined, ocrPages: results });
      if (!joined) {
        Alert.alert(
          'No text found',
          isUrdu
            ? 'Offline Tesseract could not read this page. For Nastaliq Urdu or handwriting, try "High-Accuracy AI OCR".'
            : 'No readable text was found.'
        );
      }
    } catch (error) {
      Alert.alert('OCR failed', error?.message || 'Could not recognize text on this device.');
    } finally {
      setIsBusy(false);
      setBusyLang('');
      setBusyMessage('');
    }
  };

  const confirmAndRunAiOcr = () => {
    Alert.alert(
      'Use High-Accuracy AI OCR?',
      'This sends the selected page image(s) to Google Gemini over the internet for near-perfect Urdu Nastaliq, English, and handwriting transcription. Do not send classified official papers.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => runOcr('ai') },
      ]
    );
  };

  const handleSaveTextEdits = async () => {
    await onSaveOcrMetadata?.({ docId: document.id, ocrText: fullText, ocrPages });
    Alert.alert('Saved', 'Text saved and added to document search.');
  };

  const handleCopy = async () => {
    if (!fullText.trim()) return;
    await Clipboard.setStringAsync(fullText);
    Alert.alert('Copied', 'Text copied to clipboard.');
  };

  const handleShareText = async () => {
    if (!fullText.trim()) return;
    await Share.share({ message: fullText });
  };

  const loadPageImagesBase64 = async () => {
    const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
    const list = [];
    for (let i = 0; i < jpgs.length; i += 1) {
      const tempUri = await decryptStoredFileToTemp(jpgs[i]);
      const f = new File(tempUri);
      const b64 = f.exists ? await f.base64() : '';
      list.push({
        uri: tempUri,
        jpgBase64: b64,
        text: ocrPages[i]?.text || (i === 0 ? fullText : ''),
        words: ocrPages[i]?.words || [],
        imageWidth: ocrPages[i]?.imageWidth || 0,
        imageHeight: ocrPages[i]?.imageHeight || 0,
      });
    }
    return list;
  };

  const handleMakeSearchablePdf = async () => {
    if (ocrPages.length === 0) {
      Alert.alert('Run OCR first', 'Tap "Recognize text" before building a searchable PDF.');
      return;
    }
    setIsBusy(true);
    setBusyMessage('Building searchable PDF...');
    try {
      const pageData = await loadPageImagesBase64();
      const tempPdfUri = await createSearchablePdfFile({
        pages: pageData,
        pageSizeMode,
      });
      // Copy page JPGs to temp cache so replaceDocumentPages never touches live source files.
      const tempJpgUris = [];
      for (let i = 0; i < pageData.length; i += 1) {
        const src = pageData[i];
        if (!src.jpgBase64) continue;
        const tempJpg = new File(Paths.cache, `docscan_ocr_tmp_${Date.now()}_${i + 1}.jpg`);
        await tempJpg.write(src.jpgBase64, { encoding: 'base64' });
        tempJpgUris.push(tempJpg.uri);
      }
      await onSaveSearchablePdf?.({
        doc: document,
        tempPdfUri,
        jpgUris: tempJpgUris,
        pageCount: pageData.length,
      });
      Alert.alert('Searchable PDF ready', 'An invisible text layer was added behind each page.');
    } catch (error) {
      Alert.alert('Failed', error?.message || 'Could not build searchable PDF.');
    } finally {
      setIsBusy(false);
      setBusyMessage('');
    }
  };

  const deliverOfficeExport = ({ bytes, fileName, mimeType, dialogTitle }) => {
    Alert.alert(dialogTitle || 'Export ready', 'Save this file to your phone or share it?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Share',
        onPress: async () => {
          try {
            await saveAndShareOfficeFile({ bytes, fileName, mimeType, dialogTitle });
          } catch (error) {
            Alert.alert('Share failed', error?.message || 'Could not share file.');
          }
        },
      },
      {
        text: 'Save to phone',
        onPress: async () => {
          try {
            const res = await saveOfficeFileToPhone({ bytes, fileName, mimeType });
            if (res.saved) {
              Alert.alert(
                'Saved to phone',
                `${res.fileName} was saved in ${res.folder || 'Documents/DocScan'}. It stays on your phone even if you uninstall DocScan.`
              );
            }
          } catch (error) {
            Alert.alert('Save failed', error?.message || 'Could not save file to that folder.');
          }
        },
      },
    ]);
  };

  const handleExportTextPdf = async () => {
    const trimmed = String(fullText || '').trim();
    if (!trimmed) {
      Alert.alert('No text', 'Run OCR first so there is text to export as PDF.');
      return;
    }
    setIsBusy(true);
    setBusyMessage('Creating structured text PDF...');
    try {
      const escapeHtml = (s) =>
        String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      const hasUrdu = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(trimmed);
      const dir = hasUrdu ? 'rtl' : 'ltr';
      const align = hasUrdu ? 'right' : 'left';
      const sections = trimmed
        .split(/\n*---\s*Page\s+\d+\s*---\n*/i)
        .filter((s) => s.trim().length > 0);
      const bodyHtml = sections
        .map((sec, idx) => {
          const paras = sec
            .split(/\n{2,}/)
            .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
            .join('');
          const pageHeader = sections.length > 1 ? `<h2>Page ${idx + 1}</h2>` : '';
          const sep = idx < sections.length - 1 ? '<hr class="sep"/>' : '';
          return `${pageHeader}${paras}${sep}`;
        })
        .join('');
      const html = `<!DOCTYPE html>
<html dir="${dir}">
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: sans-serif; font-size: 13px; line-height: 1.75; color: #0F172A; margin: 0; padding: 28px; direction: ${dir}; text-align: ${align}; }
    h1 { font-size: 18px; margin: 0 0 14px 0; border-bottom: 1px solid #CBD5E1; padding-bottom: 8px; }
    h2 { font-size: 13px; color: #475569; margin: 16px 0 6px 0; }
    p { margin: 0 0 10px 0; word-wrap: break-word; }
    .sep { border: 0; border-top: 1px dashed #CBD5E1; margin: 18px 0; }
  </style>
</head>
<body>
  <h1>${escapeHtml(document?.name || 'Extracted Text')}</h1>
  ${bodyHtml}
</body>
</html>`;

      let bytes = null;
      try {
        const result = await Print.printToFileAsync({
          html,
          width: 595,
          height: 842,
        });
        if (result?.uri) {
          const pdfFile = new File(result.uri);
          const b64 = await pdfFile.base64();
          bytes = base64ToBytes(b64);
        }
      } catch (printErr) {
        if (hasUrdu) {
          throw new Error(
            'Android PDF renderer failed for Urdu text on this phone. Please use "Export Word (.docx)" instead.'
          );
        }
        // Pure-JS pdf-lib fallback for English/Latin text (never fails on Android WebView).
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const pageW = 595;
        const pageH = 842;
        const margin = 48;
        const maxWidth = pageW - margin * 2;
        const fontSize = 11;
        const lineHeight = 16;
        let page = pdfDoc.addPage([pageW, pageH]);
        let y = pageH - margin;
        const drawLine = (line) => {
          if (y < margin + lineHeight) {
            page = pdfDoc.addPage([pageW, pageH]);
            y = pageH - margin;
          }
          page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.06, 0.09, 0.16) });
          y -= lineHeight;
        };
        const rawLines = trimmed.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ').split(/\r?\n/);
        for (const rawLine of rawLines) {
          const words = rawLine.split(/\s+/).filter(Boolean);
          if (words.length === 0) {
            y -= lineHeight * 0.6;
            continue;
          }
          let current = '';
          for (const w of words) {
            const candidate = current ? `${current} ${w}` : w;
            if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
              current = candidate;
            } else {
              if (current) drawLine(current);
              current = w;
            }
          }
          if (current) drawLine(current);
        }
        bytes = await pdfDoc.save();
        void printErr;
      }

      if (!bytes || bytes.length === 0) {
        throw new Error('Could not generate PDF bytes.');
      }
      const base = toSafeFileName(document?.name).replace(/\.pdf$/i, '');
      deliverOfficeExport({
        bytes,
        fileName: `${base}_text.pdf`,
        mimeType: 'application/pdf',
        dialogTitle: 'Export Text as PDF',
      });
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not create text PDF.');
    } finally {
      setIsBusy(false);
      setBusyMessage('');
    }
  };

  const handleExportDocx = async () => {
    setIsBusy(true);
    setBusyMessage('Creating Word (.docx)...');
    try {
      const pageData = await loadPageImagesBase64();
      const bytes = await buildDocxBytes({
        pages: pageData,
        includeImages: includeWordImages,
      });
      const base = toSafeFileName(document?.name).replace(/\.pdf$/i, '');
      deliverOfficeExport({
        bytes,
        fileName: `${base}.docx`,
        mimeType: OFFICE_MIME_TYPES.docx,
        dialogTitle: 'Export to Word (.docx)',
      });
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not create Word document.');
    } finally {
      setIsBusy(false);
      setBusyMessage('');
    }
  };

  const handleExportXlsx = async () => {
    setIsBusy(true);
    setBusyMessage('Creating Excel (.xlsx)...');
    try {
      const bytes = await buildXlsxBytes({
        rows: tableRows,
        sheetName: (document?.name || 'DocScan').slice(0, 31),
      });
      const base = toSafeFileName(document?.name).replace(/\.pdf$/i, '');
      deliverOfficeExport({
        bytes,
        fileName: `${base}.xlsx`,
        mimeType: OFFICE_MIME_TYPES.xlsx,
        dialogTitle: 'Export to Excel (.xlsx)',
      });
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not create Excel workbook.');
    } finally {
      setIsBusy(false);
      setBusyMessage('');
    }
  };

  const handleExportPptx = async () => {
    setIsBusy(true);
    setBusyMessage('Creating PowerPoint (.pptx)...');
    try {
      const pageData = await loadPageImagesBase64();
      const bytes = await buildPptxBytes({
        pages: pageData,
        includeText: includePptText,
      });
      const base = toSafeFileName(document?.name).replace(/\.pdf$/i, '');
      deliverOfficeExport({
        bytes,
        fileName: `${base}.pptx`,
        mimeType: OFFICE_MIME_TYPES.pptx,
        dialogTitle: 'Export to PowerPoint (.pptx)',
      });
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not create PowerPoint presentation.');
    } finally {
      setIsBusy(false);
      setBusyMessage('');
    }
  };

  const updateCell = (rIdx, cIdx, value) => {
    setTableRows((prev) =>
      prev.map((row, ri) =>
        ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : row
      )
    );
  };

  if (!document) return null;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headerMid}>
            <Text style={styles.title} numberOfLines={1}>Text & Export</Text>
            <Text style={styles.subtitle} numberOfLines={1}>{document.name}</Text>
          </View>
          <View style={styles.iconSpacer} />
        </View>

        <View style={styles.tabs}>
          <Pressable
            style={[styles.tabBtn, tab === 'text' && styles.tabActive]}
            onPress={() => setTab('text')}
          >
            <Text style={[styles.tabText, tab === 'text' && styles.tabTextActive]}>OCR & Convert</Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, tab === 'excel' && styles.tabActive]}
            onPress={() => setTab('excel')}
          >
            <Text style={[styles.tabText, tab === 'excel' && styles.tabTextActive]}>Excel table preview</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable style={[styles.primaryBtn, isBusy && styles.disabled]} onPress={() => runOcr('en')} disabled={isBusy}>
            {isBusy && busyLang === 'en' ? (
              <>
                <ActivityIndicator size="small" color={colors.onPrimary} />
                <Text style={styles.primaryText}>{busyMessage || 'Working...'}</Text>
              </>
            ) : (
              <>
                <Ionicons name="scan-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryText}>
                  {ocrPages.length > 0 ? 'Re-run English OCR (offline)' : 'Recognize English text (offline)'}
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={[styles.secondaryBtn, isBusy && styles.disabled]}
            onPress={confirmAndRunAiOcr}
            disabled={isBusy}
          >
            {isBusy && busyLang === 'ai' ? (
              <>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.secondaryText}>{busyMessage || 'Reading with AI OCR...'}</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
                <Text style={styles.secondaryText}>
                  High-Accuracy AI OCR (Urdu & English)
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={[styles.secondaryBtn, isBusy && styles.disabled]}
            onPress={() => runOcr('ur')}
            disabled={isBusy}
          >
            {isBusy && busyLang === 'ur' ? (
              <>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.secondaryText}>{busyMessage || 'Reading Urdu text...'}</Text>
              </>
            ) : (
              <>
                <Ionicons name="language-outline" size={18} color={colors.primary} />
                <Text style={styles.secondaryText}>
                  Urdu OCR (Offline Naskh only)
                </Text>
              </>
            )}
          </Pressable>
          <Text style={styles.hintText}>
            Use High-Accuracy AI OCR (requires free Gemini API key in Settings) for Urdu Nastaliq & handwriting. Offline English OCR stays private on your phone.
          </Text>

          {tab === 'text' ? (
            <>
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.label}>Extracted text (editable)</Text>
                  <Pressable onPress={handleSaveTextEdits}>
                    <Text style={styles.linkText}>Save edits</Text>
                  </Pressable>
                </View>
                <Text style={styles.hintText}>
                  Best for printed English text. Handwritten text may need manual correction.
                </Text>
                <TextInput
                  style={styles.textArea}
                  value={fullText}
                  onChangeText={setFullText}
                  placeholder="Tap 'Recognize English text' above to extract text offline..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                />
                <View style={styles.actionRow}>
                  <Pressable style={styles.secBtn} onPress={handleCopy}>
                    <Ionicons name="copy-outline" size={16} color={colors.primary} />
                    <Text style={styles.secText}>Copy</Text>
                  </Pressable>
                  <Pressable style={styles.secBtn} onPress={handleShareText}>
                    <Ionicons name="share-social-outline" size={16} color={colors.primary} />
                    <Text style={styles.secText}>Share</Text>
                  </Pressable>
                  <Pressable style={styles.secBtn} onPress={() => onOpenTranslate?.(fullText)}>
                    <Ionicons name="language-outline" size={16} color={colors.primary} />
                    <Text style={styles.secText}>Translate</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Searchable PDF</Text>
                <Text style={styles.hintText}>
                  Places an invisible word-aligned text layer behind each page image. Looks identical.
                </Text>
                <Pressable style={styles.exportBtn} onPress={handleMakeSearchablePdf} disabled={isBusy}>
                  <Ionicons name="document-outline" size={18} color={colors.primary} />
                  <Text style={styles.exportText}>Update as Searchable PDF</Text>
                </Pressable>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Export to Word / PowerPoint</Text>
                <Text style={styles.hintText}>
                  Layout may not match the scanned document exactly.
                </Text>
                <View style={styles.toggleRow}>
                  <Text style={styles.toggleLabel}>Include page images in Word (.docx)</Text>
                  <Switch
                    value={includeWordImages}
                    onValueChange={setIncludeWordImages}
                    trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                    thumbColor={includeWordImages ? colors.primary : colors.card}
                  />
                </View>
                <Pressable style={styles.exportBtn} onPress={handleExportDocx} disabled={isBusy}>
                  <Ionicons name="document-text-outline" size={18} color={colors.primary} />
                  <Text style={styles.exportText}>Export Word (.docx)</Text>
                </Pressable>

                <Pressable style={styles.exportBtn} onPress={handleExportTextPdf} disabled={isBusy}>
                  <Ionicons name="document-outline" size={18} color={colors.primary} />
                  <Text style={styles.exportText}>Export Text as PDF (.pdf)</Text>
                </Pressable>

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleLabel}>Include editable text in PowerPoint (.pptx)</Text>
                  <Switch
                    value={includePptText}
                    onValueChange={setIncludePptText}
                    trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                    thumbColor={includePptText ? colors.primary : colors.card}
                  />
                </View>
                <Pressable style={styles.exportBtn} onPress={handleExportPptx} disabled={isBusy}>
                  <Ionicons name="easel-outline" size={18} color={colors.primary} />
                  <Text style={styles.exportText}>Export PowerPoint (.pptx)</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Excel table preview & edit</Text>
              <Text style={styles.hintText}>
                Check and correct cells before exporting. CNIC and phone numbers are stored as text so leading zeros are never lost.
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View style={styles.tableWrap}>
                  {tableRows.slice(0, 40).map((row, rIdx) => (
                    <View key={`r-${rIdx}`} style={styles.tableRow}>
                      {row.map((cell, cIdx) => (
                        <TextInput
                          key={`c-${rIdx}-${cIdx}`}
                          style={styles.tableCell}
                          value={cell}
                          onChangeText={(val) => updateCell(rIdx, cIdx, val)}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
              <Pressable style={styles.exportBtn} onPress={handleExportXlsx} disabled={isBusy}>
                <Ionicons name="grid-outline" size={18} color={colors.primary} />
                <Text style={styles.exportText}>Export Excel (.xlsx)</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    iconSpacer: { width: 44 },
    headerMid: { flex: 1, alignItems: 'center' },
    title: { fontSize: 18, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 12, color: colors.textMuted },
    tabs: { flexDirection: 'row', paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.sm },
    tabBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    tabText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    tabTextActive: { color: colors.onPrimary },
    scroll: { flex: 1 },
    content: { padding: SPACING.lg, gap: SPACING.md },
    primaryBtn: {
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    primaryText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
    secondaryBtn: {
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    secondaryText: { fontSize: 14, fontWeight: '700', color: colors.primary },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      gap: SPACING.sm,
      ...shadows.card,
    },
    cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    hintText: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
    linkText: { fontSize: 13, fontWeight: '700', color: colors.primary },
    textArea: {
      minHeight: 140,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      fontSize: 14,
      color: colors.text,
    },
    actionRow: { flexDirection: 'row', gap: SPACING.xs + 2 },
    secBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    secText: { fontSize: 12, fontWeight: '700', color: colors.primary },
    toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    toggleLabel: { flex: 1, fontSize: 13, color: colors.text },
    exportBtn: {
      minHeight: 44,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    exportText: { fontSize: 14, fontWeight: '700', color: colors.primary },
    tableWrap: { gap: 4, paddingVertical: 4 },
    tableRow: { flexDirection: 'row', gap: 4 },
    tableCell: {
      width: 120,
      minHeight: 36,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      paddingHorizontal: 6,
      fontSize: 12,
      color: colors.text,
    },
    disabled: { opacity: 0.6 },
  });
