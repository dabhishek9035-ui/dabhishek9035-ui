import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import * as simpleIcons from "simple-icons";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_PATH = path.join(__dirname, "data", "github.json");
const CARDS_DIR = path.join(__dirname, "cards");
const FONTS_DIR = path.join(__dirname, "fonts");
const README_PATH = path.join(ROOT_DIR, "README.md");

// ---------------------------------------------------------------------------
// 5x7 Pixel Font Dictionary (supports A-Z, 0-9, space, hyphen, dot)
// ---------------------------------------------------------------------------
const PIXEL_FONT_5X7 = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"]
};

// ---------------------------------------------------------------------------
// Utility Helpers
// ---------------------------------------------------------------------------
function esc(val) {
  return String(val)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function decodeXmlEntities(str) {
  return str
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function wrapText(text, maxChars) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += " " + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function formatDateShort(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[(m || 1) - 1]} ${String(d || 1).padStart(2, "0")}, ${y}`;
}

// ---------------------------------------------------------------------------
// Font Subsetting & Base64 Injection (JetBrains Mono cut to exact card chars)
// ---------------------------------------------------------------------------
const fontCache = new Map();

async function getEmbeddedFontCss(regularBuf, boldBuf, svgTextContent) {
  const matches = [...svgTextContent.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)];
  let rawChars = " ";
  for (const m of matches) {
    const inner = m[1].replace(/<[^>]+>/g, "");
    rawChars += decodeXmlEntities(inner);
  }
  const uniqueSorted = [...new Set(rawChars)].sort().join("") || " ";

  let cached = fontCache.get(uniqueSorted);
  if (!cached) {
    const [regSub, boldSub] = await Promise.all([
      subsetFont(regularBuf, uniqueSorted, { targetFormat: "woff2" }),
      subsetFont(boldBuf, uniqueSorted, { targetFormat: "woff2" })
    ]);
    cached = {
      regB64: Buffer.from(regSub).toString("base64"),
      boldB64: Buffer.from(boldSub).toString("base64")
    };
    fontCache.set(uniqueSorted, cached);
  }

  return `
    @font-face {
      font-family: 'JBMono';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${cached.regB64}) format('woff2');
    }
    @font-face {
      font-family: 'JBMono';
      font-style: normal;
      font-weight: 700;
      src: url(data:font/woff2;base64,${cached.boldB64}) format('woff2');
    }`;
}

async function finalizeSvg({ width, height, title, desc, css, body, regularBuf, boldBuf }) {
  const fontCss = await getEmbeddedFontCss(regularBuf, boldBuf, body);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <desc>${esc(desc)}</desc>
  <style>${fontCss}
    .jb { font-family: 'JBMono', monospace; }
    ${css}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
      .transient { opacity: 0 !important; }
    }
  </style>
${body}
</svg>\n`;
}

// ---------------------------------------------------------------------------
// Synchronized Wave Keyframes Builder (Resting State = Finished Card!)
// ---------------------------------------------------------------------------
function buildRippleCss({
  prefix = "w",
  steps = 20,
  duration = 12.4,
  buildStart = 1.5,
  buildSpan = 16.0,
  popDur = 4.0,
  clearStart = 87.5,
  clearSpan = 5.5,
  mode = "pop" // "pop" | "fade" | "flip" | "drop"
}) {
  const rules = [];
  for (let i = 0; i < steps; i++) {
    const frac = steps > 1 ? i / (steps - 1) : 0;
    const s0 = (buildStart + frac * buildSpan).toFixed(2);
    const sPeak = (Number(s0) + popDur * 0.6).toFixed(2);
    const s1 = (Number(s0) + popDur).toFixed(2);
    const c0 = (clearStart + frac * clearSpan).toFixed(2);
    const c1 = Math.min(98.5, Number(c0) + 3.2).toFixed(2);

    let kf = "";
    if (mode === "fade") {
      kf = `
      0%, ${s0}% { opacity: 0; }
      ${s1}%, ${c0}% { opacity: 1; }
      ${c1}%, 100% { opacity: 0; }`;
    } else if (mode === "flip") {
      kf = `
      0%, ${s0}% { opacity: 0; transform: scaleX(0.05); }
      ${sPeak}% { opacity: 1; transform: scaleX(1.04); }
      ${s1}%, ${c0}% { opacity: 1; transform: scaleX(1); }
      ${c1}%, 100% { opacity: 0; transform: scaleX(0.1); }`;
    } else if (mode === "drop") {
      kf = `
      0%, ${s0}% { opacity: 0; transform: translateY(-22px) scale(0.85); }
      ${sPeak}% { opacity: 1; transform: translateY(2px) scale(1.02); }
      ${s1}%, ${c0}% { opacity: 1; transform: translateY(0) scale(1); }
      ${c1}%, 100% { opacity: 0; transform: translateY(10px) scale(0.8); }`;
    } else {
      kf = `
      0%, ${s0}% { opacity: 0; transform: scale(0.35); }
      ${sPeak}% { opacity: 1; transform: scale(1.08); }
      ${s1}%, ${c0}% { opacity: 1; transform: scale(1); }
      ${c1}%, 100% { opacity: 0; transform: scale(0.4); }`;
    }

    const originRule =
      mode === "fade" ? "" : "transform-box: fill-box; transform-origin: center; ";
    rules.push(`
    .${prefix}${i} { ${originRule}animation: ${prefix}Kf${i} ${duration}s ease-in-out infinite; }
    @keyframes ${prefix}Kf${i} {${kf}
    }`);
  }
  return rules.join("");
}

// ---------------------------------------------------------------------------
// Card Chrome Helper (Rounded Square Frame + Corner Pixel Accents + Sample Badge)
// ---------------------------------------------------------------------------
function drawCardBase(width, height, pal, { sampleData = false } = {}) {
  const parts = [
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${pal.card}" stroke="${pal.border}" stroke-width="2"/>`
  ];
  // 4 tiny corner registration squares
  const corners = [
    [12, 12],
    [width - 18, 12],
    [12, height - 18],
    [width - 18, height - 18]
  ];
  for (const [cx, cy] of corners) {
    parts.push(`<rect x="${cx}" y="${cy}" width="6" height="6" rx="1.5" fill="${pal.squares[1]}"/>`);
  }

  if (sampleData) {
    const bx = width - 134;
    const by = 18;
    parts.push(
      `<g class="sample-tag">`,
      `  <rect x="${bx}" y="${by}" width="108" height="22" rx="5" fill="${pal.squares[0]}" stroke="${pal.border}" stroke-width="1"/>`,
      `  <rect x="${bx + 8}" y="${by + 7}" width="8" height="8" rx="2" fill="${pal.squares[3]}"/>`,
      `  <text x="${bx + 22}" y="${by + 15}" class="jb" font-size="10.5" font-weight="700" fill="${pal.secondaryText}">Sample data</text>`,
      `</g>`
    );
  }
  return parts.join("\n  ");
}

function drawSectionSquareIcon(x, y, pal) {
  return [
    `<rect x="${x}" y="${y}" width="8" height="8" rx="2" fill="${pal.squares[4]}"/>`,
    `<rect x="${x + 10}" y="${y}" width="8" height="8" rx="2" fill="${pal.squares[3]}"/>`,
    `<rect x="${x}" y="${y + 10}" width="8" height="8" rx="2" fill="${pal.squares[2]}"/>`,
    `<rect x="${x + 10}" y="${y + 10}" width="8" height="8" rx="2" fill="${pal.squares[1]}"/>`
  ].join("\n  ");
}

// ---------------------------------------------------------------------------
// Simple-Icons Lookup + Custom Geometric Line Icon Fallback
// ---------------------------------------------------------------------------
const ICON_ALIASES = {
  python: "siPython",
  pytorch: "siPytorch",
  tensorflow: "siTensorflow",
  "scikit-learn": "siScikitlearn",
  scikitlearn: "siScikitlearn",
  "hugging face": "siHuggingface",
  huggingface: "siHuggingface",
  pandas: "siPandas",
  numpy: "siNumpy",
  typescript: "siTypescript",
  javascript: "siJavascript",
  react: "siReact",
  tauri: "siTauri",
  "node.js": "siNodedotjs",
  nodejs: "siNodedotjs",
  fastapi: "siFastapi",
  flask: "siFlask",
  streamlit: "siStreamlit",
  sqlite: "siSqlite",
  postgresql: "siPostgresql",
  git: "siGit",
  github: "siGithub",
  instagram: "siInstagram",
  "c++": "siCplusplus",
  docker: "siDocker",
  rust: "siRust",
  go: "siGo"
};

