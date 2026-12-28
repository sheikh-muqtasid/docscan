// lightMap.js - Estimates how much light falls on each part of the page. No AI, only maths.
// Used by enhanceService.js

// px: RGBA bytes of a small copy of the page (longest side 200)
export function buildLightMap(px, w, h) {
  const n = w * h;
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  // Paper colour under the best light = middle value of the brightest 30%
  const level = new Float32Array(n);
  for (let i = 0; i < n; i++) level[i] = lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  const limit = Float32Array.from(level).sort()[Math.floor(n * 0.7)];
  const paper = [0, 1, 2].map((c) => {
    const v = [];
    for (let i = 0; i < n; i++) if (level[i] >= limit) v.push(px[i * 4 + c]);
    return Math.max(1, Uint8Array.from(v).sort()[v.length >> 1]);
  });

  // Real paper: plain colour (or plain grey in shade), no sudden edges, joined to the page
  const clean = [0, 1, 2].map((c) => {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = Math.max(1, px[i * 4 + c]);
    const calm = soften(a, w, h, 1); // grain must not count as brighter paper
    return spread(spread(calm, w, h, 5, true), w, h, 5, false); // text removed
  });
  const bright = new Float32Array(n);
  const plain = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = [0, 1, 2].map((k) => clean[k][i] / paper[k]);
    const hi = Math.max(...c);
    const raw = [clean[0][i], clean[1][i], clean[2][i]];
    const rawHi = Math.max(...raw);
    const grey = (rawHi - Math.min(...raw)) / rawHi < 0.12;
    bright[i] = lum(raw[0], raw[1], raw[2]);
    plain[i] = hi > 0.2 && ((hi - Math.min(...c)) / hi < 0.22 || grey) ? 1 : 0;
  }
  const mask = connectedPaper(plain, bright, w, h);

  // Light on each spot, taken only from paper. Photos, boxes and QR codes are
  // filled in from the paper around them, so they get the same light
  let known = 0;
  for (let i = 0; i < n; i++) known += mask[i];
  const light = [0, 1, 2].map((c) => {
    let a = new Float32Array(n);
    // mostly a picture: the same light everywhere, so the picture stays even
    if (known < n * 0.5) return a.fill(paper[c]);
    for (let i = 0; i < n; i++) a[i] = mask[i] ? clean[c][i] : 0;
    a = spread(spread(a, w, h, 12, true), w, h, 12, false);
    for (let i = 0; i < n; i++) if (!mask[i]) a[i] = 0;
    fillHoles(a, w, h, paper[c]);
    a = soften(a, w, h, 3);
    // smooth only the filled-in areas, so photos and boxes show no seams
    for (let round = 0; round < 8; round++) {
      const next = average(a, w, h, 6);
      for (let i = 0; i < n; i++) if (!mask[i]) a[i] = next[i];
    }
    return a;
  });

  // Dark page: mostly dark, with thin LIGHTER writing. A white page in shade has no such
  // writing, and a lit part of a white page is wide, so it survives the thinning below
  const all = new Float32Array(n);
  for (let i = 0; i < n; i++) all[i] = Math.max(1, lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]));
  const at = (list, part) => Float32Array.from(list).sort()[Math.floor((n - 1) * part)];
  const middle = at(all, 0.5);
  const brightest = at(all, 0.99);
  const wide = at(spread(spread(all, w, h, 4, false), w, h, 4, true), 0.95);
  const dark = middle < 110 && brightest > middle * 1.5 && wide < middle * 1.4;

  // Photos: areas where almost every point is darker than the paper around it
  const dense = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const here = lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    dense[i] = here < lum(light[0][i], light[1][i], light[2][i]) * 0.82 ? 1 : 0;
  }
  const share = average(dense, w, h, 4);
  const found = new Float32Array(n);
  for (let i = 0; i < n; i++) found[i] = share[i] > 0.62 ? 1 : 0;
  const photo = average(spread(found, w, h, 3, true), w, h, 1);
  // Card shape, or enough printed colour. A wide page may be a single passport page,
  // so less colour is needed there
  const ratio = Math.max(w, h) / Math.min(w, h);
  const colourful = (ratio > 1.5 && ratio < 1.68)
    || colourShare(px, w, h) > (w > h ? 0.04 : 0.09) || known < n * 0.5;
  return { paper, light, photo, dark, middle, brightest, colourful };
}

// How much of the page has pale printed colour, like the pattern on a passport or ID card.
// Each spot is compared with the colour around it, so lamp light and shadow do not count
function colourShare(px, w, h) {
  const n = w * h;
  const bright = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    bright[i] = Math.max(1, 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  }
  const around = spread(spread(bright, w, h, 30, true), w, h, 30, false);
  const best = Float32Array.from(around).sort()[Math.floor(n * 0.9)];
  const difference = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    const part = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      part[i] = px[i * 4 + c] / Math.max(1, px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]);
    }
    const calm = average(part, w, h, 1);
    const usual = middleNearby(calm, w, h, 20);
    for (let i = 0; i < n; i++) difference[i] += Math.abs(calm[i] - usual[i]);
  }
  let paper = 0;
  let coloured = 0;
  for (let i = 0; i < n; i++) {
    if (around[i] < best * 0.3) continue; // dark table behind the page
    paper++;
    if (bright[i] > around[i] * 0.62 && difference[i] > 0.018 && difference[i] < 0.2) coloured++;
  }
  return coloured / Math.max(1, paper);
}

