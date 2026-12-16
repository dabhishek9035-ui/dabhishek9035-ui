import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CARDS_DIR = path.join(__dirname, "cards");
const CONFIG_PATH = path.join(__dirname, "config.json");
const PORT = Number(process.env.PORT || 4173);

function esc(val) {
  return String(val)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildColumnHtml(config, mode) {
  const projects = (config.projects || []).slice(0, 4);
  const links = config.links || [];
  const rows = [];

  const img = (name, alt, w) =>
    `<img class="card-img" data-src="/cards/${name}-${mode}.svg" src="/cards/${name}-${mode}.svg" alt="${esc(alt)}" style="width:${w};" />`;

  rows.push(`<div class="row">${img("header", "Header", "100%")}</div>`);
  rows.push(`<div class="row">${img("about", "About", "100%")}</div>`);
  rows.push(`<div class="row">${img("stack", "Stack", "100%")}</div>`);
  rows.push(
    `<div class="row pair">${img("stats", "Stats", "49%")}${img("languages", "Languages", "49%")}</div>`
  );
  rows.push(`<div class="row">${img("streak", "Streak", "100%")}</div>`);
  rows.push(`<div class="row">${img("projects-heading", "Projects Heading", "100%")}</div>`);

  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects
      .slice(i, i + 2)
      .map((p, off) => `<a class="card-link half" href="${esc(p.link)}" target="_blank" rel="noreferrer">${img(`project-${i + off + 1}`, p.name, "100%")}</a>`)
      .join("");
    rows.push(`<div class="row pair">${pair}</div>`);
  }

  const linkBtns = links
    .map(
      (lk, i) =>
        `<a class="card-link btn" href="${esc(lk.url)}" target="_blank" rel="noreferrer">${img(`link-${i + 1}`, lk.label, "100%")}</a>`
    )
    .join("");
  rows.push(`<div class="row links">${linkBtns}</div>`);
  rows.push(`<div class="row">${img("footer", "Footer", "100%")}</div>`);

  return rows.join("\n");
}

async function buildPreviewHtml(queryMode = "both") {
  const config = JSON.parse((await fs.readFile(CONFIG_PATH, "utf8")).replace(/^\uFEFF/, ""));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile SVG Cards Preview — @${esc(config.username)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace;
      background: #0b131b;
      color: #e2f1f8;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 24px;
      background: rgba(7, 14, 20, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #1a3246;
    }
    .title { font-size: 13px; font-weight: 700; letter-spacing: 0.04em; }
    .controls { display: flex; gap: 8px; flex-wrap: wrap; }
    button {
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      padding: 7px 13px;
      border-radius: 6px;
      border: 1px solid #1e3f58;
      background: #0f2231;
      color: #cbe8f6;
    }
    button.active, button:hover {
      background: #0284c7;
      border-color: #38bdf8;
      color: #ffffff;
    }
    main {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 32px;
      padding: 28px 16px 64px;
    }
    main.side-by-side {
      flex-direction: row;
      flex-wrap: wrap;
      justify-content: center;
      align-items: flex-start;
    }
    .github-frame {
      width: 896px;
      max-width: 100%;
      border-radius: 12px;
      padding: 24px;
      border: 1px solid;
    }
    .github-frame.light {
      background: #ffffff;
      border-color: #d0d7de;
      color: #1f2328;
    }
    .github-frame.dark {
      background: #0d1117;
      border-color: #30363d;
      color: #e6edf3;
    }
    .frame-label {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      font-weight: 700;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid currentColor;
      opacity: 0.72;
    }
    .row {
      margin-bottom: 14px;
      text-align: center;
    }
    .row:last-child { margin-bottom: 0; }
    .row.pair {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .row.links {
      display: flex;
      justify-content: center;
      gap: 12px;
    }
    .card-img { display: block; height: auto; }
    .card-link.half { width: 49%; display: block; }
    .card-link.btn { width: 23%; display: block; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="title">@${esc(config.username)} · GitHub README Width (896px) Live SVG Preview</div>
    <div class="controls">
      <button id="btn-stack" class="${queryMode === "both" ? "active" : ""}" onclick="setView('stack')">Light &amp; Dark (896px Stacked)</button>
      <button id="btn-side" onclick="setView('side')">Side-by-Side</button>
      <button id="btn-dark" class="${queryMode === "dark" ? "active" : ""}" onclick="setView('dark')">Dark Only</button>
      <button id="btn-light" class="${queryMode === "light" ? "active" : ""}" onclick="setView('light')">Light Only</button>
      <button onclick="replay()">↻ Replay Loop</button>
    </div>
  </header>
  <main id="stage">
    <section id="pane-dark" class="github-frame dark ${queryMode === "light" ? "hidden" : ""}">
      <div class="frame-label"><span>GITHUB DARK MODE (#0d1117)</span><span>README Container: 896px</span></div>
      ${buildColumnHtml(config, "dark")}
    </section>
    <section id="pane-light" class="github-frame light ${queryMode === "dark" ? "hidden" : ""}">
      <div class="frame-label"><span>GITHUB LIGHT MODE (#ffffff)</span><span>README Container: 896px</span></div>
      ${buildColumnHtml(config, "light")}
    </section>
  </main>
  <script>
    function setView(v) {
      const stage = document.getElementById('stage');
      const dark = document.getElementById('pane-dark');
      const light = document.getElementById('pane-light');
      document.querySelectorAll('.controls button[id]').forEach(b => b.classList.remove('active'));
      const btn = document.getElementById('btn-' + v);
      if (btn) btn.classList.add('active');
      stage.classList.toggle('side-by-side', v === 'side');
      dark.classList.toggle('hidden', v === 'light');
      light.classList.toggle('hidden', v === 'dark');
    }
    function replay() {
      const t = Date.now();
      document.querySelectorAll('img.card-img').forEach(img => {
        img.src = img.dataset.src + '?t=' + t;
      });
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const mode = url.searchParams.get("mode") || "both";
      const html = await buildPreviewHtml(mode);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(html);
      return;
    }

    if (url.pathname.startsWith("/cards/")) {
      const fname = path.basename(url.pathname);
      const fpath = path.join(CARDS_DIR, fname);
      const data = await fs.readFile(fpath);
      res.writeHead(200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(data);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end(String(err.message || err));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});