function renderIcon24(name, x, y, size, color) {
  const key = String(name).trim().toLowerCase();
  let exportName = ICON_ALIASES[key];
  if (!exportName) {
    const slug = key
      .replace(/\+/g, "plus")
      .replace(/\./g, "dot")
      .replace(/[^a-z0-9]/g, "");
    exportName = "si" + slug.charAt(0).toUpperCase() + slug.slice(1);
  }
  const iconObj = simpleIcons[exportName];
  const scale = (size / 24).toFixed(4);

  if (iconObj && iconObj.path) {
    return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale})"><path d="${iconObj.path}" fill="${color}"/></g>`;
  }

  // Fallback geometric line icons (24x24 space) when simple-icons lacks a logo (e.g. LinkedIn, Email, custom tools)
  let linePaths = "";
  if (key.includes("linkedin")) {
    linePaths = `
      <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" fill="none" stroke="${color}" stroke-width="2"/>
      <circle cx="7.5" cy="7.5" r="1.4" fill="${color}"/>
      <line x1="7.5" y1="10.8" x2="7.5" y2="17.5" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
      <path d="M11.5 17.5 V11.2 M11.5 13.2 C11.5 11.4 13.0 10.6 14.6 10.6 C16.3 10.6 17.2 11.7 17.2 13.6 V17.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (key.includes("email") || key.includes("mail")) {
    linePaths = `
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" fill="none" stroke="${color}" stroke-width="2"/>
      <polyline points="3.5,6 12,12.5 20.5,6" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (key.includes("instagram")) {
    linePaths = `
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="${color}" stroke-width="2"/>
      <circle cx="12" cy="12" r="4" fill="none" stroke="${color}" stroke-width="2"/>
      <circle cx="17.2" cy="6.8" r="1.2" fill="${color}"/>`;
  } else {
    // Clean square-circuit terminal line icon fallback
    linePaths = `
      <rect x="3" y="3" width="18" height="18" rx="3.5" fill="none" stroke="${color}" stroke-width="2"/>
      <polyline points="8,9 11.5,12 8,15" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="13.5" y1="15" x2="16.5" y2="15" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
  }

  return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale})">${linePaths}</g>`;
}

// ---------------------------------------------------------------------------
// Photo -> Automatic Face Crop + 40x40 Face Portrait Grid via sharp
// ---------------------------------------------------------------------------
async function detectFaceCrop(fullPath) {
  const meta = await sharp(fullPath).rotate().metadata();
  const W = meta.width || 400;
  const H = meta.height || 400;

  const S = 160;
  const { data } = await sharp(fullPath)
    .rotate()
    .resize(S, S, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const skinPts = [];
  // Restrict search to central head zone so peripheral warm streetlamps/objects don't pull the crop
  for (let y = Math.floor(S * 0.10); y < Math.floor(S * 0.68); y++) {
    for (let x = Math.floor(S * 0.25); x < Math.floor(S * 0.75); x++) {
      const idx = (y * S + x) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (
        r > 75 &&
        g > 40 &&
        b > 25 &&
        r > g &&
        r > b &&
        r - Math.min(g, b) > 18 &&
        cb >= 77 &&
        cb <= 130 &&
        cr >= 134 &&
        cr <= 178
      ) {
        skinPts.push([x, y]);
      }
    }
  }

  if (skinPts.length < 40) return null;

  const xs = skinPts.map((p) => p[0]).sort((a, b) => a - b);
  const ys = skinPts.map((p) => p[1]).sort((a, b) => a - b);
  const x0 = (xs[Math.floor(xs.length * 0.03)] / S) * W;
  const x1 = (xs[Math.floor(xs.length * 0.97)] / S) * W;
  const y0 = (ys[Math.floor(ys.length * 0.03)] / S) * H;
  const y1 = (ys[Math.floor(ys.length * 0.92)] / S) * H;

  const faceW = x1 - x0;
  const faceH = y1 - y0;
  if (faceW <= W * 0.08) return null;

  const cx = (x0 + x1) / 2;
  const side = Math.min(W, H, Math.round(Math.max(faceW * 2.05, faceH * 1.55)));
  const top = Math.max(0, Math.min(H - side, Math.round(y0 - side * 0.27)));
  const left = Math.max(0, Math.min(W - side, Math.round(cx - side / 2)));
  return { left, top, width: side, height: side };
}

async function loadPortraitGrid40(photoRelPath) {
  const fullPath = path.resolve(ROOT_DIR, photoRelPath);
  const N = 40;
  const crop = await detectFaceCrop(fullPath);

  let pipeline = sharp(fullPath).rotate();
  if (crop) {
    pipeline = pipeline.extract(crop);
  }

  const midBuf = await pipeline
    .resize(120, 120, { fit: "cover", position: "attention" })
    .sharpen({ sigma: 0.95, m1: 1.3, m2: 1.8 })
    .png()
    .toBuffer();

  const { data } = await sharp(midBuf)
    .resize(N, N, { kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgbAt = (x, y) => {
    const idx = (y * N + x) * 3;
    return [data[idx], data[idx + 1], data[idx + 2]];
  };

  // Sample outer top border seeds to characterize plain/studio background
  const seeds = [
    [0, 0],
    [N - 1, 0],
    [0, 3],
    [N - 1, 3],
    [Math.floor(N * 0.15), 0],
    [Math.floor(N * 0.85), 0]
  ];
  const seedRgbs = seeds.map(([sx, sy]) => rgbAt(sx, sy));
  const avgR = seedRgbs.reduce((a, c) => a + c[0], 0) / seedRgbs.length;
  const avgG = seedRgbs.reduce((a, c) => a + c[1], 0) / seedRgbs.length;
  const avgB = seedRgbs.reduce((a, c) => a + c[2], 0) / seedRgbs.length;

  const distToSeed = (r, g, b) =>
    Math.min(...seedRgbs.map(([sr, sg, sb]) => Math.hypot(r - sr, g - sg, b - sb)));
  const distAvg = (r, g, b) => Math.hypot(r - avgR, g - avgG, b - avgB);

  // Gradient-tolerant border flood fill (isolates plain/vignetted studio backdrop without punching holes in the face)
  const isBg = new Uint8Array(N * N);
  const queue = [];
  const trySeed = (x, y) => {
    const i = y * N + x;
    if (isBg[i]) return;
    const [r, g, b] = rgbAt(x, y);
    if (distToSeed(r, g, b) <= 34 || distAvg(r, g, b) <= 38) {
      isBg[i] = 1;
      queue.push([x, y]);
    }
  };

  for (let x = 0; x < N; x++) {
    trySeed(x, 0);
  }
  for (let y = 0; y < N; y++) {
    trySeed(0, y);
    trySeed(N - 1, y);
  }

  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    const [cr, cg, cb] = rgbAt(cx, cy);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && nx < N && ny >= 0 && ny < N) {
        const ni = ny * N + nx;
        if (!isBg[ni]) {
          const [nr, ng, nb] = rgbAt(nx, ny);
          const stepDist = Math.hypot(nr - cr, ng - cg, nb - cb);
          const globalDist = Math.min(distToSeed(nr, ng, nb), distAvg(nr, ng, nb));
          if (stepDist <= 18 && globalDist <= 46) {
            isBg[ni] = 1;
            queue.push([nx, ny]);
          }
        }
      }
    }
  }

  // Collect perceptual luminance of face/foreground pixels for auto-contrast 7-shade quantization
  const lums = new Float32Array(N * N);
  const fgLums = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const [r, g, b] = rgbAt(x, y);
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      lums[i] = lum;
      if (!isBg[i]) fgLums.push(lum);
    }
  }

  fgLums.sort((a, b) => a - b);
  const lo = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.05)] : 0.08;
  const hi = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.96)] : 0.92;
  const span = Math.max(0.05, hi - lo);

  // grid[y][x] = null for empty background square, or 0..6 (0 = darkest shadow on face, 6 = brightest highlight on face)
  const grid = [];
  for (let y = 0; y < N; y++) {
    const row = [];
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (isBg[i]) {
        row.push(null);
      } else {
        const norm = Math.pow(Math.max(0, Math.min(1, (lums[i] - lo) / span)), 0.92);
        const shade = Math.min(6, Math.max(0, Math.round(norm * 6)));
        row.push(shade);
      }
    }
    grid.push(row);
  }
  return grid;
}

