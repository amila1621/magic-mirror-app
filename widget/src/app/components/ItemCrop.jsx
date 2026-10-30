/*
 * The scanned item cut out of the shopper's own photo, which stays in browser
 * memory (blob: URL). Done with CSS background sizing, not canvas, so nothing
 * is re-encoded and there is no CORS taint. Without a bbox the whole photo shows.
 */
const MIN_RATIO = 0.6;
const MAX_RATIO = 1.6;

/** Grows the box (never distorts) until its aspect ratio is within limits. */
function fitBox(bbox, width, height) {
  let { x, y, w, h } = bbox && bbox.w > 0.02 && bbox.h > 0.02 ? bbox : { x: 0, y: 0, w: 1, h: 1 };
  const ratio = (w * width) / (h * height);
  if (ratio > MAX_RATIO) {
    const nh = Math.min(1, (w * width) / MAX_RATIO / height);
    y = Math.min(Math.max(0, y - (nh - h) / 2), 1 - nh);
    h = nh;
  } else if (ratio < MIN_RATIO) {
    const nw = Math.min(1, (h * height * MIN_RATIO) / width);
    x = Math.min(Math.max(0, x - (nw - w) / 2), 1 - nw);
    w = nw;
  }
  return { x, y, w, h };
}

export default function ItemCrop({ photo, bbox, label, className = '' }) {
  if (!photo) return null;
  const box = fitBox(bbox, photo.width, photo.height);
  const pos = (start, size) => (size >= 1 ? 0 : (start / (1 - size)) * 100);
  const style = {
    backgroundImage: `url("${photo.url}")`,
    backgroundSize: `${100 / box.w}% ${100 / box.h}%`,
    backgroundPosition: `${pos(box.x, box.w)}% ${pos(box.y, box.h)}%`,
    aspectRatio: `${box.w * photo.width} / ${box.h * photo.height}`,
  };
  return <div className={`mm-crop ${className}`} style={style} role="img" aria-label={label} />;
}
