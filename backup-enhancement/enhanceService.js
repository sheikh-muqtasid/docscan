// enhanceService.js - Makes a scanned page clear. Runs on the phone, offline, without AI.
// Used by the preview screen and pdfService.
import {
  Skia, TileMode, FilterMode, MipmapMode, ImageFormat, ColorType, AlphaType,
} from '@shopify/react-native-skia';
import { buildLightMap } from './lightMap';

// Removes shadow and glare, whitens the paper, keeps ink and photo colours
const documentEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform shader light;
uniform shader base;
uniform float2 scale;
uniform float3 tint;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  half3 n = (page.eval(p + float2(1.5, 0)).rgb + page.eval(p - float2(1.5, 0)).rgb
           + page.eval(p + float2(0, 1.5)).rgb + page.eval(p - float2(0, 1.5)).rgb) * 0.25;
  c += (c - n) * 0.5;
  half3 b = max(base.eval(p * scale).rgb, half3(0.12));
  half3 glare = max(light.eval(p * scale).rgb - b, half3(0.0));
  half3 r = max(c - glare, half3(0.0)) / b;
  r = (r - 0.05) / 0.87;
  half g = dot(r, half3(0.299, 0.587, 0.114));
  return half4(clamp(mix(half3(g), r, 1.1) * half3(tint), 0.0, 1.0), 1.0);
}`);

// Gentle: a little brighter and sharper, colours stay close to the original
const gentleEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform float gain;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  half3 n = (page.eval(p + float2(1.5, 0)).rgb + page.eval(p - float2(1.5, 0)).rgb
           + page.eval(p + float2(0, 1.5)).rgb + page.eval(p - float2(0, 1.5)).rgb) * 0.25;
  half3 r = max(c + (c - n) * 0.2, half3(0.0)) * gain;
  half l = max(dot(r, half3(0.299, 0.587, 0.114)), 0.001);
  half t = l < 0.75 ? l : 0.75 + 0.25 * (1.0 - exp(-(l - 0.75) / 0.25));
  r = mix(half3(t), r * (t / l), 1.08);
  return half4(clamp(r, 0.0, 1.0), 1.0);
}`);

const toShader = (image) =>
  image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);

const pixelInfo = (width, height, alphaType) =>
  ({ width, height, colorType: ColorType.RGBA_8888, alphaType });

// Creates a canvas, lets "draw" paint on it, returns the image
function render(w, h, draw) {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('Could not create drawing surface');
  draw(surface.getCanvas());
  surface.flush();
  return surface.makeImageSnapshot();
}

function resize(image, w, h) {
  return render(w, h, (canvas) => canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(0, 0, w, h),
    FilterMode.Linear, MipmapMode.None, Skia.Paint(),
  ));
}

// Shrinks in halves, so noise and small sparkles are averaged out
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
  return image;
}

function enhanceDocument(page, map, w, h, sw, sh) {
  const [r, g, b] = map.paper;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const coloured = r < max * 0.97 && (max - min) / max > 0.06; // green or blue paper
  const tint = coloured ? [r / max, g / max, b / max] : [1, 1, 1];
  return paintShader(w, h, documentEffect.makeShaderWithChildren(
    [sw / w, sh / h, ...tint],
    [toShader(page), toShader(mapToImage(map.light, sw, sh)), toShader(mapToImage(map.base, sw, sh))],
  ));
}

function enhanceGently(page, px, w, h) {
  const light = [];
  for (let i = 0; i < px.length; i += 4) {
    light.push(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
  }
  light.sort((a, b) => a - b);
  const top = Math.max(1, light[Math.floor(light.length * 0.85)]);
  const gain = Math.min(1.25, Math.max(1, 215 / top));
  return paintShader(w, h, gentleEffect.makeShaderWithChildren([gain], [toShader(page)]));
}

/**
 * uri: image file. enhanced: false returns the original. maxSide: longest side in pixels.
 * Returns a base64 JPEG without the "data:" prefix.
 */
export async function enhanceImage(uri, enhanced, maxSide) {
  if (!documentEffect || !gentleEffect) throw new Error('Enhancement shader failed to load');
  const source = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
  if (!source) throw new Error('Could not read image');

  const longest = Math.max(source.width(), source.height());
  const shortest = Math.min(source.width(), source.height());
  const k = Math.min(1, maxSide / longest);
  const w = Math.round(source.width() * k);
  const h = Math.round(source.height() * k);
  const page = resize(source, w, h);
  if (!enhanced) return page.encodeToBase64(ImageFormat.JPEG, 90);

  const s = 200 / longest;
  const sw = Math.max(1, Math.round(source.width() * s));
  const sh = Math.max(1, Math.round(source.height() * s));
  const px = shrink(source, sw, sh).readPixels(0, 0, pixelInfo(sw, sh, AlphaType.Unpremul));
  if (!px) return page.encodeToBase64(ImageFormat.JPEG, 90);

  const ratio = longest / shortest;
  const idCard = ratio >= 1.5 && ratio <= 1.68;
  const map = idCard ? null : buildLightMap(px, sw, sh);
  const mostlyPhoto = map && map.paperShare < 0.4;

  const result = idCard || mostlyPhoto
    ? enhanceGently(page, px, w, h)
    : enhanceDocument(page, map, w, h, sw, sh);
  return result.encodeToBase64(ImageFormat.JPEG, 90);
}
