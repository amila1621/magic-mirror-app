/*
 * Applies BrandConfig.branding as CSS custom properties. Values are set through
 * CSSOM (style.setProperty), which the frame CSP allows, and are re-checked
 * against the same patterns the API enforces before use.
 */
const COLOUR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const FONT_RE = /^[A-Za-z0-9 ,'"-]+$/;

function rgb(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever has the higher WCAG contrast on `hex`. */
export function readableOn(hex) {
  const l = luminance(hex);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#111111' : '#ffffff';
}

export function applyBranding(branding = {}, root = document.documentElement) {
  const set = (name, value) => root.style.setProperty(name, value);
  const colour = (v) => (typeof v === 'string' && COLOUR_RE.test(v) ? v : null);

  const primary = colour(branding.primary);
  if (primary) {
    set('--mm-primary', primary);
    set('--mm-on-primary', readableOn(primary));
  }
  const accent = colour(branding.accent);
  if (accent) set('--mm-accent', accent);
  const background = colour(branding.background);
  if (background) set('--mm-bg', background);
  const text = colour(branding.text);
  if (text) set('--mm-text', text);
  if (Number.isInteger(branding.radius) && branding.radius >= 0 && branding.radius <= 32) {
    set('--mm-radius', `${branding.radius}px`);
  }
  if (typeof branding.font_family === 'string' && FONT_RE.test(branding.font_family)) {
    set('--mm-font', branding.font_family);
  }
}
