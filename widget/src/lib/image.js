/*
 * Photo preparation (plan 6.2). The photo is redrawn on a canvas, longest side
 * at most 1200 px, and encoded as JPEG q0.85. Re-encoding through a canvas
 * drops all EXIF metadata (GPS, device) before anything leaves the browser.
 */

export const MAX_SIDE = 1200;
export const JPEG_QUALITY = 0.85;

export class ImageError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function decode(source) {
  // createImageBitmap applies the EXIF orientation so the pixels are upright.
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(source, { imageOrientation: 'from-image' });
    } catch {
      /* fall through to <img>, e.g. Safari with options */
    }
  }
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sizeOf(bitmap) {
  return {
    width: bitmap.naturalWidth || bitmap.videoWidth || bitmap.width,
    height: bitmap.naturalHeight || bitmap.videoHeight || bitmap.height,
  };
}

function toBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new ImageError('invalid_image'))),
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}

/** Draws a decoded image, bitmap or <video> frame into a downscaled JPEG. */
export async function drawToJpeg(drawable) {
  const { width, height } = sizeOf(drawable);
  if (!width || !height) throw new ImageError('invalid_image');
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(drawable, 0, 0, w, h);
  const blob = await toBlob(canvas);
  return { blob, width: w, height: h };
}

/** File from <input type=file> -> {blob, width, height, url}. */
export async function prepareImage(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new ImageError('invalid_image');
  let bitmap;
  try {
    bitmap = await decode(file);
  } catch {
    throw new ImageError('invalid_image');
  }
  try {
    const out = await drawToJpeg(bitmap);
    return { ...out, url: URL.createObjectURL(out.blob) };
  } finally {
    if (bitmap.close) bitmap.close();
  }
}

/** Live camera frame -> {blob, width, height, url}. */
export async function captureVideoFrame(video) {
  const out = await drawToJpeg(video);
  return { ...out, url: URL.createObjectURL(out.blob) };
}
