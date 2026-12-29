// One primary color drives the app. Everything else is worked out from it: the text on buttons,
// a lighter (dark mode) or darker (light mode) version for icons and text, and the almost black background.
export const COLORS = [['#B03D00', 'rust'], ['#007886', 'teal'], ['#B4D92E', 'lime'], ['#7C8CF8', 'indigo'], ['#3FBF8F', 'green']];
export const DEFAULT_COLOR = COLORS[0][0];

// OKLCH keeps the hue steady while lightness changes, so a lighter rust still looks like rust.
const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const linear = hex => hex.slice(1).match(/../g).map(x => toLinear(parseInt(x, 16) / 255));
function toLch(hex) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}
function toHex(L, c, h) {
  const A = c * Math.cos(h), B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  // Too vivid for the screen at this lightness: take some color out instead of shifting the hue.
  if (c > 0.002 && rgb.some(v => v < -0.0005 || v > 1.0005)) return toHex(L, c * 0.96, h);
  return '#' + rgb.map(v => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('');
}
const lum = hex => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

export function palette(primary) {
  const { c, h } = toLch(primary);
  // Move the lightness until it reads well on that background. Colors that already do stay as they are.
  // The extra 15% of color keeps a lightened one from looking washed out.
  const readable = (on, min, step) => { let { l } = toLch(primary), hex = primary; while (contrast(hex, on) < min && l > 0.05 && l < 0.97) hex = toHex(l += step, c * 1.15, h); return hex; };
  const tint = (l, k) => toHex(l, Math.min(c, k), h);
  const card = tint(0.195, 0.022);
  return {
    base: { accent: primary, 'accent-ink': contrast(primary, '#ffffff') >= 4.5 ? '#ffffff' : tint(0.2, 0.04) },
    light: { 'accent-text': readable('#fafaf7', 4.5, -0.01), 'accent-soft': tint(0.95, 0.03) },
    dark: {
      bg: tint(0.15, 0.022), card, soft: tint(0.25, 0.022), line: tint(0.29, 0.02), empty: tint(0.36, 0.018), picked: tint(0.41, 0.02),
      'accent-text': readable(card, 5.3, 0.01), 'accent-soft': tint(0.29, 0.05),
    },
    tv: { 'accent-text': readable('#000000', 9, 0.01), 'accent-soft': tint(0.29, 0.06) }, // stays on pure black
  };
}

export function applyColor(color) {
  const p = palette(COLORS.some(([hex]) => hex === color) ? color : DEFAULT_COLOR);
  const vars = o => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
  let el = document.getElementById('theme');
  if (!el) { el = document.createElement('style'); el.id = 'theme'; document.head.append(el); }
  el.textContent = `:root{${vars({ ...p.base, ...p.light })}}@media (prefers-color-scheme: dark){:root{${vars(p.dark)}}}:root[data-tv]{${vars(p.tv)}}`;
  document.querySelector('meta[name=theme-color][media*=dark]')?.setAttribute('content', p.dark.bg);
}
