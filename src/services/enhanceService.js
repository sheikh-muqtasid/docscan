// enhanceService.js - Makes a scanned page clear and keeps its real colours. Runs on the phone, offline, without AI.
// Used by the preview screen and pdfService.
import {
  Skia, TileMode, FilterMode, MipmapMode, ImageFormat, ColorType, AlphaType,
} from '@shopify/react-native-skia';
import { buildLightMap, buildSoftLight } from './lightMap';

const MIN_SIDE = 1600; // smaller pictures look soft on a phone screen

// Step 1: removes camera grain but keeps the edges of letters sharp
const denoiseEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform float unit;
uniform float power;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  half3 near = (page.eval(p + float2(unit, 0)).rgb + page.eval(p - float2(unit, 0)).rgb
              + page.eval(p + float2(0, unit)).rgb + page.eval(p - float2(0, unit)).rgb) * 0.25;
  half3 ref = mix(c, near, 0.4);
  half limit = (0.04 + 0.05 * dot(ref, half3(0.299, 0.587, 0.114))) * power;
  half3 sum = half3(0.0);
  half total = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      half3 s = page.eval(p + float2(float(x), float(y)) * unit).rgb;
      half3 d = (s - ref) / limit;
      half w = exp(-dot(d, d) * 0.5 - float(x * x + y * y) * 0.12);
      sum += s * w;
      total += w;
    }
  }
  return half4(sum / max(total, 0.0001), 1.0);
}`);

// Step 2 for plain paper with text: white paper, dark text, coloured ink kept
const pageEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform shader light;
uniform shader photoMap; // bright inside photos
uniform float2 scale;
uniform float3 tint;
uniform float top;      // brightness of the best lit paper
uniform float unit;

half lum(half3 c) { return dot(c, half3(0.299, 0.587, 0.114)); }

half4 main(float2 p) {
  half3 c = page.eval(p).rgb;

  // sharpen real edges only
  float s = 1.2 * unit;
  half3 soft = (page.eval(p + float2(s, 0)).rgb + page.eval(p - float2(s, 0)).rgb
              + page.eval(p + float2(0, s)).rgb + page.eval(p - float2(0, s)).rgb) * 0.25;
  half3 diff = c - soft;
  c = max(c + diff * 0.8 * smoothstep(0.02, 0.08, abs(lum(diff))), half3(0.0));

  // brighten paper that is in shade, but not dark or strongly coloured areas
  half3 l = max(light.eval(p * scale).rgb, half3(0.05));
  half hi = max(l.r, max(l.g, l.b));
  half lo = min(l.r, min(l.g, l.b));
  half paper = smoothstep(0.18, 0.30, lum(l) / top)
             * (1.0 - smoothstep(0.30, 0.42, (hi - lo) / hi));
  half3 gain = mix(half3(1.0), clamp(half3(tint) / l, 1.0, 3.2), paper);
  half3 r = c * gain;

  // darker text and white paper, using one smooth curve. Grain on bright paper
  // ends up above the white point, so it disappears
  half v = max(lum(r), 0.001);
  half top2 = max(r.r, max(r.g, r.b));
  half plain = 1.0 - smoothstep(0.14, 0.30, (top2 - min(r.r, min(r.g, r.b))) / max(top2, 0.05));
  // letters and lines are darker than the paper on BOTH sides of them
  half beside = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 0.7854;
    float2 dir = float2(cos(a), sin(a)) * unit;
    half near = min(lum(page.eval(p + dir * 4.0).rgb * gain), lum(page.eval(p - dir * 4.0).rgb * gain));
    half far = min(lum(page.eval(p + dir * 9.0).rgb * gain), lum(page.eval(p - dir * 9.0).rgb * gain));
    beside = max(beside, max(near, far));
  }
  beside = max(beside, 0.05);
  // the second test skips single grain dots, which have bright surroundings
  half ink = smoothstep(0.08, 0.20, 1.0 - v / beside)
           * smoothstep(0.02, 0.07, 1.0 - mix(lum(soft * gain), v, 0.35) / beside)
           * smoothstep(0.62, 0.78, beside);
  half photo = smoothstep(0.15, 0.7, photoMap.eval(p * scale).r);
  ink *= 1.0 - photo; // faces stay natural

  half x = clamp((v - 0.10) / 0.78, 0.0, 1.0);
  half t = pow(x, mix(1.1, 1.45, plain * (1.0 - photo)));
  t = mix(t, 1.0, smoothstep(0.74, 0.95, x) * plain * (1.0 - ink) * (1.0 - photo));
  t *= 1.0 - ink * mix(0.2, 0.5, plain); // coloured ink keeps its colour
  r *= t / v;
  r = mix(half3(t), r, 1.1);
  return half4(clamp(r, 0.0, 1.0), 1.0);
}`);

