// Generates src/styles/dark.generated.css
//
// The app was written with light-only Tailwind classes (bg-white, text-slate-500, bg-emerald-50 ...).
// Instead of hand-editing ~1,400 usages, this script scans src/ for every colour utility actually used and
// emits a matching `.dark ...` override for each one. Re-run it whenever you add new colour classes:
//
//     npm run gen:dark
//
// Rules (one table per kind, so the dark theme stays consistent):
//   neutrals (slate)   -> warm dark surfaces / readable light text / subtle borders
//   white              -> the dark card surface
//   hue tints 50-300   -> translucent tint of the hue (so a "bg-emerald-50" badge becomes a soft green glow)
//   hue text 500-900   -> lighter step of the same hue (readable on dark)
//   solid 400-600 fills, gradients from/to-500/600, text-white -> unchanged (brand buttons stay vivid)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import resolveConfig from 'tailwindcss/resolveConfig.js';
import cfg from '../tailwind.config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '../src');
const OUT = path.join(SRC, 'styles/dark.generated.css');
const colors = resolveConfig(cfg).theme.colors;

const NEUTRALS = new Set(['slate', 'gray', 'zinc', 'neutral', 'stone']);
const SURFACE = '#1a1a19';
const TEXT_DARK = { 50: '#2a2a28', 100: '#383836', 200: '#4f4f4b', 300: '#6e6d67', 400: '#9b9a93', 500: '#aaa9a1', 600: '#c3c2b7', 700: '#d7d6ce', 800: '#e9e8e3', 900: '#f2f1ee', 950: '#fafaf8' };
const BG_DARK = { 50: '#1f1f1e', 100: '#272726', 200: '#33332f', 300: '#464642', 400: '#63625d', 500: '#7f7e77', 600: '#9a9993', 700: '#2f2f2d', 800: '#232322', 900: '#101010', 950: '#080808' };
const LINE_DARK = { 50: '#242423', 100: '#2c2c2a', 200: '#383836', 300: '#4a4a46', 400: '#5f5e59', 500: '#7b7a73', 600: '#96958e', 700: '#3a3a37', 800: '#2e2e2c', 900: '#1a1a19', 950: '#101010' };
const TINT_BG = { 50: 0.1, 100: 0.16, 200: 0.24, 300: 0.34 };
const TINT_LINE = { 50: 0.18, 100: 0.22, 200: 0.3, 300: 0.4 };
const TEXT_STEP = { 500: 400, 600: 400, 700: 300, 800: 200, 900: 200 };

const kindOf = (u) => (['bg', 'from', 'via', 'to'].includes(u) ? 'bg'
  : ['border', 'ring', 'divide', 'outline'].includes(u) ? 'line'
  : ['text', 'fill', 'stroke', 'placeholder', 'decoration', 'caret', 'accent'].includes(u) ? 'text' : null);

const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb = (hex, a = 1) => { const [r, g, b] = hexToRgb(hex); return `rgb(${r} ${g} ${b} / ${+a.toFixed(3)})`; };

function darkColor(util, fam, step, alpha) {
  const kind = kindOf(util);
  const a = alpha != null ? alpha / 100 : 1;
  if (fam === 'white') {
    if (kind === 'bg') return rgb(SURFACE, a);
    if (kind === 'line') return `rgb(255 255 255 / ${Math.min(a, 0.1)})`;
    return null;                                   // text-white stays white
  }
  if (fam === 'black' || fam === 'transparent') return null;
  const neutral = NEUTRALS.has(fam);
  if (neutral) {
    // text-slate-50..300 is LIGHT text sitting on a dark panel in the light theme - it must stay light in dark mode
    if (kind === 'text' && step <= 300) return null;
    const table = kind === 'bg' ? BG_DARK : kind === 'line' ? LINE_DARK : TEXT_DARK;
    return table[step] ? rgb(table[step], a) : null;
  }
  const scale = colors[fam];
  if (!scale || typeof scale !== 'object') return null;
  if (kind === 'bg' && TINT_BG[step]) return rgb(scale[500], TINT_BG[step] * a);
  if (kind === 'line' && TINT_LINE[step]) return rgb(scale[500], TINT_LINE[step] * a);
  if (kind === 'text' && TEXT_STEP[step]) return rgb(scale[TEXT_STEP[step]], a);
  return null;
}