// ---------------------------------------------------------------------------
// Sample Data Fallback (used ONLY when profile/data/github.json is absent)
// ---------------------------------------------------------------------------
function buildSampleGithubData(username) {
  const rand = seededRand(20261216);
  const weeks = [];
  const end = new Date(Date.UTC(2026, 11, 16));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (52 * 7 + end.getUTCDay()));

  let cur = new Date(start);
  let total = 0;
  for (let w = 0; w < 53; w++) {
    const wk = [];
    for (let d = 0; d < 7; d++) {
      if (cur > end) break;
      const iso = cur.toISOString().slice(0, 10);
      // Realistic sample streak window around week 42..44
      let count = 0;
      let level = 0;
      if (w >= 42 && w <= 43) {
        count = 3 + Math.floor(rand() * 8);
        level = count >= 8 ? 4 : count >= 5 ? 3 : 2;
      } else if (rand() < 0.28 + (w / 53) * 0.25) {
        count = 1 + Math.floor(rand() * 7);
        level = count >= 7 ? 4 : count >= 4 ? 3 : count >= 2 ? 2 : 1;
      }
      total += count;
      wk.push({ date: iso, count, level });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    if (wk.length) weeks.push(wk);
  }

  return {
    isSample: true,
    username,
    followers: 17,
    repos: 26,
    stars: 14,
    commits: 235,
    pullRequests: 12,
    issues: 8,
    totalContributions: total,
    weeks,
    languages: {
      TypeScript: 425000,
      Python: 365000,
      JavaScript: 80000,
      HTML: 65000,
      CSS: 65000
    }
  };
}

async function loadGithubData(username) {
  try {
    const raw = (await fs.readFile(DATA_PATH, "utf8")).replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: false };
  } catch {
    return buildSampleGithubData(username);
  }
}