// Step 2 for passports, ID cards, certificates and photos: real colours. Shadow is evened
// out by brightness only. Nothing is turned white and patterns are not made darker
const colourEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform shader light;
uniform float2 scale;
uniform float3 balance; // removes part of a yellow lamp colour
uniform float best;     // brightness of the best lit part
uniform float unit;

half lum(half3 c) { return dot(c, half3(0.299, 0.587, 0.114)); }

half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  float s = 1.2 * unit;
  half3 soft = (page.eval(p + float2(s, 0)).rgb + page.eval(p - float2(s, 0)).rgb
              + page.eval(p + float2(0, s)).rgb + page.eval(p - float2(0, s)).rgb) * 0.25;
  half3 diff = c - soft;
  c = max(c + diff * 0.9 * smoothstep(0.02, 0.07, abs(lum(diff))), half3(0.0));

  half l = max(light.eval(p * scale).r, 0.05);
  half even = clamp(pow(best / l, 0.92), 0.85, 2.4);
  half3 r = c * even * clamp(0.90 / best, 0.9, 1.7) * half3(balance);

  half v = max(lum(r), 0.001);
  half t = v * mix(0.72, 1.0, smoothstep(0.08, 0.72, v)); // darker text only
  if (t > 0.88) { t = 0.88 + 0.12 * (1.0 - exp(-(t - 0.88) / 0.12)); }
  r *= t / v;
  r = mix(half3(t), r, 1.18);
  return half4(clamp(r, 0.0, 1.0), 1.0);
}`);

// Step 2 for black or dark paper: the paper stays dark, the writing gets brighter
const darkEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform float gain;
uniform float base; // brightness of the dark paper
uniform float unit;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  float s = 1.2 * unit;
  half3 soft = (page.eval(p + float2(s, 0)).rgb + page.eval(p - float2(s, 0)).rgb
              + page.eval(p + float2(0, s)).rgb + page.eval(p - float2(0, s)).rgb) * 0.25;
  half3 diff = c - soft;
  c = max(c + diff * 0.8 * smoothstep(0.02, 0.08, abs(dot(diff, half3(0.299, 0.587, 0.114)))), half3(0.0));
  half v = dot(c, half3(0.299, 0.587, 0.114));
  half writing = smoothstep(base * 1.25, base * 2.0, v);
  half3 r = c * mix(0.7, gain, writing);
  r /= max(1.0, max(r.r, max(r.g, r.b))); // keeps the colour when very bright
  return half4(clamp(r, 0.0, 1.0), 1.0);
}`);

const toShader = (image) =>
  image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);

const pixelInfo = (width, height, alphaType) =>
  ({ width, height, colorType: ColorType.RGBA_8888, alphaType });

// Images made while enhancing one page. Freed afterwards to save memory
let temporary = [];
const keep = (image) => { temporary.push(image); return image; };

// Creates a canvas, lets "draw" paint on it, returns the image
function render(w, h, draw) {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('Could not create drawing surface');
  draw(surface.getCanvas());
  surface.flush();
  return keep(surface.makeImageSnapshot());
}

function resize(image, w, h) {
  return render(w, h, (canvas) => canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(0, 0, w, h),
    FilterMode.Linear, MipmapMode.None, Skia.Paint(),
  ));
}

// Shrinks in halves. One big step would break thin letters and keep noise
function shrink(image, w, h) {
  let current = image;
  while (current.width() > w * 2) {
    current = resize(current, Math.round(current.width() / 2), Math.round(current.height() / 2));
  }
  return resize(current, w, h);
}

function paintShader(w, h, shader) {
  return render(w, h, (canvas) => {
    const paint = Skia.Paint();
    paint.setShader(shader);
    canvas.drawPaint(paint);
  });
}

