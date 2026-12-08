// Nigro Cup – Fearless draft server
// Bez externích knihoven: stačí Node.js 18+.
// Spuštění: node server.js   (port z proměnné PORT, výchozí 3000)
// Volitelně EDIT_KEY=heslo – pak může měnit draft jen ten, kdo zadá heslo.

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const EDIT_KEY = process.env.EDIT_KEY || "";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const PUBLIC_DIR = path.join(__dirname, "public");

// ---------- data ----------
let state = { series: {}, names: null };
try {
  const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (raw && typeof raw === "object") {
    state.series = raw.series && typeof raw.series === "object" ? raw.series : {};
    state.names = raw.names && typeof raw.names === "object" ? raw.names : null;
  }
} catch (e) { /* první spuštění – žádná data */ }

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA_FILE + ".tmp";
    fs.writeFile(tmp, JSON.stringify(state), (err) => {
      if (err) return console.error("Uložení selhalo:", err.message);
      fs.rename(tmp, DATA_FILE, (e2) => { if (e2) console.error("Uložení selhalo:", e2.message); });
    });
  }, 200);
}

// ---------- live updates (Server-Sent Events) ----------
const clients = new Set();
function broadcast() {
  const msg = "data: " + JSON.stringify(state) + "\n\n";
  for (const res of clients) { try { res.write(msg); } catch (e) { clients.delete(res); } }
}
setInterval(() => { for (const res of clients) { try { res.write(": ping\n\n"); } catch (e) { clients.delete(res); } } }, 25000);

// ---------- helpers ----------
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TEAM_IDS = ["t1", "t2", "t3", "t4"];
const str = (v, max = 60) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max).map((x) => str(x)).filter(Boolean) : []);
const side = (v) => (v === "a" || v === "b" ? v : null);

function cleanSeries(s) {
  if (!s || typeof s !== "object") return null;
  if (!TEAM_IDS.includes(s.a) || !TEAM_IDS.includes(s.b) || s.a === s.b) return null;
  const bo = s.bo === 5 ? 5 : 3;
  const games = (Array.isArray(s.games) ? s.games : []).slice(0, bo).map((g) => ({
    a: list(g && g.a, 5), b: list(g && g.b, 5),
    ba: list(g && g.ba, 5), bb: list(g && g.bb, 5),
    seq: (Array.isArray(g && g.seq) ? g.seq : []).slice(0, 20).map((x) => ({
      k: x && x.k === "ban" ? "ban" : "pick", t: side(x && x.t) || "a", c: x && x.c ? str(x.c) : null,
    })),
    coin: side(g && g.coin), choice: g && (g.choice === "pick" || g.choice === "side") ? g.choice : null, fp: side(g && g.fp), sideBy: side(g && g.sideBy), blue: side(g && g.blue), w: side(g && g.w),
  }));
  if (!games.length) return null;
  return { a: s.a, b: s.b, bo, created: Number(s.created) || Date.now(), games };
}
function cleanNames(n) {
  if (!n || typeof n !== "object") return null;
  const out = {};
  for (const t of TEAM_IDS) out[t] = str(n[t], 40) || null;
  return out;
}

function send(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > 200000) { reject(new Error("too big")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}
const authorized = (req) => !EDIT_KEY || req.headers["x-edit-key"] === EDIT_KEY;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;

  try {
    if (p === "/api/state" && req.method === "GET") return send(res, 200, { ...state, needKey: !!EDIT_KEY });

    if (p === "/api/events" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("data: " + JSON.stringify(state) + "\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }

    if (p === "/api/check" && req.method === "POST") return send(res, authorized(req) ? 200 : 403, { ok: authorized(req) });

    const m = p.match(/^\/api\/series\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!ID_RE.test(id)) return send(res, 400, { error: "bad id" });
      if (!authorized(req)) return send(res, 403, { error: "Špatné heslo pro úpravy." });
      if (req.method === "PUT") {
        const s = cleanSeries(await readBody(req));
        if (!s) return send(res, 400, { error: "bad series" });
        if (!state.series[id] && Object.keys(state.series).length >= 200) return send(res, 400, { error: "too many series" });
        state.series[id] = s; persist(); broadcast(); return send(res, 200, { ok: true });
      }
      if (req.method === "DELETE") { delete state.series[id]; persist(); broadcast(); return send(res, 200, { ok: true }); }
    }

    if (p === "/api/names" && req.method === "PUT") {
      if (!authorized(req)) return send(res, 403, { error: "Špatné heslo pro úpravy." });
      const n = cleanNames(await readBody(req));
      if (!n) return send(res, 400, { error: "bad names" });
      state.names = n; persist(); broadcast(); return send(res, 200, { ok: true });
    }

    if (p.startsWith("/api/")) return send(res, 404, { error: "not found" });

    // static files
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed", "text/plain");
    const rel = p === "/" ? "/index.html" : p;
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, "Forbidden", "text/plain");
    fs.readFile(file, (err, buf) => {
      if (err && rel === "/index.html") {
        // záloha: index.html nahraný omylem vedle server.js místo do složky public
        return fs.readFile(path.join(__dirname, "index.html"), (e2, b2) => {
          if (e2) return send(res, 404, "Not found – v repozitáři chybí public/index.html", "text/plain; charset=utf-8");
          res.writeHead(200, { "Content-Type": MIME[".html"] }); res.end(b2);
        });
      }
      if (err) return send(res, 404, "Not found", "text/plain");
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
      res.end(buf);
    });
  } catch (e) {
    send(res, 400, { error: "bad request" });
  }
});

server.listen(PORT, () => {
  console.log(`Fearless draft běží na http://localhost:${PORT}` + (EDIT_KEY ? " (úpravy chráněné heslem)" : ""));
});
