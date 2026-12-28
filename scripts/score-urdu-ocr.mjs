// score-urdu-ocr.mjs - Runs offline CER/WER benchmark over urdu-samples/ using urduOcrMetrics.js
// Usage: node scripts/score-urdu-ocr.mjs

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  computeCerPercent,
  computeWerPercent,
  summarizeBenchmarkRuns,
} from '../src/services/urduOcrMetrics.js';

const TESSERACT = 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
const TESSDATA = path.resolve(process.argv[2] || 'urdu-samples/tessdata');
const OUT_DIR = path.resolve('urdu-samples/results');

fs.mkdirSync(OUT_DIR, { recursive: true });

function runTesseract(imagePath, lang = 'urd', psm = '6') {
  const start = Date.now();
  const stdout = execFileSync(
    TESSERACT,
    [imagePath, 'stdout', '--tessdata-dir', TESSDATA, '-l', lang, '--psm', psm],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  );
  return { text: stdout.trim(), elapsedMs: Date.now() - start };
}

function collectSamples(rootDir) {
  const items = [];
  if (!fs.existsSync(rootDir)) return items;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!/\.(jpe?g|png)$/i.test(entry.name)) continue;
    const base = entry.name.replace(/\.(jpe?g|png)$/i, '');
    const imgPath = path.join(rootDir, entry.name);
    const gtPath = path.join(rootDir, `${base}.txt`);
    items.push({ name: base, imgPath, gtPath: fs.existsSync(gtPath) ? gtPath : null });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

const modernDir = path.resolve('urdu-samples/modern');
const extractedDir = path.resolve('urdu-samples/extracted');

const groups = [
  { label: 'Modern Printed (Synthetic)', dir: modernDir },
  { label: 'Real 1907 Scanned PDF (Ab-e-Hayat)', dir: extractedDir },
];

for (const g of groups) {
  const samples = collectSamples(g.dir);
  if (samples.length === 0) continue;
  console.log(`\n=== ${g.label} (${samples.length} pages) ===`);
  const scoredRuns = [];
  for (const s of samples) {
    if (s.name === 'page-04') continue; // use page-04-upright
    const { text, elapsedMs } = runTesseract(s.imgPath, 'urd', '6');
    fs.writeFileSync(path.join(OUT_DIR, `${s.name}.ocr.txt`), text, 'utf8');
    if (s.gtPath) {
      const ref = fs.readFileSync(s.gtPath, 'utf8').trim();
      const cer = computeCerPercent(ref, text);
      const wer = computeWerPercent(ref, text);
      scoredRuns.push({ name: s.name, cer, wer, elapsedMs });
      console.log(`  ${s.name}: CER=${cer}% | WER=${wer}% | ${elapsedMs} ms`);
    } else {
      const preview = text.replace(/\s+/g, ' ').slice(0, 80);
      console.log(`  ${s.name}: [no ground truth] ${elapsedMs} ms | chars=${text.length} | "${preview}"`);
    }
  }
  if (scoredRuns.length > 0) {
    const summary = summarizeBenchmarkRuns(scoredRuns);
    console.log(
      `  --> Summary: ${summary.count} scored | Avg CER=${summary.avgCer}% | Avg WER=${summary.avgWer}% | Avg Time=${summary.avgMs} ms | Target (<=10% CER & >=30 pages): ${summary.passesTarget ? 'PASS' : 'NOT YET'}`
    );
  }
}