// Turns three colour maps into a small image
function mapToImage(map, w, h) {
  const bytes = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) bytes[i * 4 + c] = Math.round(map[c][i]);
    bytes[i * 4 + 3] = 255;
  }
  const image = Skia.Image.MakeImage(
    pixelInfo(w, h, AlphaType.Opaque), Skia.Data.fromBytes(bytes), w * 4,
  );
  if (!image) throw new Error('Could not create light map');
  return keep(image);
}

function enhanceColour(smooth, px, paper, w, h, sw, sh, unit) {
  const { light, best } = buildSoftLight(px, sw, sh, paper);
  const [r, g, b] = paper;
  const grey = 0.299 * r + 0.587 * g + 0.114 * b;
  // only yellow or orange light is corrected, green and blue print is left alone
  const lamp = r >= g && g > b ? 0.6 : 0;
  const balance = [r, g, b].map((v) => (grey / v) ** lamp);
  return paintShader(w, h, colourEffect.makeShaderWithChildren(
    [sw / w, sh / h, ...balance, best / 255, unit],
    [toShader(smooth), toShader(mapToImage([light, light, light], sw, sh))],
  ));
}

function enhancePage(smooth, map, w, h, sw, sh, unit) {
  if (map.dark) {
    const gain = Math.min(1.8, Math.max(1.15, 235 / map.brightest));
    return paintShader(w, h, darkEffect.makeShaderWithChildren(
      [gain, map.middle / 255, unit], [toShader(smooth)],
    ));
  }
  const [r, g, b] = map.paper;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // green or blue paper keeps its colour; yellow or orange is treated as lamp light
  const coloured = r < max * 0.97 && (max - min) / max > 0.06;
  const tint = coloured ? [r / max, g / max, b / max] : [1, 1, 1];
  const top = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const photo = map.photo.map((v) => v * 255);
  return paintShader(w, h, pageEffect.makeShaderWithChildren(
    [sw / w, sh / h, ...tint, top, unit],
    [
      toShader(smooth),
      toShader(mapToImage(map.light, sw, sh)),
      toShader(mapToImage([photo, photo, photo], sw, sh)),
    ],
  ));
}

/**
 * uri: image file. enhanced: false returns the original. maxSide: longest side in pixels.
 * mode: 'auto' decides by itself, 'colour' = passport or ID card, 'paper' = white page with text.
 * Returns a base64 JPEG without the "data:" prefix.
 */
export async function enhanceImage(uri, enhanced, maxSide, mode = 'auto') {
  if (!denoiseEffect || !pageEffect || !colourEffect || !darkEffect) {
    throw new Error('Enhancement shader failed to load');
  }
  const data = await Skia.Data.fromURI(uri);
  // No "await" below this line, so two pages can never mix their temporary images
  try {
    const source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) throw new Error('Could not read image');
    keep(source);

    const longest = Math.max(source.width(), source.height());
    const k = Math.min(1, Math.max(maxSide, MIN_SIDE) / longest);
    const w = Math.round(source.width() * k);
    const h = Math.round(source.height() * k);
    const page = shrink(source, w, h);
    const original = () => page.encodeToBase64(ImageFormat.JPEG, 92);
    if (!enhanced) return original();

    const s = 200 / longest;
    const sw = Math.max(1, Math.round(source.width() * s));
    const sh = Math.max(1, Math.round(source.height() * s));
    const px = shrink(source, sw, sh).readPixels(0, 0, pixelInfo(sw, sh, AlphaType.Unpremul));
    if (!px) return original();

    const unit = Math.max(1, Math.max(w, h) / 1600);
    const map = buildLightMap(px, sw, sh);
    const colour = mode === 'colour' || (mode !== 'paper' && map.colourful && !map.dark);
    const smooth = paintShader(w, h, denoiseEffect.makeShaderWithChildren(
      [unit, colour ? 1.7 : 1], [toShader(page)],
    ));
    const result = colour
      ? enhanceColour(smooth, px, map.paper, w, h, sw, sh, unit)
      : enhancePage(smooth, map, w, h, sw, sh, unit);
    return result.encodeToBase64(ImageFormat.JPEG, 92);
  } finally {
    temporary.forEach((image) => image.dispose?.());
    temporary = [];
  }
}