// ---------------------------------------------------------------------------
// CARD 1: Header (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeaderCard(config, portraitGrid, mode, pal, fonts) {
  const W = 1280;
  const H = 420;
  const isDark = mode === "dark";

  // Left: 40x40 portrait grid of rounded squares
  const pCell = 7.0;
  const pGap = 1.6;
  const pPitch = pCell + pGap; // 8.6 -> 40*8.6 - 1.6 = 342.4
  const px0 = 38;
  const py0 = 39;

  const portraitRects = [];
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const shade = portraitGrid[r][c];
      let fill;
      if (shade === null) {
        fill = pal.squares[0];
      } else {
        // Flip shade polarity between light & dark mode so highlights stay bright and shadows stay dark!
        // pal.portrait is ordered [subtle -> high-contrast] in both themes:
        //   Light: [0]=lightest sky highlight .. [6]=deepest navy shadow -> flip (6 - shade)
        //   Dark:  [0]=deepest navy shadow    .. [6]=brightest cyan glow -> direct (shade)
        fill = isDark ? pal.portrait[shade] : pal.portrait[6 - shade];
      }
      const wave = Math.min(23, Math.floor(((r + c) / 78) * 24));
      const x = (px0 + c * pPitch).toFixed(1);
      const y = (py0 + r * pPitch).toFixed(1);
      portraitRects.push(
        `<rect class="pw${wave}" x="${x}" y="${y}" width="${pCell}" height="${pCell}" rx="1.9" fill="${fill}"/>`
      );
    }
  }

  // Right: Name (up to 8 letters) in 5x7 pixel font on a 51x11 contribution grid
  const rawName = String(config.shortName || "ABHISHEK")
    .toUpperCase()
    .slice(0, 8);
  const chars = [...rawName];
  const gCols = 51;
  const gRows = 11;
  const wordCols = chars.length * 5 + Math.max(0, chars.length - 1);
  const startCol = Math.max(1, Math.floor((gCols - wordCols) / 2));
  const startRow = 2; // 2 quiet rows top, 7 glyph rows, 2 quiet rows bottom

  const nameMask = Array.from({ length: gRows }, () => new Uint8Array(gCols));
  chars.forEach((ch, idx) => {
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[" "];
    const cOffset = startCol + idx * 6;
    for (let gr = 0; gr < 7; gr++) {
      for (let gc = 0; gc < 5; gc++) {
        if (glyph[gr][gc] === "1" && cOffset + gc < gCols) {
          nameMask[startRow + gr][cOffset + gc] = 1;
        }
      }
    }
  });

  const nCell = 12.6;
  const nGap = 3.1;
  const nPitch = nCell + nGap; // 51 * 15.7 - 3.1 = 797.6
  const nx0 = 426;
  const ny0 = 48;

  const rand = seededRand(9035);
  const baseNameGrid = [];
  const randGraphOverlay = [];
  const sweepOverlay = [];

  const colBuckets = 18; // quantized left-to-right column animation waves
  for (let r = 0; r < gRows; r++) {
    for (let c = 0; c < gCols; c++) {
      const x = (nx0 + c * nPitch).toFixed(1);
      const y = (ny0 + r * nPitch).toFixed(1);
      const isLetter = nameMask[r][c] === 1;
      const bucket = Math.min(colBuckets - 1, Math.floor((c / (gCols - 1)) * colBuckets));

      // Resting finished grid: crisp name letters on empty contribution squares
      const baseFill = isLetter ? pal.squares[4] : pal.squares[0];
      baseNameGrid.push(
        `<rect x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="2.8" fill="${baseFill}"/>`
      );

      // Stage 1 transient overlay: starts as a random contribution graph, then clears left-to-right to reveal the lit name!
      const rVal = rand();
      const randLevel = rVal < 0.45 ? 0 : rVal < 0.7 ? 1 : rVal < 0.88 ? 2 : 3;
      randGraphOverlay.push(
        `<rect class="transient rg${bucket}" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="2.8" fill="${pal.squares[randLevel]}"/>`
      );

      // Stage 2 transient overlay: soft light sweep gliding left-to-right across the lit name squares
      if (isLetter) {
        const sweepColor = isDark ? "#FFFFFF" : "#A5F3FC";
        sweepOverlay.push(
          `<rect class="transient sw${bucket}" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="2.8" fill="${sweepColor}" opacity="0"/>`
        );
      }
    }
  }

  // Build column-staggered keyframes for Random-Graph -> Lit-Name -> Soft-Light-Sweep (13.4s loop)
  const dur = 13.4;
  const nameAnimRules = [];
  for (let b = 0; b < colBuckets; b++) {
    const frac = b / (colBuckets - 1);
    const revealStart = (10 + frac * 15).toFixed(2); // 10%..25%
    const revealEnd = (Number(revealStart) + 3.5).toFixed(2);
    const resetStart = (90 + frac * 5).toFixed(2);
    const resetEnd = Math.min(99, Number(resetStart) + 3).toFixed(2);

    const sweepStart = (26 + frac * 14).toFixed(2); // 26%..40%
    const sweepPeak = (Number(sweepStart) + 2.5).toFixed(2);
    const sweepEnd = (Number(sweepStart) + 5.5).toFixed(2);

    nameAnimRules.push(`
    .rg${b} { opacity: 0; animation: rgKf${b} ${dur}s ease-in-out infinite; }
    @keyframes rgKf${b} {
      0%, ${revealStart}% { opacity: 1; }
      ${revealEnd}%, ${resetStart}% { opacity: 0; }
      ${resetEnd}%, 100% { opacity: 1; }
    }
    .sw${b} { opacity: 0; animation: swKf${b} ${dur}s ease-out infinite; }
    @keyframes swKf${b} {
      0%, ${sweepStart}% { opacity: 0; }
      ${sweepPeak}% { opacity: ${isDark ? "0.62" : "0.72"}; }
      ${sweepEnd}%, 100% { opacity: 0; }
    }`);
  }

  const portraitCss = buildRippleCss({
    prefix: "pw",
    steps: 24,
    duration: dur,
    buildStart: 1.0,
    buildSpan: 15.0,
    popDur: 4.0,
    clearStart: 89.0,
    clearSpan: 5.5,
    mode: "fade"
  });

  // Role lines & Location row underneath the Name Grid
  const roleLines = wrapText(config.role, 52).slice(0, 2);
  const roleSvg = roleLines
    .map(
      (ln, idx) =>
        `<text x="426" y="${282 + idx * 25}" class="jb" font-size="16.5" font-weight="700" fill="${pal.text}">${esc(ln)}</text>`
    )
    .join("\n  ");

  const metaY = roleLines.length > 1 ? 356 : 334;
  // Pixel-square location pin made of tiny 5x5 rounded squares
  const pinCoords = [
    [1, 0], [2, 0], [3, 0],
    [0, 1], [4, 1],
    [0, 2], [2, 2], [4, 2],
    [1, 3], [3, 3],
    [2, 4]
  ];
  const pinRects = pinCoords
    .map(
      ([px, py]) =>
        `<rect x="${426 + px * 4}" y="${metaY - 15 + py * 4}" width="3.2" height="3.2" rx="0.8" fill="${pal.squares[3]}"/>`
    )
    .join("");

  // Accent pixel bar divider between Name Grid and Role
  const divSquares = Array.from({ length: 12 }, (_, i) => {
    const shadeIdx = 4 - Math.min(3, Math.floor(i / 3));
    return `<rect x="${426 + i * 12}" y="242" width="8" height="8" rx="2" fill="${pal.squares[shadeIdx]}"/>`;
  }).join("");

  const body = `
  ${drawCardBase(W, H, pal)}
  <!-- 40x40 Face Portrait Square Grid -->
  <rect x="${px0 - 8}" y="${py0 - 8}" width="358.4" height="358.4" rx="10" fill="none" stroke="${pal.border}" stroke-width="1.2"/>
  <g>${portraitRects.join("")}</g>

  <!-- 5x7 Pixel Name on Contribution Grid -->
  <g>${baseNameGrid.join("")}</g>
  <g>${randGraphOverlay.join("")}</g>
  <g>${sweepOverlay.join("")}</g>

  <!-- Pixel Divider, Role & Location -->
  <g>${divSquares}</g>
  ${roleSvg}
  <g>${pinRects}</g>
  <text x="454" y="${metaY}" class="jb" font-size="14.5" font-weight="400" fill="${pal.secondaryText}">${esc(config.location)}  ·  @${esc(config.username)}</text>`;

  return finalizeSvg({
    width: W,
    height: H,
    title: `${config.fullName || config.shortName} — ${config.role}`,
    desc: `Animated square-grid header with 40x40 pixel portrait and ${rawName} on a contribution graph in ${config.location}.`,
    css: portraitCss + nameAnimRules.join(""),
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 2: About — git log --graph Panel (1280 x 308)
// ---------------------------------------------------------------------------
async function renderAboutCard(config, mode, pal, fonts) {
  const W = 1280;
  const H = 308;
  const items = (config.about || []).slice(0, 4);
  const dur = 12.2;

  // Branch line made of small stepping squares from y=92 down to y=256
  const railX = 56;
  const rowYs = [96, 148, 200, 252];
  const lastRowY = rowYs[Math.max(0, items.length - 1)];

  const branchSquares = [];
  let bIdx = 0;
  for (let y = rowYs[0]; y <= lastRowY; y += 12) {
    const wave = Math.min(15, Math.floor(((y - rowYs[0]) / Math.max(1, lastRowY - rowYs[0])) * 15));
    branchSquares.push(
      `<rect class="ab${wave}" x="${railX - 3}" y="${y - 3}" width="6" height="6" rx="1.5" fill="${pal.squares[2]}"/>`
    );
    bIdx++;
  }

  const commitRows = items.map((item, idx) => {
    const cy = rowYs[idx];
    const wave = Math.min(15, idx * 4 + 1);
    const hash = shortHash(`${item.message}|${item.date}`);
    const isHead = idx === 0;

    const headBadgeWidth = 142;
    const msgX = isHead ? 190 + headBadgeWidth : 190;
    const maxMsgChars = isHead ? 78 : 94;
    const msg =
      item.message.length > maxMsgChars
        ? item.message.slice(0, maxMsgChars - 1) + "…"
        : item.message;

    const dateText = String(item.date);
    const dateBoxW = Math.max(88, dateText.length * 9.2 + 24);
    const dateBoxX = W - 40 - dateBoxW;

    return `
    <g class="ab${wave}">
      ${
        isHead
          ? `<rect x="${railX - 11}" y="${cy - 11}" width="22" height="22" rx="5" fill="${pal.squares[1]}"/>`
          : ""
      }
      <rect x="${railX - 7}" y="${cy - 7}" width="14" height="14" rx="3.2" fill="${isHead ? pal.squares[4] : pal.squares[3]}"/>
      <text x="92" y="${cy + 5}" class="jb" font-size="14.5" font-weight="700" fill="${pal.squares[3]}">${esc(hash)}</text>
      ${
        isHead
          ? `<rect x="176" y="${cy - 13}" width="134" height="24" rx="5" fill="${pal.squares[0]}" stroke="${pal.squares[3]}" stroke-width="1.2"/>
             <text x="243" y="${cy + 4}" text-anchor="middle" class="jb" font-size="12.5" font-weight="700" fill="${pal.squares[mode === "dark" ? 4 : 3]}">(HEAD -&gt; main)</text>`
          : ""
      }
      <text x="${msgX}" y="${cy + 5}" class="jb" font-size="14.5" font-weight="400" fill="${pal.text}">${esc(msg)}</text>
      <rect x="${dateBoxX.toFixed(1)}" y="${cy - 13}" width="${dateBoxW.toFixed(1)}" height="24" rx="5" fill="${pal.squares[0]}"/>
      <text x="${(dateBoxX + dateBoxW / 2).toFixed(1)}" y="${cy + 4}" text-anchor="middle" class="jb" font-size="12.5" font-weight="700" fill="${pal.secondaryText}">${esc(dateText)}</text>
    </g>`;
  });

  const css = buildRippleCss({
    prefix: "ab",
    steps: 16,
    duration: dur,
    buildStart: 2.0,
    buildSpan: 18.0,
    popDur: 4.5,
    clearStart: 88.0,
    clearSpan: 5.0,
    mode: "pop"
  });

  const body = `
  ${drawCardBase(W, H, pal)}
  <!-- Terminal Header Bar -->
  <rect x="36" y="26" width="12" height="12" rx="2.5" fill="${pal.squares[4]}"/>
  <rect x="54" y="26" width="12" height="12" rx="2.5" fill="${pal.squares[3]}"/>
  <rect x="72" y="26" width="12" height="12" rx="2.5" fill="${pal.squares[2]}"/>
  <text x="102" y="37" class="jb" font-size="13.5" font-weight="700" fill="${pal.secondaryText}">$ git log --graph --oneline -n ${items.length}</text>
  <line x1="36" y1="56" x2="${W - 36}" y2="56" stroke="${pal.border}" stroke-width="1.2"/>

  <!-- Stepping Square Branch Line & Commit Nodes -->
  <g>${branchSquares.join("\n  ")}</g>
  ${commitRows.join("\n")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: "About — git log --graph",
    desc: items.map((i) => `${i.date}: ${i.message}`).join(" | "),
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 3: Stack — 8 Square Tiles Per Row Flipping In One by One (1280 x 366)
// ---------------------------------------------------------------------------
async function renderStackCard(config, mode, pal, fonts) {
  const tools = (config.stack || []).slice(0, 16);
  const rows = Math.max(1, Math.ceil(tools.length / 8));
  const W = 1280;
  const tile = 126;
  const gapX = 25;
  const gapY = 20;
  const H = rows === 1 ? 226 : 372;
  const x0 = (W - (8 * tile + 7 * gapX)) / 2; // (1280 - 1183) / 2 = 48.5
  const y0 = 72;

  const iconColor = mode === "dark" ? pal.squares[4] : pal.squares[3];
  const tilesSvg = tools.map((tool, idx) => {
    const col = idx % 8;
    const row = Math.floor(idx / 8);
    const tx = x0 + col * (tile + gapX);
    const ty = y0 + row * (tile + gapY);
    const label = tool.length > 13 ? tool.slice(0, 12) + "…" : tool;

    return `
    <g class="st${idx}">
      <rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tile}" height="${tile}" rx="10" fill="${pal.squares[0]}" fill-opacity="${mode === "dark" ? "0.65" : "0.55"}" stroke="${pal.border}" stroke-width="1.5"/>
      <rect x="${(tx + tile - 15).toFixed(1)}" y="${(ty + 9).toFixed(1)}" width="6" height="6" rx="1.5" fill="${pal.squares[2]}"/>
      ${renderIcon24(tool, tx + (tile - 38) / 2, ty + 24, 38, iconColor)}
      <text x="${(tx + tile / 2).toFixed(1)}" y="${(ty + 100).toFixed(1)}" text-anchor="middle" class="jb" font-size="12" font-weight="700" fill="${pal.text}">${esc(label)}</text>
    </g>`;
  });

  const css = buildRippleCss({
    prefix: "st",
    steps: Math.max(1, tools.length),
    duration: 12.8,
    buildStart: 2.0,
    buildSpan: 20.0,
    popDur: 4.5,
    clearStart: 88.0,
    clearSpan: 5.5,
    mode: "flip"
  });

  const body = `
  ${drawCardBase(W, H, pal)}
  ${drawSectionSquareIcon(48, 26, pal)}
  <text x="76" y="40" class="jb" font-size="14" font-weight="700" fill="${pal.text}">TECH STACK &amp; TOOLCHAIN</text>
  <text x="${W - 48}" y="40" text-anchor="end" class="jb" font-size="12" font-weight="400" fill="${pal.secondaryText}">${tools.length} TOOLS · 8×${rows} SQUARE GRID</text>
  ${tilesSvg.join("\n")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `Tech Stack — ${tools.join(", ")}`,
    desc: `Square tiles for ${tools.join(", ")}.`,
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 4: Stats — Half Width (630 x 364) Stacked Block Towers (Log Scale)
// ---------------------------------------------------------------------------
async function renderStatsCard(ghData, mode, pal, fonts) {
  const W = 630;
  const H = 364;
  const stats = [
    { label: "COMMITS", value: ghData.commits || 0 },
    { label: "PRS", value: ghData.pullRequests || 0 },
    { label: "STARS", value: ghData.stars || 0 },
    { label: "REPOS", value: ghData.repos || 0 }
  ];

  const maxVal = Math.max(10, ...stats.map((s) => s.value));
  const maxRows = 10;
  const colsPerTower = 4;
  const bSize = 14;
  const bGap = 3.5;
  const bPitch = bSize + bGap; // 17.5px per row; 4 cols wide -> 66.5px wide tower
  const baseY = 296;
  const slotW = (W - 72) / stats.length;

  const towersSvg = [];
  stats.forEach((st, tIdx) => {
    const centerX = 36 + tIdx * slotW + slotW / 2;
    const towerW = colsPerTower * bSize + (colsPerTower - 1) * bGap;
    const tx0 = centerX - towerW / 2;

    let rows = 1;
    if (st.value > 0) {
      const ratio = Math.log10(st.value + 1) / Math.log10(maxVal + 1);
      rows = Math.max(2, Math.min(maxRows, Math.round(2 + (maxRows - 2) * ratio)));
    }

    // Background ghost guide slots (10 rows of faint empty squares)
    for (let r = 0; r < maxRows; r++) {
      const by = baseY - (r + 1) * bPitch;
      for (let c = 0; c < colsPerTower; c++) {
        towersSvg.push(
          `<rect x="${(tx0 + c * bPitch).toFixed(1)}" y="${by.toFixed(1)}" width="${bSize}" height="${bSize}" rx="3" fill="${pal.squares[0]}" fill-opacity="0.45"/>`
        );
      }
    }

    // Active dropping block rows
    for (let r = 0; r < rows; r++) {
      const by = baseY - (r + 1) * bPitch;
      const shadeIdx =
        st.value === 0
          ? 1
          : Math.min(4, 2 + Math.floor((r / Math.max(1, rows - 1)) * 2.4));
      const wave = Math.min(19, tIdx * 2 + r);
      const rowRects = Array.from({ length: colsPerTower }, (_, c) =>
        `<rect x="${(tx0 + c * bPitch).toFixed(1)}" y="${by.toFixed(1)}" width="${bSize}" height="${bSize}" rx="3" fill="${pal.squares[shadeIdx]}"/>`
      ).join("");
      towersSvg.push(`<g class="tw${wave}">${rowRects}</g>`);
    }

    // Number on top of tower + label underneath
    const topY = baseY - rows * bPitch - 11;
    const numWave = Math.min(19, tIdx * 2 + rows);
    towersSvg.push(
      `<text class="jb tw${numWave}" x="${centerX.toFixed(1)}" y="${topY.toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="700" fill="${pal.text}">${esc(st.value)}</text>`,
      `<text class="jb" x="${centerX.toFixed(1)}" y="${baseY + 26}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${pal.secondaryText}">${esc(st.label)}</text>`
    );
  });

  const css = buildRippleCss({
    prefix: "tw",
    steps: 20,
    duration: 11.8,
    buildStart: 2.0,
    buildSpan: 19.0,
    popDur: 4.5,
    clearStart: 88.0,
    clearSpan: 5.0,
    mode: "drop"
  });

  const body = `
  ${drawCardBase(W, H, pal, { sampleData: ghData.isSample })}
  ${drawSectionSquareIcon(34, 24, pal)}
  <text x="62" y="38" class="jb" font-size="14" font-weight="700" fill="${pal.text}">GITHUB STATS · LOG-SCALE TOWERS</text>
  <line x1="34" y1="298" x2="${W - 34}" y2="298" stroke="${pal.border}" stroke-width="1.5"/>
  ${towersSvg.join("\n  ")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `GitHub Stats — ${stats.map((s) => `${s.label}: ${s.value}`).join(", ")}`,
    desc: "Stacked square block towers showing GitHub commits, PRs, stars, and repositories on a logarithmic scale.",
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 5: Languages — Half Width (630 x 364) 10x10 Grid (1% Per Square)
// ---------------------------------------------------------------------------
async function renderLanguagesCard(ghData, mode, pal, fonts) {
  const W = 630;
  const H = 364;

  const entries = Object.entries(ghData.languages || {})
    .filter(([, bytes]) => bytes > 0)
    .sort((a, b) => b[1] - a[1]);

  const totalBytes = entries.reduce((acc, [, b]) => acc + b, 0) || 1;
  let groups = [];
  if (entries.length <= 5) {
    groups = entries.map(([name, bytes]) => ({ name, bytes }));
  } else {
    const top4 = entries.slice(0, 4).map(([name, bytes]) => ({ name, bytes }));
    const otherBytes = entries.slice(4).reduce((acc, [, b]) => acc + b, 0);
    groups = [...top4, { name: "Other", bytes: otherBytes }];
  }
  if (groups.length === 0) {
    groups = [{ name: "Code", bytes: 1 }];
  }

  // Largest-remainder allocation so integer squares sum to exact 100
  const exact = groups.map((g) => (g.bytes / totalBytes) * 100);
  const floors = exact.map((v) => Math.floor(v));
  let rem = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < rem; k++) {
    floors[order[k % order.length].i]++;
  }

  // Assign distinct Cyber Blue / Cyan shade tiers (Rank 0 brightest/deepest -> Rank 4 empty+dot)
  const shadeOrder = [4, 3, 2, 1, 0];
  const langItems = groups.map((g, idx) => ({
    name: g.name,
    pct: ((g.bytes / totalBytes) * 100).toFixed(1),
    squaresCount: floors[idx],
    shadeIdx: shadeOrder[Math.min(4, idx)],
    hasInnerDot: idx >= 4
  }));

  // Flatten 100 squares in reading/snake order
  const cellSpecs = [];
  for (const item of langItems) {
    for (let k = 0; k < item.squaresCount; k++) {
      cellSpecs.push(item);
    }
  }
  while (cellSpecs.length < 100) cellSpecs.push(langItems[0]);

  const cSize = 19;
  const cGap = 4.5;
  const cPitch = cSize + cGap; // 10 * 23.5 - 4.5 = 230.5
  const gx0 = 34;
  const gy0 = 86;

  const gridSvg = [];
  for (let idx = 0; idx < 100; idx++) {
    const r = Math.floor(idx / 10);
    const c = r % 2 === 0 ? idx % 10 : 9 - (idx % 10); // smooth boustrophedon snake fill
    const x = gx0 + c * cPitch;
    const y = gy0 + r * cPitch;
    const spec = cellSpecs[idx];
    const wave = Math.floor(idx / 4); // 25 quantized 4-square ripple steps (0..24)

    let inner = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cSize}" height="${cSize}" rx="4" fill="${pal.squares[spec.shadeIdx]}" stroke="${pal.border}" stroke-width="${spec.shadeIdx === 0 ? "1" : "0"}"/>`;
    if (spec.hasInnerDot) {
      inner += `<rect x="${(x + 6.5).toFixed(1)}" y="${(y + 6.5).toFixed(1)}" width="6" height="6" rx="1.5" fill="${pal.squares[3]}"/>`;
    }
    gridSvg.push(`<g class="lg${wave}">${inner}</g>`);
  }

  // Right Legend (x = 294..596)
  const legendSvg = langItems.map((item, idx) => {
    const ly = 96 + idx * 44;
    const label = item.name.length > 14 ? item.name.slice(0, 13) + "…" : item.name;
    return `
    <g class="lg${Math.min(24, idx * 4 + 2)}">
      <rect x="294" y="${ly}" width="20" height="20" rx="4.5" fill="${pal.squares[item.shadeIdx]}" stroke="${pal.border}" stroke-width="${item.shadeIdx === 0 ? "1.2" : "0"}"/>
      ${item.hasInnerDot ? `<rect x="301" y="${ly + 7}" width="6" height="6" rx="1.5" fill="${pal.squares[3]}"/>` : ""}
      <text x="326" y="${ly + 15}" class="jb" font-size="13.5" font-weight="700" fill="${pal.text}">${esc(label)}</text>
      <text x="${W - 34}" y="${ly + 15}" text-anchor="end" class="jb" font-size="13" font-weight="700" fill="${pal.secondaryText}">${item.pct}%</text>
    </g>`;
  });

  const css = buildRippleCss({
    prefix: "lg",
    steps: 25,
    duration: 12.6,
    buildStart: 1.5,
    buildSpan: 22.0,
    popDur: 3.8,
    clearStart: 88.0,
    clearSpan: 5.5,
    mode: "pop"
  });

  const body = `
  ${drawCardBase(W, H, pal, { sampleData: ghData.isSample })}
  ${drawSectionSquareIcon(34, 24, pal)}
  <text x="62" y="38" class="jb" font-size="14" font-weight="700" fill="${pal.text}">LANGUAGES · 10×10 (1% = 1 SQUARE)</text>
  ${gridSvg.join("\n  ")}
  ${legendSvg.join("\n  ")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `Languages — ${langItems.map((l) => `${l.name} ${l.pct}%`).join(", ")}`,
    desc: "10x10 square waffle grid where each square represents 1% of language code volume.",
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 6: Streak — Full Year Graph + Longest Streak Lighting Up Day by Day (1280 x 320)
// ---------------------------------------------------------------------------
function computeStreaks(weeks) {
  const allDays = weeks.flat().sort((a, b) => a.date.localeCompare(b.date));
  if (!allDays.length) {
    return {
      allDays: [],
      longest: { count: 0, start: "", end: "", dates: [] },
      current: { count: 0, start: "", end: "" }
    };
  }

  let best = [];
  let curRun = [];
  for (const d of allDays) {
    if (d.count > 0) {
      curRun.push(d.date);
      if (curRun.length >= best.length) {
        best = [...curRun];
      }
    } else {
      curRun = [];
    }
  }

  // Current streak trailing at end of calendar (allows today to be 0 if yesterday was active)
  const curDates = [];
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].count > 0) {
      curDates.unshift(allDays[i].date);
    } else if (i === allDays.length - 1) {
      continue;
    } else {
      break;
    }
  }

  return {
    allDays,
    longest: {
      count: best.length,
      start: best[0] || allDays[0].date,
      end: best[best.length - 1] || allDays[allDays.length - 1].date,
      dates: best
    },
    current: {
      count: curDates.length,
      start: curDates[0] || allDays[allDays.length - 1].date,
      end: curDates[curDates.length - 1] || allDays[allDays.length - 1].date
    }
  };
}

async function renderStreakCard(ghData, mode, pal, fonts) {
  const W = 1280;
  const H = 320;
  const isDark = mode === "dark";
  const weeks = (ghData.weeks || []).slice(-53);
  const { allDays, longest, current } = computeStreaks(weeks);
  const streakIndexMap = new Map(longest.dates.map((dtStr, i) => [dtStr, i]));

  const gx0 = 68;
  const gy0 = 104;
  const cell = 11.8;
  const gap = 3.0;
  const pitch = cell + gap; // 53 * 14.8 = 784.4

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabels = [];
  let prevMonth = -1;
  let lastLabelX = -100;

  const yearCells = [];
  const streakGlowCells = [];

  weeks.forEach((wk, wi) => {
    const cx = gx0 + wi * pitch;
    if (wk.length > 0) {
      const mNum = Number(wk[0].date.slice(5, 7)) - 1;
      if (mNum !== prevMonth) {
        prevMonth = mNum;
        if (cx - lastLabelX >= 30) {
          monthLabels.push(
            `<text x="${cx.toFixed(1)}" y="${gy0 - 10}" class="jb" font-size="10.5" fill="${pal.secondaryText}">${monthNames[mNum]}</text>`
          );
          lastLabelX = cx;
        }
      }
    }

    const colWave = Math.min(17, Math.floor((wi / Math.max(1, weeks.length - 1)) * 18));
    wk.forEach((d, di) => {
      // Align first partial week to bottom (Saturday) if < 7 days
      const rowIdx = wi === 0 && wk.length < 7 ? 7 - wk.length + di : di;
      const cy = gy0 + rowIdx * pitch;
      const lvl = Math.min(4, Math.max(0, d.level || 0));

      yearCells.push(
        `<rect class="yc${colWave}" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cell}" height="${cell}" rx="2.6" fill="${pal.squares[lvl]}"/>`
      );

      if (streakIndexMap.has(d.date)) {
        const sIdx = streakIndexMap.get(d.date);
        const sBucket = Math.min(23, Math.floor((sIdx / Math.max(1, longest.count - 1)) * 24));
        const ringColor = isDark ? "#FFFFFF" : "#071A26";
        streakGlowCells.push(
          `<g class="sk${sBucket}">` +
            `<rect x="${(cx - 1).toFixed(1)}" y="${(cy - 1).toFixed(1)}" width="${(cell + 2).toFixed(1)}" height="${(cell + 2).toFixed(1)}" rx="3.2" fill="${pal.squares[4]}" stroke="${ringColor}" stroke-width="1.3"/>` +
          `</g>`
        );
      }
    });
  });

  // Keyframes: Year columns ripple in 1.5%..14%, then Longest Streak squares light up one day at a time 16%..36% and hold till 88%!
  const dur = 13.6;
  const yearCss = buildRippleCss({
    prefix: "yc",
    steps: 18,
    duration: dur,
    buildStart: 1.5,
    buildSpan: 12.0,
    popDur: 3.5,
    clearStart: 89.0,
    clearSpan: 5.0,
    mode: "fade"
  });

  const streakSteps = Math.max(1, Math.min(24, longest.count || 1));
  const streakRules = [];
  for (let i = 0; i < 24; i++) {
    const frac = streakSteps > 1 ? Math.min(1, i / (streakSteps - 1)) : 0;
    const t0 = (16.5 + frac * 18.0).toFixed(2);
    const tPeak = (Number(t0) + 2.2).toFixed(2);
    const t1 = (Number(t0) + 4.0).toFixed(2);
    streakRules.push(`
    .sk${i} { transform-box: fill-box; transform-origin: center; animation: skKf${i} ${dur}s ease-out infinite; }
    @keyframes skKf${i} {
      0%, ${t0}% { opacity: 0; transform: scale(0.4); }
      ${tPeak}% { opacity: 1; transform: scale(1.22); }
      ${t1}%, 88.5% { opacity: 1; transform: scale(1); }
      93.5%, 100% { opacity: 0; transform: scale(0.5); }
    }`);
  }

  // Right-side 3 stat cards beside the calendar (x = 878..1244)
  const firstDate = allDays[0]?.date || "";
  const lastDate = allDays[allDays.length - 1]?.date || "";
  const curSub =
    current.count > 0
      ? `${formatDateShort(current.start)} – ${formatDateShort(current.end)}`
      : `As of ${formatDateShort(lastDate)}`;
  const longSub =
    longest.count > 0
      ? `${formatDateShort(longest.start)} – ${formatDateShort(longest.end)}`
      : "No streak recorded";

  const sidePanels = [
    {
      label: "TOTAL CONTRIBUTIONS",
      val: `${ghData.totalContributions || 0}`,
      dates: `${formatDateShort(firstDate)} – ${formatDateShort(lastDate)}`,
      highlight: false
    },
    {
      label: "CURRENT STREAK",
      val: `${current.count} ${current.count === 1 ? "day" : "days"}`,
      dates: curSub,
      highlight: false
    },
    {
      label: "LONGEST STREAK",
      val: `${longest.count} ${longest.count === 1 ? "day" : "days"}`,
      dates: longSub,
      highlight: true
    }
  ];

  const sideSvg = sidePanels
    .map((p, idx) => {
      const py = 66 + idx * 78;
      const strokeCol = p.highlight ? pal.squares[4] : pal.border;
      const strokeW = p.highlight ? "1.8" : "1.2";
      return `
      <g>
        <rect x="878" y="${py}" width="366" height="68" rx="9" fill="${pal.squares[0]}" fill-opacity="${isDark ? "0.6" : "0.5"}" stroke="${strokeCol}" stroke-width="${strokeW}"/>
        <rect x="892" y="${py + 13}" width="8" height="8" rx="2" fill="${p.highlight ? pal.squares[4] : pal.squares[3]}"/>
        <text x="908" y="${py + 21}" class="jb" font-size="10.5" font-weight="700" fill="${pal.secondaryText}">${esc(p.label)}</text>
        <text x="892" y="${py + 44}" class="jb" font-size="18" font-weight="700" fill="${p.highlight ? pal.squares[isDark ? 4 : 3] : pal.text}">${esc(p.val)}</text>
        <text x="892" y="${py + 59}" class="jb" font-size="10.5" fill="${pal.secondaryText}">${esc(p.dates)}</text>
      </g>`;
    })
    .join("\n");

  // Legend below calendar
  const legendSquares = [0, 1, 2, 3, 4]
    .map(
      (l, i) =>
        `<rect x="${692 + i * 16}" y="242" width="12" height="12" rx="2.5" fill="${pal.squares[l]}"/>`
    )
    .join("");

  const body = `
  ${drawCardBase(W, H, pal, { sampleData: ghData.isSample })}
  ${drawSectionSquareIcon(34, 24, pal)}
  <text x="62" y="38" class="jb" font-size="14" font-weight="700" fill="${pal.text}">YEAR CONTRIBUTIONS &amp; LONGEST STREAK</text>

  <!-- Weekday Labels & Month Labels -->
  <text x="34" y="${gy0 + pitch * 1 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Mon</text>
  <text x="34" y="${gy0 + pitch * 3 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Wed</text>
  <text x="34" y="${gy0 + pitch * 5 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Fri</text>
  ${monthLabels.join("\n  ")}

  <!-- 53-Week Square Graph + Day-by-Day Streak Illumination -->
  <g>${yearCells.join("")}</g>
  <g>${streakGlowCells.join("")}</g>

  <text x="68" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">Framed squares trace longest streak day by day</text>
  <text x="652" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">Less</text>
  ${legendSquares}
  <text x="778" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">More</text>

  <!-- Totals & Streak Panels -->
  ${sideSvg}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `Contribution Streak — ${ghData.totalContributions} total, ${longest.count}-day longest streak`,
    desc: `Full year GitHub contribution graph with ${longest.count}-day longest streak (${longSub}) and ${current.count}-day current streak.`,
    css: yearCss + streakRules.join(""),
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 7A: Projects Heading Card (1280 x 76)
// ---------------------------------------------------------------------------
async function renderProjectsHeadingCard(config, mode, pal, fonts) {
  const W = 1280;
  const H = 76;
  const count = (config.projects || []).length;

  // Decorative trailing bar of squares on the right
  const barSquares = Array.from({ length: 28 }, (_, i) => {
    const shade = (i % 4) + 1;
    return `<rect class="ph${i % 14}" x="${720 + i * 18}" y="31" width="13" height="13" rx="3" fill="${pal.squares[shade]}"/>`;
  }).join("");

  const css = buildRippleCss({
    prefix: "ph",
    steps: 14,
    duration: 11.4,
    buildStart: 2.0,
    buildSpan: 18.0,
    popDur: 4.0,
    clearStart: 88.0,
    clearSpan: 5.0,
    mode: "pop"
  });

  const body = `
  ${drawCardBase(W, H, pal)}
  ${drawSectionSquareIcon(36, 29, pal)}
  <text x="66" y="43" class="jb" font-size="15" font-weight="700" fill="${pal.text}">FEATURED PROJECTS (${count})</text>
  <text x="315" y="43" class="jb" font-size="12.5" fill="${pal.secondaryText}">Click any card to inspect the repository</text>
  <g>${barSquares}</g>
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: "Featured Projects",
    desc: "Section heading for featured GitHub repositories.",
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 7B: Individual Half-Width Project Card (630 x 224)
// ---------------------------------------------------------------------------
async function renderProjectCard(proj, idx, mode, pal, fonts) {
  const W = 630;
  const H = 224;
  const isDark = mode === "dark";

  const lines = wrapText(proj.description || "", 54).slice(0, 2);
  const descSvg = lines
    .map(
      (ln, i) =>
        `<text x="34" y="${108 + i * 23}" class="jb pj${2 + i}" font-size="13" fill="${pal.secondaryText}">${esc(ln)}</text>`
    )
    .join("\n  ");

  // Top-right 3x3 decorative square cluster unique to card index
  const patternSeed = seededRand((idx + 1) * 7919);
  const stampSquares = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const lv = Math.floor(patternSeed() * 4) + 1;
      stampSquares.push(
        `<rect class="pj${r + c}" x="${W - 72 + c * 13}" y="${26 + r * 13}" width="10" height="10" rx="2.2" fill="${pal.squares[lv]}"/>`
      );
    }
  }

  // Tags on bottom-right
  const tags = (proj.tags || []).slice(0, 3);
  let curRight = W - 34;
  const tagsSvg = [];
  for (let ti = tags.length - 1; ti >= 0; ti--) {
    const tg = tags[ti];
    const tw = Math.max(58, tg.length * 8.4 + 20);
    const tx = curRight - tw;
    tagsSvg.unshift(
      `<g class="pj${5 + ti}">` +
        `<rect x="${tx.toFixed(1)}" y="168" width="${tw.toFixed(1)}" height="26" rx="5" fill="${pal.squares[0]}" stroke="${pal.border}" stroke-width="1.1"/>` +
        `<text x="${(tx + tw / 2).toFixed(1)}" y="185" text-anchor="middle" class="jb" font-size="11.5" font-weight="700" fill="${pal.squares[isDark ? 4 : 3]}">${esc(tg)}</text>` +
      `</g>`
    );
    curRight = tx - 8;
  }

  const css = buildRippleCss({
    prefix: "pj",
    steps: 8,
    duration: 12.0 + idx * 0.4,
    buildStart: 2.0,
    buildSpan: 15.0,
    popDur: 4.5,
    clearStart: 88.5,
    clearSpan: 5.0,
    mode: "pop"
  });

  // Repo pixel glyph (2x2 square cluster) + Name
  const titleText = proj.name.length > 34 ? proj.name.slice(0, 33) + "…" : proj.name;

  const body = `
  ${drawCardBase(W, H, pal)}
  <g class="pj0">
    ${drawSectionSquareIcon(34, 32, pal)}
    <text x="64" y="48" class="jb" font-size="18" font-weight="700" fill="${pal.text}">${esc(titleText)}</text>
  </g>
  <g>${stampSquares.join("")}</g>
  <line x1="34" y1="74" x2="${W - 34}" y2="74" stroke="${pal.border}" stroke-width="1.2"/>

  ${descSvg}

  <!-- Square Language Dot + Main Language -->
  <g class="pj4">
    <rect x="34" y="174" width="14" height="14" rx="3.2" fill="${pal.squares[3]}"/>
    <text x="56" y="186" class="jb" font-size="13" font-weight="700" fill="${pal.text}">${esc(proj.language)}</text>
  </g>

  ${tagsSvg.join("\n  ")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `${proj.name} (${proj.language})`,
    desc: `${proj.description} Tags: ${tags.join(", ")}.`,
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 8: Link Button Card (290 x 84)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, idx, mode, pal, fonts) {
  const W = 290;
  const H = 84;
  const isDark = mode === "dark";
  const iconCol = isDark ? pal.squares[4] : pal.squares[3];

  const css = buildRippleCss({
    prefix: "lk",
    steps: 5,
    duration: 11.6 + idx * 0.3,
    buildStart: 2.0,
    buildSpan: 12.0,
    popDur: 4.5,
    clearStart: 89.0,
    clearSpan: 4.5,
    mode: "pop"
  });

  // Pixel chevron arrow on right made of 3 tiny squares
  const chev = [
    [0, 0],
    [1, 1],
    [0, 2]
  ]
    .map(
      ([cx, cy]) =>
        `<rect x="${W - 34 + cx * 6}" y="${33 + cy * 6}" width="4.8" height="4.8" rx="1.2" fill="${pal.squares[3]}"/>`
    )
    .join("");

  const body = `
  ${drawCardBase(W, H, pal)}
  <g class="lk0">
    <rect x="20" y="18" width="48" height="48" rx="9" fill="${pal.squares[0]}" stroke="${pal.border}" stroke-width="1.2"/>
    ${renderIcon24(link.icon || link.label, 32, 30, 24, iconCol)}
  </g>
  <text x="84" y="48" class="jb lk2" font-size="16" font-weight="700" fill="${pal.text}">${esc(link.label)}</text>
  <g class="lk4">${chev}</g>
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `${link.label}`,
    desc: `Link button for ${link.label}: ${link.url}`,
    css,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 9: Footer — "git push origin main" -> Square Bar -> "Everything up-to-date" (1280 x 116)