// ---------- scan source ----------
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : /\.(jsx?|css)$/.test(f) && !p.endsWith('dark.generated.css') && files.push(p); } })(SRC);
files.push(path.join(__dirname, '../index.html'));

const FAMS = 'white|black|transparent|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|accent)-\\d{2,3}';
const re = new RegExp(`(?<![\\w-])((?:[a-z-]+:)*)(bg|text|border|from|via|to|ring|divide|outline|fill|stroke|placeholder|decoration|accent|caret)-(${FAMS})(?:/(\\d+))?(?![\\w-])`, 'g');
const tokens = new Map();
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8'); let m;
  while ((m = re.exec(s))) tokens.set(m[0], { variants: m[1].split(':').filter(Boolean), util: m[2], color: m[3], alpha: m[4] ? +m[4] : null });
}

const esc = (t) => t.replace(/[:/.]/g, '\\$&');
function selector(tok, variants) {
  let sel = `.dark .${esc(tok)}`, pre = '';
  for (const v of variants) {
    if (v === 'hover') sel += ':hover';
    else if (v === 'focus') sel += ':focus';
    else if (v === 'active') sel += ':active';
    else if (v === 'disabled') sel += ':disabled';
    else if (v === 'placeholder') sel += '::placeholder';
    else if (v === 'group-hover') { sel = `.dark .group:hover .${esc(tok)}`; }
    else return null;                              // responsive/other variants: none exist today, warn below
  }
  return pre + sel;
}

const rules = []; const skipped = [];
for (const [tok, t] of [...tokens.entries()].sort()) {
  const [famRaw, stepRaw] = t.color.includes('-') ? t.color.split('-') : [t.color, null];
  const step = stepRaw ? +stepRaw : null;
  const c = darkColor(t.util, famRaw, step, t.alpha);
  if (!c) continue;
  const sel = selector(tok, t.variants);
  if (!sel) { skipped.push(tok); continue; }
  const transparent = c.replace(/\/ [\d.]+\)/, '/ 0)');
  let body;
  switch (t.util) {
    case 'bg': body = `background-color:${c}`; break;
    case 'text': body = `color:${c}`; break;
    case 'border': body = `border-color:${c}`; break;
    case 'divide': body = `border-color:${c}`; break;
    case 'outline': body = `outline-color:${c}`; break;
    case 'ring': body = `--tw-ring-color:${c}`; break;
    case 'fill': body = `fill:${c}`; break;
    case 'stroke': body = `stroke:${c}`; break;
    case 'placeholder': body = `color:${c}`; break;
    case 'decoration': body = `text-decoration-color:${c}`; break;
    case 'accent': body = `accent-color:${c}`; break;
    case 'caret': body = `caret-color:${c}`; break;
    case 'from': body = `--tw-gradient-from:${c} var(--tw-gradient-from-position);--tw-gradient-to:${transparent} var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)`; break;
    case 'via': body = `--tw-gradient-to:${transparent} var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),${c} var(--tw-gradient-via-position),var(--tw-gradient-to)`; break;
    case 'to': body = `--tw-gradient-to:${c} var(--tw-gradient-to-position)`; break;
    default: continue;
  }
  if (t.util === 'divide') { rules.push(`${sel} > :not([hidden]) ~ :not([hidden]){${body}}`); continue; }
  rules.push(`${sel}{${body}}`);
}

const header = `/* AUTO-GENERATED by scripts/gen-dark.mjs - do not edit by hand. Run: npm run gen:dark
   ${rules.length} dark-mode overrides for the colour classes used in src/. */\n`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, header + rules.join('\n') + '\n');
console.log(`scanned ${files.length} files, ${tokens.size} colour classes -> ${rules.length} dark overrides`);
if (skipped.length) console.warn('skipped (unsupported variants):', skipped.join(', '));
