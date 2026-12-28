// lightMap.js - Finds the paper, shadow and glare on a page. No AI, only maths.
// Used by enhanceService.js

// px: RGBA bytes of a small copy of the page (longest side 200)
export function buildLightMap(px, w, h) {
  const n = w * h;
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  // 1. Paper colour = middle value of the brightest 30%
  const order = Array.from({ length: n }, (_, i) => i)
    .sort((a, b) => lum(px[b * 4], px[b * 4 + 1], px[b * 4 + 2]) - lum(px[a * 4], px[a * 4 + 1], px[a * 4 + 2]))
    .slice(0, Math.ceil(n * 0.3));
  const paper = [0, 1, 2].map((c) => {
    const v = order.map((i) => px[i * 4 + c]).sort((a, b) => a - b);
    return Math.max(1, v[v.length >> 1]);
  });

  // 2. Find the real paper: plain colour, no sudden edges, connected to the page border
  const clean = [0, 1, 2].map((k) => {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = Math.max(1, px[i * 4 + k]);
    return spread(spread(a, w, h, 5, true), w, h, 5, false); // text removed
  });
  const bright = new Float32Array(n);
  const plain = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = [0, 1, 2].map((k) => clean[k][i] / paper[k]);
    const hi = Math.max(...c);
    const lo = Math.min(...c);
    bright[i] = lum(clean[0][i], clean[1][i], clean[2][i]);
    plain[i] = hi > 0.2 && (hi - lo) / hi < 0.22 ? 1 : 0;
  }
  const mask = connectedPaper(plain, bright, w, h);

  // 3. For each colour: remove text, fill content areas from nearby paper, find glare
  const light = [];
  const base = [];
  for (let k = 0; k < 3; k++) {
    let a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = mask[i] ? clean[k][i] : 0;
    a = spread(a, w, h, 13, true);
    a = spread(a, w, h, 13, false);
    for (let i = 0; i < n; i++) if (!mask[i]) a[i] = 0;
    fillHoles(a, w, h, paper[k]);
    a = blur(a, w, h, 2);
    light.push(a);
    base.push(blur(spread(spread(a, w, h, 21, false), w, h, 21, true), w, h, 3));
  }
  let known = 0;
  for (let i = 0; i < n; i++) known += mask[i];
  return { paper, light, base, paperShare: known / n };
}

// Largest (max) or smallest (min) nearby value. Zero means "unknown" and is skipped
function spread(src, w, h, r, max) {
  const pass = (a, horizontal) => {
    const out = new Float32Array(a.length);
    const len = horizontal ? w : h;
    const step = horizontal ? 1 : w;
    for (let line = 0; line < (horizontal ? h : w); line++) {
      const start = horizontal ? line * w : line;
      for (let i = 0; i < len; i++) {
        let best = 0;
        const to = Math.min(len - 1, i + r);
        for (let j = Math.max(0, i - r); j <= to; j++) {
          const v = a[start + j * step];
          if (v > 0 && (best === 0 || (max ? v > best : v < best))) best = v;
        }
        out[start + i * step] = best;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

// Average of nearby known values
function average(src, w, h, r, known) {
  const pass = (a, horizontal) => {
    const out = new Float32Array(a.length);
    const len = horizontal ? w : h;
    const step = horizontal ? 1 : w;
    for (let line = 0; line < (horizontal ? h : w); line++) {
      const start = horizontal ? line * w : line;
      for (let i = 0; i < len; i++) {
        let sum = 0;
        let cnt = 0;
        for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) {
          const v = a[start + j * step];
          if (!known || v > 0) { sum += v; cnt++; }
        }
        out[start + i * step] = cnt ? sum / cnt : 0;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}
const blur = (a, w, h, r) => average(average(a, w, h, r, false), w, h, r, false);

// Keeps the largest plain area, and other plain areas that touch the page border
function connectedPaper(plain, bright, w, h) {
  const n = w * h;
  const group = new Int32Array(n);
  const groups = [];
  const stack = [];
  for (let s = 0; s < n; s++) {
    if (!plain[s] || group[s]) continue;
    const id = groups.length + 1;
    const g = { size: 0, border: 0 };
    group[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      g.size++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) g.border++;
      const visit = (j) => {
        if (!plain[j] || group[j]) return;
        if (Math.abs(bright[i] - bright[j]) > 0.1 * Math.max(bright[i], bright[j])) return;
        group[j] = id;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    groups.push(g);
  }
  const largest = Math.max(0, ...groups.map((g) => g.size));
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const g = group[i] && groups[group[i] - 1];
    if (g && (g.size === largest || (g.border > 5 && g.size > n * 0.01))) mask[i] = 1;
  }
  return mask;
}

// Fills unknown areas from the paper around them
function fillHoles(a, w, h, fallback) {
  for (let round = 0; round < 60; round++) {
    let missing = false;
    const near = average(a, w, h, 3, true);
    for (let i = 0; i < a.length; i++) {
      if (a[i] === 0) { a[i] = near[i]; if (a[i] === 0) missing = true; }
    }
    if (!missing) return;
  }
  for (let i = 0; i < a.length; i++) if (a[i] === 0) a[i] = fallback;
}
