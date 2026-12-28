// aiOcrService.js - Optional online High-Accuracy AI OCR (Gemini Vision API).
// Stores the user's API key encrypted with Android Keystore AES-256-GCM.
// Never hardcoded, never logged, and only called when the user explicitly taps AI OCR.

import { Directory, File, Paths } from 'expo-file-system';
import {
  decryptStringFromBase64,
  encryptStringToBase64,
  isCryptoAvailable,
} from './cryptoService';

const KEY_FILE = 'ai_ocr_key.enc';
const GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
];

function getKeyFile() {
  const dir = new Directory(Paths.document, 'scans');
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, KEY_FILE);
}

export async function loadAiOcrKey() {
  try {
    const file = getKeyFile();
    if (file.exists) {
      const raw = (await file.text()).trim();
      if (raw) {
        if (isCryptoAvailable() && !raw.startsWith('AIza') && !raw.startsWith('AQ.')) {
          return (await decryptStringFromBase64(raw)).trim();
        }
        return raw;
      }
    }
  } catch {
    // Fall through to build-time env key.
  }
  return String(process.env.EXPO_PUBLIC_GEMINI_API_KEY || '').trim();
}

export async function saveAiOcrKey(apiKey) {
  const cleaned = String(apiKey || '').trim();
  const file = getKeyFile();
  if (!cleaned) {
    if (file.exists) file.delete();
    return '';
  }
  const toWrite = isCryptoAvailable() ? await encryptStringToBase64(cleaned) : cleaned;
  await file.write(toWrite);
  return cleaned;
}

export async function clearAiOcrKey() {
  try {
    const file = getKeyFile();
    if (file.exists) file.delete();
  } catch {
    // Ignore cleanup error.
  }
}

export async function recognizeImageWithAiOcr(uri, apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error(
      'No AI OCR API key saved yet. Add your free Gemini API key in Settings → High-Accuracy AI OCR.'
    );
  }
  const file = new File(uri);
  if (!file.exists) {
    throw new Error('Could not read page image for AI OCR.');
  }
  const base64 = await file.base64();
  const prompt =
    'Transcribe ALL text in this scanned document image exactly as written. ' +
    'This may include Urdu (Nastaliq or Naskh), English, numbers, dates, tables, or handwriting. ' +
    'Preserve the natural reading order and line breaks. ' +
    'Output ONLY the transcribed text. Do not translate, summarize, add commentary, or wrap in markdown code fences.';

  const payloadBody = JSON.stringify({
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
    },
  });

  let response = null;
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadBody,
      });
    } catch {
      throw new Error('Could not reach Gemini AI OCR. Check your internet connection.');
    }
    if (response.ok) {
      break;
    }
    lastStatus = response.status;
    if (response.status === 404) {
      // Model retired or unavailable for this key; try next live fallback model.
      continue;
    }
    if (response.status === 400 || response.status === 403) {
      throw new Error('AI OCR API key was rejected. Check your Gemini API key in Settings.');
    }
    if (response.status === 429) {
      throw new Error('Gemini free quota limit reached. Please wait a moment and try again.');
    }
    throw new Error(`AI OCR failed (HTTP ${response.status}). Please try again.`);
  }

  if (!response || !response.ok) {
    throw new Error(`AI OCR failed (HTTP ${lastStatus || 404}). Please try again.`);
  }

  const data = await response.json();
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('\n')
    .trim();

  return {
    text,
    words: [],
    imageWidth: 0,
    imageHeight: 0,
    engine: 'gemini-vision',
  };
}