// ---------------------------------------------------------------------------
async function renderFooterCard(mode, pal, fonts) {
  const W = 1280;
  const H = 116;
  const isDark = mode === "dark";
  const barCount = 30;
  const sq = 16;
  const gap = 5;
  const bx0 = 330;
  const by0 = 50;
  const dur = 11.8;

  const emptyTrack = [];
  const filledTrack = [];
  const barRules = [];

  for (let i = 0; i < barCount; i++) {
    const x = bx0 + i * (sq + gap);
    emptyTrack.push(
      `<rect x="${x}" y="${by0}" width="${sq}" height="${sq}" rx="3.5" fill="${pal.squares[0]}"/>`
    );

    const shade = i >= barCount - 4 ? 4 : 3;
    filledTrack.push(
      `<rect class="fb${i}" x="${x}" y="${by0}" width="${sq}" height="${sq}" rx="3.5" fill="${pal.squares[shade]}"/>`
    );

    const t0 = (4.0 + (i / (barCount - 1)) * 28.0).toFixed(2); // fills 4%..32%
    const tPeak = (Number(t0) + 2.0).toFixed(2);
    const t1 = (Number(t0) + 3.6).toFixed(2);
    barRules.push(`
    .fb${i} { transform-box: fill-box; transform-origin: center; animation: fbKf${i} ${dur}s ease-out infinite; }
    @keyframes fbKf${i} {
      0%, ${t0}% { opacity: 0; transform: scale(0.3); }
      ${tPeak}% { opacity: 1; transform: scale(1.12); }
      ${t1}%, 88.5% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.4); }
    }`);
  }

  // "Everything up-to-date" pops in right when the 22nd square finishes filling (~35%)
  const doneRule = `
    .fdone { transform-box: fill-box; transform-origin: center; animation: fdoneKf ${dur}s ease-out infinite; }
    @keyframes fdoneKf {
      0%, 34.5% { opacity: 0; transform: translateY(4px); }
      38.5%, 88.5% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(-4px); }
    }`;

  const body = `
  ${drawCardBase(W, H, pal)}
  <rect x="36" y="51" width="14" height="14" rx="3" fill="${pal.squares[3]}"/>
  <text x="60" y="63" class="jb" font-size="14.5" font-weight="700" fill="${pal.text}">$ git push origin main</text>

  <!-- 22-Square Progress Bar -->
  <g>${emptyTrack.join("")}</g>
  <g>${filledTrack.join("")}</g>

  <!-- Completion Status -->
  <g class="fdone">
    <rect x="988" y="45" width="254" height="26" rx="6" fill="${pal.squares[0]}" stroke="${pal.squares[3]}" stroke-width="1.2"/>
    <rect x="1002" y="53" width="10" height="10" rx="2.2" fill="${pal.squares[4]}"/>
    <text x="1022" y="63" class="jb" font-size="13.5" font-weight="700" fill="${pal.squares[isDark ? 4 : 3]}">Everything up-to-date</text>
  </g>
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: "git push origin main — Everything up-to-date",
    desc: "Animated square progress bar completing git push origin main with Everything up-to-date.",
    css: barRules.join("") + doneRule,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// README.md Writer (<picture> Light/Dark Switching, 100% / 49% / 23% Widths)
// ---------------------------------------------------------------------------
function pictureTag(cardBaseName, alt, widthPct) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${cardBaseName}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./profile/cards/${cardBaseName}-light.svg" />
  <img alt="${esc(alt)}" src="./profile/cards/${cardBaseName}-light.svg" width="${widthPct}" />
</picture>`;
}

