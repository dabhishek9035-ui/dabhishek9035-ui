import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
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

async function finalizeSvg({ width, height, title, desc, body, regularBuf, boldBuf }) {
  const fontCss = await getEmbeddedFontCss(regularBuf, boldBuf, body);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <desc>${esc(desc)}</desc>
  <style>${fontCss}
    .jb { font-family: 'JBMono', monospace; }
  </style>
${body}
</svg>\n`;
}

// ---------------------------------------------------------------------------
// Card Chrome Helpers
// ---------------------------------------------------------------------------
function drawCardBase(width, height, pal, { sampleData = false } = {}) {
  const parts = [
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${pal.card}" stroke="${pal.border}" stroke-width="2"/>`
  ];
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
      `<g>`,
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
  github: "siGithub",
  instagram: "siInstagram"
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
    linePaths = `
      <rect x="3" y="3" width="18" height="18" rx="3.5" fill="none" stroke="${color}" stroke-width="2"/>
      <polyline points="8,9 11.5,12 8,15" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="13.5" y1="15" x2="16.5" y2="15" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
  }

  return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale})">${linePaths}</g>`;
}

// ---------------------------------------------------------------------------
// Sample Data Fallback (used ONLY when profile/data/github.json is absent)
// ---------------------------------------------------------------------------
function buildSampleGithubData(username) {
  const rand = seededRand(20261227);
  const weeks = [];
  const end = new Date(Date.UTC(2026, 11, 27));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (52 * 7 + end.getUTCDay()));

  let cur = new Date(start);
  let total = 0;
  for (let w = 0; w < 53; w++) {
    const wk = [];
    for (let d = 0; d < 7; d++) {
      if (cur > end) break;
      const iso = cur.toISOString().slice(0, 10);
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
    repos: 28,
    commits: 212,
    pullRequests: 8,
    totalContributions: total,
    weeks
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
// CARD 1: Header (1280 x 314) — Static Pixel Name on Contribution Grid
// ---------------------------------------------------------------------------
async function renderHeaderCard(config, mode, pal, fonts) {
  const W = 1280;
  const H = 314;

  const rawName = String(config.shortName || "ABHISHEK")
    .toUpperCase()
    .slice(0, 8);
  const chars = [...rawName];
  const gCols = 63;
  const gRows = 11;
  const wordCols = chars.length * 5 + Math.max(0, chars.length - 1);
  const startCol = Math.max(1, Math.floor((gCols - wordCols) / 2));
  const startRow = 2;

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

  const nCell = 15.0;
  const nGap = 3.8;
  const nPitch = nCell + nGap;
  const nx0 = 49.7;
  const ny0 = 34;

  const baseNameGrid = [];
  for (let r = 0; r < gRows; r++) {
    for (let c = 0; c < gCols; c++) {
      const x = (nx0 + c * nPitch).toFixed(1);
      const y = (ny0 + r * nPitch).toFixed(1);
      const isLetter = nameMask[r][c] === 1;
      const baseFill = isLetter ? pal.squares[4] : pal.squares[0];
      baseNameGrid.push(
        `<rect x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="3.2" fill="${baseFill}"/>`
      );
    }
  }

  const divSquares = Array.from({ length: 16 }, (_, i) => {
    const shadeIdx = 4 - Math.min(3, Math.floor(i / 4));
    return `<rect x="${50 + i * 12}" y="250" width="8" height="8" rx="2" fill="${pal.squares[shadeIdx]}"/>`;
  }).join("");

  const roleText =
    String(config.role || "").length > 74
      ? String(config.role).slice(0, 73) + "…"
      : String(config.role || "");
  const metaText = `${config.location}  ·  @${config.username}`;
  const metaY = 284;
  const pinOriginX = Math.round(1230 - metaText.length * 8.65 - 26);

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
        `<rect x="${pinOriginX + px * 4}" y="${metaY - 15 + py * 4}" width="3.2" height="3.2" rx="0.8" fill="${pal.squares[3]}"/>`
    )
    .join("");

  const body = `
  ${drawCardBase(W, H, pal)}
  <!-- 5x7 Pixel Name on Full-Width Contribution Grid -->
  <g>${baseNameGrid.join("")}</g>

  <!-- Pixel Divider, Role & Location -->
  <g>${divSquares}</g>
  <text x="50" y="${metaY}" class="jb" font-size="16" font-weight="700" fill="${pal.text}">${esc(roleText)}</text>
  <g>${pinRects}</g>
  <text x="1230" y="${metaY}" text-anchor="end" class="jb" font-size="14.5" font-weight="400" fill="${pal.secondaryText}">${esc(metaText)}</text>`;

  return finalizeSvg({
    width: W,
    height: H,
    title: `${config.fullName || config.shortName} — ${config.role}`,
    desc: `Square-grid header displaying ${rawName} on a contribution graph in ${config.location}.`,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 2: Stats — Full Width (1280 x 304) Static Log-Scale Block Towers
// ---------------------------------------------------------------------------
async function renderStatsCard(ghData, mode, pal, fonts) {
  const W = 1280;
  const H = 304;
  const stats = [
    { label: "COMMITS", value: ghData.commits || 0 },
    { label: "PRS", value: ghData.pullRequests || 0 },
    { label: "REPOS", value: ghData.repos || 0 }
  ];

  const maxVal = Math.max(10, ...stats.map((s) => s.value));
  const maxRows = 9;
  const colsPerTower = 10;
  const bSize = 14;
  const bGap = 4;
  const bPitch = bSize + bGap; // 18px per row; 10 cols wide -> 176px wide tower
  const baseY = 250;
  const slotW = (W - 140) / stats.length;

  const towersSvg = [];
  stats.forEach((st, tIdx) => {
    const centerX = 70 + tIdx * slotW + slotW / 2;
    const towerW = colsPerTower * bSize + (colsPerTower - 1) * bGap;
    const tx0 = centerX - towerW / 2;

    let rows = 1;
    if (st.value > 0) {
      const ratio = Math.log10(st.value + 1) / Math.log10(maxVal + 1);
      rows = Math.max(2, Math.min(maxRows, Math.round(2 + (maxRows - 2) * ratio)));
    }

    // Background ghost guide slots
    for (let r = 0; r < maxRows; r++) {
      const by = baseY - (r + 1) * bPitch;
      for (let c = 0; c < colsPerTower; c++) {
        towersSvg.push(
          `<rect x="${(tx0 + c * bPitch).toFixed(1)}" y="${by.toFixed(1)}" width="${bSize}" height="${bSize}" rx="3" fill="${pal.squares[0]}" fill-opacity="0.45"/>`
        );
      }
    }

    // Filled block rows
    for (let r = 0; r < rows; r++) {
      const by = baseY - (r + 1) * bPitch;
      const shadeIdx =
        st.value === 0
          ? 1
          : Math.min(4, 2 + Math.floor((r / Math.max(1, rows - 1)) * 2.4));
      for (let c = 0; c < colsPerTower; c++) {
        towersSvg.push(
          `<rect x="${(tx0 + c * bPitch).toFixed(1)}" y="${by.toFixed(1)}" width="${bSize}" height="${bSize}" rx="3" fill="${pal.squares[shadeIdx]}"/>`
        );
      }
    }

    const topY = baseY - rows * bPitch - 11;
    towersSvg.push(
      `<text class="jb" x="${centerX.toFixed(1)}" y="${topY.toFixed(1)}" text-anchor="middle" font-size="16" font-weight="700" fill="${pal.text}">${esc(st.value)}</text>`,
      `<text class="jb" x="${centerX.toFixed(1)}" y="${baseY + 26}" text-anchor="middle" font-size="12" font-weight="700" fill="${pal.secondaryText}">${esc(st.label)}</text>`
    );
  });

  const body = `
  ${drawCardBase(W, H, pal, { sampleData: ghData.isSample })}
  ${drawSectionSquareIcon(34, 24, pal)}
  <text x="62" y="38" class="jb" font-size="14" font-weight="700" fill="${pal.text}">GITHUB STATS · LOG-SCALE TOWERS</text>
  <line x1="34" y1="${baseY + 2}" x2="${W - 34}" y2="${baseY + 2}" stroke="${pal.border}" stroke-width="1.5"/>
  ${towersSvg.join("\n  ")}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `GitHub Stats — ${stats.map((s) => `${s.label}: ${s.value}`).join(", ")}`,
    desc: "Stacked square block towers showing GitHub commits, PRs, and repositories on a logarithmic scale.",
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 3: Streak — Static Full Year Graph & Longest Streak (1280 x 320)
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
  const streakDates = new Set(longest.dates);

  const gx0 = 68;
  const gy0 = 104;
  const cell = 11.8;
  const gap = 3.0;
  const pitch = cell + gap;

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabels = [];
  let prevMonth = -1;
  let lastLabelX = -100;

  const yearCells = [];
  const streakHighlightCells = [];
  const ringColor = isDark ? "#FFFFFF" : "#071A26";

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

    wk.forEach((d, di) => {
      const rowIdx = wi === 0 && wk.length < 7 ? 7 - wk.length + di : di;
      const cy = gy0 + rowIdx * pitch;
      const lvl = Math.min(4, Math.max(0, d.level || 0));

      yearCells.push(
        `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cell}" height="${cell}" rx="2.6" fill="${pal.squares[lvl]}"/>`
      );

      if (streakDates.has(d.date)) {
        streakHighlightCells.push(
          `<rect x="${(cx - 1).toFixed(1)}" y="${(cy - 1).toFixed(1)}" width="${(cell + 2).toFixed(1)}" height="${(cell + 2).toFixed(1)}" rx="3.2" fill="${pal.squares[4]}" stroke="${ringColor}" stroke-width="1.3"/>`
        );
      }
    });
  });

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

  <text x="34" y="${gy0 + pitch * 1 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Mon</text>
  <text x="34" y="${gy0 + pitch * 3 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Wed</text>
  <text x="34" y="${gy0 + pitch * 5 + 9.5}" class="jb" font-size="10" fill="${pal.secondaryText}">Fri</text>
  ${monthLabels.join("\n  ")}

  <g>${yearCells.join("")}</g>
  <g>${streakHighlightCells.join("")}</g>

  <text x="68" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">Framed squares mark longest streak</text>
  <text x="652" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">Less</text>
  ${legendSquares}
  <text x="778" y="252" class="jb" font-size="10.5" fill="${pal.secondaryText}">More</text>

  ${sideSvg}
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `Contribution Streak — ${ghData.totalContributions} total, ${longest.count}-day longest streak`,
    desc: `Full year GitHub contribution graph with ${longest.count}-day longest streak (${longSub}) and ${current.count}-day current streak.`,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 4: Static Link Button Card (290 x 84)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, mode, pal, fonts) {
  const W = 290;
  const H = 84;
  const isDark = mode === "dark";
  const iconCol = isDark ? pal.squares[4] : pal.squares[3];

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
  <g>
    <rect x="20" y="18" width="48" height="48" rx="9" fill="${pal.squares[0]}" stroke="${pal.border}" stroke-width="1.2"/>
    ${renderIcon24(link.icon || link.label, 32, 30, 24, iconCol)}
  </g>
  <text x="84" y="48" class="jb" font-size="16" font-weight="700" fill="${pal.text}">${esc(link.label)}</text>
  <g>${chev}</g>
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: `${link.label}`,
    desc: `Link button for ${link.label}: ${link.url}`,
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// CARD 5: Static Footer Card (1280 x 116)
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

  const filledTrack = [];
  for (let i = 0; i < barCount; i++) {
    const x = bx0 + i * (sq + gap);
    const shade = i >= barCount - 4 ? 4 : 3;
    filledTrack.push(
      `<rect x="${x}" y="${by0}" width="${sq}" height="${sq}" rx="3.5" fill="${pal.squares[shade]}"/>`
    );
  }

  const body = `
  ${drawCardBase(W, H, pal)}
  <rect x="36" y="51" width="14" height="14" rx="3" fill="${pal.squares[3]}"/>
  <text x="60" y="63" class="jb" font-size="14.5" font-weight="700" fill="${pal.text}">$ git push origin main</text>

  <g>${filledTrack.join("")}</g>

  <g>
    <rect x="988" y="45" width="254" height="26" rx="6" fill="${pal.squares[0]}" stroke="${pal.squares[3]}" stroke-width="1.2"/>
    <rect x="1002" y="53" width="10" height="10" rx="2.2" fill="${pal.squares[4]}"/>
    <text x="1022" y="63" class="jb" font-size="13.5" font-weight="700" fill="${pal.squares[isDark ? 4 : 3]}">Everything up-to-date</text>
  </g>
  `;

  return finalizeSvg({
    width: W,
    height: H,
    title: "git push origin main — Everything up-to-date",
    desc: "Static square progress bar for git push origin main — Everything up-to-date.",
    body,
    ...fonts
  });
}

