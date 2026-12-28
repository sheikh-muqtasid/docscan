// urduOcrMetrics.js - Pure JS Levenshtein Character Error Rate (CER) & Word Error Rate (WER)
// calculator for the Phase 3.2 debug-only Urdu OCR accuracy test (target <= 10% CER).

export function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function normalizeForScoring(text) {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function computeCerPercent(reference, hypothesis) {
  const ref = normalizeForScoring(reference);
  const hyp = normalizeForScoring(hypothesis);
  if (ref.length === 0) {
    return hyp.length === 0 ? 0 : 100;
  }
  const dist = levenshteinDistance(Array.from(ref), Array.from(hyp));
  return Number(((dist / Array.from(ref).length) * 100).toFixed(2));
}

export function computeWerPercent(reference, hypothesis) {
  const refWords = normalizeForScoring(reference).split(' ').filter(Boolean);
  const hypWords = normalizeForScoring(hypothesis).split(' ').filter(Boolean);
  if (refWords.length === 0) {
    return hypWords.length === 0 ? 0 : 100;
  }
  const dist = levenshteinDistance(refWords, hypWords);
  return Number(((dist / refWords.length) * 100).toFixed(2));
}

export function summarizeBenchmarkRuns(runs = []) {
  if (!Array.isArray(runs) || runs.length === 0) {
    return { count: 0, avgCer: 0, avgWer: 0, avgMs: 0, passesTarget: false };
  }
  const avgCer = Number((runs.reduce((s, r) => s + r.cer, 0) / runs.length).toFixed(2));
  const avgWer = Number((runs.reduce((s, r) => s + r.wer, 0) / runs.length).toFixed(2));
  const avgMs = Math.round(runs.reduce((s, r) => s + (r.elapsedMs || 0), 0) / runs.length);
  return {
    count: runs.length,
    avgCer,
    avgWer,
    avgMs,
    passesTarget: runs.length >= 30 && avgCer <= 10,
  };
}