function buildReadme(config) {
  const projects = (config.projects || []).slice(0, 4);
  const links = config.links || [];

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, offset) => {
      const idx = i + offset + 1;
      const pic = pictureTag(
        `project-${idx}`,
        `${p.name} (${p.language}) — ${p.description}`,
        "49%"
      );
      return `  <a href="${esc(p.link)}">\n    ${pic.replaceAll("\n", "\n    ")}\n  </a>`;
    });
    projectRows.push(`<p align="center">\n${pair.join("\n")}\n</p>`);
  }

  const linkButtons = links
    .map((lk, i) => {
      const pic = pictureTag(`link-${i + 1}`, `${lk.label} — ${lk.url}`, "23%");
      return `  <a href="${esc(lk.url)}">\n    ${pic.replaceAll("\n", "\n    ")}\n  </a>`;
    })
    .join("\n");

  return [
    `<p align="center">\n  ${pictureTag("header", `${config.fullName || config.shortName} — ${config.role} (${config.location})`, "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("about", `About ${config.shortName} — git log commit history`, "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("stack", `Tech Stack — ${(config.stack || []).join(", ")}`, "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("stats", "GitHub Stats — Commits, PRs, Stars, and Repositories", "49%").replaceAll("\n", "\n  ")}\n  ${pictureTag("languages", "Top Languages — 10x10 Percentage Square Grid", "49%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("streak", "GitHub Contribution Graph and Longest Streak", "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("projects-heading", "Featured Projects", "100%").replaceAll("\n", "\n  ")}\n</p>`,
    ...projectRows,
    `<p align="center">\n${linkButtons}\n</p>`,
    `<p align="center">\n  ${pictureTag("footer", "git push origin main — Everything up-to-date", "100%").replaceAll("\n", "\n  ")}\n</p>`,
    ""
  ].join("\n\n");
}