// ---------------------------------------------------------------------------
// README.md Writer (<picture> Light/Dark Switching, 100% & 23% Widths)
// ---------------------------------------------------------------------------
function pictureTag(cardBaseName, alt, widthPct) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${cardBaseName}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./profile/cards/${cardBaseName}-light.svg" />
  <img alt="${esc(alt)}" src="./profile/cards/${cardBaseName}-light.svg" width="${widthPct}" />
</picture>`;
}

function buildReadme(config) {
  const links = config.links || [];

  const linkButtons = links
    .map((lk, i) => {
      const pic = pictureTag(`link-${i + 1}`, `${lk.label} — ${lk.url}`, "23%");
      return `  <a href="${esc(lk.url)}">\n    ${pic.replaceAll("\n", "\n    ")}\n  </a>`;
    })
    .join("\n");

  return [
    `<p align="center">\n  ${pictureTag("header", `${config.fullName || config.shortName} — ${config.role} (${config.location})`, "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("stats", "GitHub Stats — Commits, PRs, and Repositories", "100%").replaceAll("\n", "\n  ")}\n</p>`,
    `<p align="center">\n  ${pictureTag("streak", "GitHub Contribution Graph and Longest Streak", "100%").replaceAll("\n", "\n  ")}\n</p>`,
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

  const ghData = await loadGithubData(config.username);

  await fs.mkdir(CARDS_DIR, { recursive: true });
  for (const existing of await fs.readdir(CARDS_DIR)) {
    if (existing.endsWith(".svg")) {
      await fs.unlink(path.join(CARDS_DIR, existing));
    }
  }

  let written = 0;
  for (const mode of ["light", "dark"]) {
    const pal = config.colours[mode];

    const jobs = [
      ["header", renderHeaderCard(config, mode, pal, fonts)],
      ["stats", renderStatsCard(ghData, mode, pal, fonts)],
      ["streak", renderStreakCard(ghData, mode, pal, fonts)],
      ["footer", renderFooterCard(mode, pal, fonts)]
    ];

    (config.links || []).forEach((lk, i) => {
      jobs.push([`link-${i + 1}`, renderLinkCard(lk, mode, pal, fonts)]);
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
    `[profile/render] Rendered ${written} static SVG cards (${ghData.isSample ? "sample data mode" : "live GitHub data mode"}) into profile/cards/ and updated README.md.`
  );
}

main().catch((err) => {
  console.error("[profile/render] Error:", err);
  process.exit(1);
});