// Middle value of the points around each spot (some of the points are enough)
function middleNearby(src, w, h, r) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const list = new Float32Array(121);
      let count = 0;
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j += 4) {
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i += 4) list[count++] = src[j * w + i];
      }
      const v = list.subarray(0, count).sort()[count >> 1];
      for (let j = y; j < Math.min(h, y + 4); j++) {
        for (let i = x; i < Math.min(w, x + 4); i++) out[j * w + i] = v;
      }
    }
  }
  return out;
}

// Light for passports, cards and photos: brightness only, never colour,
// so evening out a shadow cannot remove the printed colours
export function buildSoftLight(px, w, h, paper) {
  const n = w * h;
  const bright = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    bright[i] = Math.max(1, 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  }
  let light = spread(spread(soften(bright, w, h, 1), w, h, 8, true), w, h, 8, false);
  const best = Float32Array.from(light).sort()[Math.floor(n * 0.9)];

  // Photos, dark table and strong colours are not shadow: use the light around them
  const picture = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = [0, 1, 2].map((k) => px[i * 4 + k] / paper[k]);
    const hi = Math.max(...c);
    const colour = (hi - Math.min(...c)) / Math.max(hi, 0.01);
    picture[i] = light[i] < best * 0.33 || colour > 0.3 ? 2 : 1;
  }
  // thin coloured lines and letters do not count, whole areas do; then widen them a little
  const areas = spread(spread(picture, w, h, 2, false), w, h, 5, true);
  let missing = 0;
  for (let i = 0; i < n; i++) if (areas[i] === 2) { light[i] = 0; missing++; }

  // mostly a picture: the same light everywhere, so the picture stays even
  if (missing > n * 0.55) return { light: light.fill(best), best };
  fillHoles(light, w, h, best);
  light = soften(soften(light, w, h, 4), w, h, 4);
  for (let round = 0; round < 6; round++) {
    const next = average(light, w, h, 6);
    for (let i = 0; i < n; i++) if (areas[i] === 2) light[i] = next[i];
  }
  return { light: average(light, w, h, 2), best };
}

// Average of nearby values, using running totals so it is fast on a phone.
// skipEmpty leaves out zeros (spots that are not paper)
function average(src, w, h, r, skipEmpty) {
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  const used = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let lineSum = 0;
    let lineUsed = 0;
    for (let x = 0; x < w; x++) {
      const v = src[y * w + x];
      lineSum += v;
      if (!skipEmpty || v !== 0) lineUsed++;
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + lineSum;
      used[(y + 1) * W + x + 1] = used[y * W + x + 1] + lineUsed;
    }
  }
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const top = Math.max(0, y - r) * W;
    const bottom = Math.min(h, y + r + 1) * W;
    for (let x = 0; x < w; x++) {
      const left = Math.max(0, x - r);
      const right = Math.min(w, x + r + 1);
      const count = used[bottom + right] - used[top + right] - used[bottom + left] + used[top + left];
      out[y * w + x] = count
        ? (sum[bottom + right] - sum[top + right] - sum[bottom + left] + sum[top + left]) / count : 0;
    }
  }
  return out;
}

// Largest (max) or smallest (min) nearby value. Zero means "not paper" and is skipped
function spread(src, w, h, r, max) {
  const queue = new Int32Array(Math.max(w, h));
  const pass = (a, horizontal) => {
    const out = new Float32Array(a.length);
    const len = horizontal ? w : h;
    const step = horizontal ? 1 : w;
    for (let line = 0; line < (horizontal ? h : w); line++) {
      const start = horizontal ? line * w : line;
      let first = 0; // the queue holds only points that can still win
      let last = 0;
      let next = 0;
      for (let i = 0; i < len; i++) {
        for (const to = Math.min(len - 1, i + r); next <= to; next++) {
          const v = a[start + next * step];
          if (v === 0) continue;
          while (last > first) {
            const q = a[start + queue[last - 1] * step];
            if (max ? q > v : q < v) break;
            last--;
          }
          queue[last++] = next;
        }
        while (first < last && queue[first] < i - r) first++;
        out[start + i * step] = first < last ? a[start + queue[first] * step] : 0;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

// Averages only values that are alike, so the edge of a hard shadow stays sharp
function soften(src, w, h, r) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const here = src[y * w + x];
      const limit = here * 0.07;
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) {
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
          const v = src[j * w + i];
          if (Math.abs(v - here) <= limit) { sum += v; count++; }
        }
      }
      out[y * w + x] = count ? sum / count : here;
    }
  }
  return out;
}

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