// ---------------------------------------------------------------------------
// Main Orchestrator
// ---------------------------------------------------------------------------
async function main() {
  const config = JSON.parse((await fs.readFile(CONFIG_PATH, "utf8")).replace(/^\uFEFF/, ""));
  const [regularBuf, boldBuf] = await Promise.all([
    fs.readFile(path.join(FONTS_DIR, "JetBrainsMono-Regular.ttf")),
    fs.readFile(path.join(FONTS_DIR, "JetBrainsMono-Bold.ttf"))
  ]);
  const fonts = { regularBuf, boldBuf };

  const portraitGrid = await loadPortraitGrid40(config.photo || "profile/photo.jpg");
  const ghData = await loadGithubData(config.username);

  await fs.mkdir(CARDS_DIR, { recursive: true });
  // Remove stale cards if link/project count changed
  for (const existing of await fs.readdir(CARDS_DIR)) {
    if (existing.endsWith(".svg")) {
      await fs.unlink(path.join(CARDS_DIR, existing));
    }
  }

  let written = 0;
  for (const mode of ["light", "dark"]) {
    const pal = config.colours[mode];

    const jobs = [
      ["header", renderHeaderCard(config, portraitGrid, mode, pal, fonts)],
      ["about", renderAboutCard(config, mode, pal, fonts)],
      ["stack", renderStackCard(config, mode, pal, fonts)],
      ["stats", renderStatsCard(ghData, mode, pal, fonts)],
      ["languages", renderLanguagesCard(ghData, mode, pal, fonts)],
      ["streak", renderStreakCard(ghData, mode, pal, fonts)],
      ["projects-heading", renderProjectsHeadingCard(config, mode, pal, fonts)],
      ["footer", renderFooterCard(mode, pal, fonts)]
    ];

    (config.projects || []).slice(0, 4).forEach((proj, i) => {
      jobs.push([`project-${i + 1}`, renderProjectCard(proj, i, mode, pal, fonts)]);
    });

    (config.links || []).forEach((lk, i) => {
      jobs.push([`link-${i + 1}`, renderLinkCard(lk, i, mode, pal, fonts)]);
    });

    const results = await Promise.all(
      jobs.map(async ([name, promise]) => [name, await promise])
    );

    for (const [name, svg] of results) {
      await fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, "utf8");
      written++;
    }
  }

  await fs.writeFile(README_PATH, buildReadme(config), "utf8");
  console.log(
    `[profile/render] Rendered ${written} animated SVG cards (${ghData.isSample ? "sample data mode" : "live GitHub data mode"}) into profile/cards/ and updated README.md.`
  );
}

main().catch((err) => {
  console.error("[profile/render] Error:", err);
  process.exit(1);
});
