// Nigro Cup – Fearless draft server
// Bez externích knihoven: stačí Node.js 18+.
// Spuštění: node server.js   (port z proměnné PORT, výchozí 3000)
// Volitelně EDIT_KEY=heslo – pak může měnit draft jen ten, kdo zadá heslo.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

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

// ---------- trvalé uložení do GitHub Gistu (Render po uspání maže soubory) ----------
const GH_TOKEN = process.env.GITHUB_TOKEN || "";
const GIST_DESC = "nigro-cup-draft-data";
const GIST_FILE = "nigro-cup-draft.json";
let gistId = process.env.GIST_ID || null;
const gh = (url, opt = {}) => fetch("https://api.github.com" + url, { ...opt, headers: { Authorization: "Bearer " + GH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "nigro-cup-draft", "Content-Type": "application/json", ...(opt.headers || {}) } });
async function gistLoad() {
  if (!GH_TOKEN) { console.log("GITHUB_TOKEN není nastavený – data se ukládají jen do souboru a po uspání serveru zmizí."); return; }
  try {
    if (!gistId) {
      for (let page = 1; page <= 5 && !gistId; page++) {
        const r = await gh(`/gists?per_page=100&page=${page}`); if (!r.ok) throw new Error("GitHub " + r.status);
        const list = await r.json(); if (!list.length) break;
        const g = list.find((x) => x.description === GIST_DESC); if (g) gistId = g.id;
      }
    }
    if (!gistId) {
      const r = await gh("/gists", { method: "POST", body: JSON.stringify({ description: GIST_DESC, public: false, files: { [GIST_FILE]: { content: JSON.stringify(state) } } }) });
      if (!r.ok) throw new Error("GitHub " + r.status); gistId = (await r.json()).id;
      console.log("Vytvořen gist pro data:", gistId); return;
    }
    const r = await gh("/gists/" + gistId); if (!r.ok) throw new Error("GitHub " + r.status);
    const f = (await r.json()).files[GIST_FILE];
    let txt = f && f.content;
    if (f && f.truncated && f.raw_url) txt = await (await fetch(f.raw_url)).text();
    const raw = txt ? JSON.parse(txt) : null;
    if (raw && typeof raw === "object") {
      state.series = raw.series && typeof raw.series === "object" ? raw.series : {};
      state.names = raw.names && typeof raw.names === "object" ? raw.names : null;
    }
    for (const s of Object.values(state.series)) for (const g of s.games || []) if (g && g.dl) g.dl = Date.now() + LIMIT_MS;
    console.log("Data načtena z gistu", gistId, "–", Object.keys(state.series).length, "sérií");
  } catch (e) { console.error("Načtení z GitHubu selhalo:", e.message); }
}
let gistTimer = null, gistBusy = false, gistAgain = false;
async function gistSave() {
  if (!GH_TOKEN || !gistId) return;
  if (gistBusy) { gistAgain = true; return; }
  gistBusy = true;
  try {
    const r = await gh("/gists/" + gistId, { method: "PATCH", body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(state) } } }) });
    if (!r.ok) console.error("Uložení na GitHub selhalo:", r.status);
  } catch (e) { console.error("Uložení na GitHub selhalo:", e.message); }
  gistBusy = false;
  if (gistAgain) { gistAgain = false; gistSave(); }
}

let saveTimer = null;
function persist() {
  clearTimeout(gistTimer); gistTimer = setTimeout(gistSave, 1500);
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
  const msg = "data: " + JSON.stringify({ ...state, now: Date.now() }) + "\n\n";
  for (const res of clients) { try { res.write(msg); } catch (e) { clients.delete(res); } }
}
setInterval(() => { for (const res of clients) { try { res.write(": ping\n\n"); } catch (e) { clients.delete(res); } } }, 25000);

// ---------- helpers ----------
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TEAM_IDS = ["t1", "t2", "t3", "t4"];
const LIMIT_MS = Number(process.env.LIMIT_MS) || 30000; // čas na jeden pick / ban
const CHAMPS = ["Aatrox","Ahri","Akali","Akshan","Alistar","Ambessa","Amumu","Anivia","Annie","Aphelios","Ashe","Aurelion Sol","Aurora","Azir","Bard","Bel'Veth","Blitzcrank","Brand","Braum","Briar","Caitlyn","Camille","Cassiopeia","Cho'Gath","Corki","Darius","Diana","Dr. Mundo","Draven","Ekko","Elise","Evelynn","Ezreal","Fiddlesticks","Fiora","Fizz","Galio","Gangplank","Garen","Gnar","Gragas","Graves","Gwen","Hecarim","Heimerdinger","Hwei","Illaoi","Irelia","Ivern","Janna","Jarvan IV","Jax","Jayce","Jhin","Jinx","K'Sante","Kai'Sa","Kalista","Karma","Karthus","Kassadin","Katarina","Kayle","Kayn","Kennen","Kha'Zix","Kindred","Kled","Kog'Maw","LeBlanc","Lee Sin","Leona","Lillia","Lissandra","Locke","Lucian","Lulu","Lux","Malphite","Malzahar","Maokai","Master Yi","Mel","Milio","Miss Fortune","Mordekaiser","Morgana","Naafiri","Nami","Nasus","Nautilus","Neeko","Nidalee","Nilah","Nocturne","Nunu & Willump","Olaf","Orianna","Ornn","Pantheon","Poppy","Pyke","Qiyana","Quinn","Rakan","Rammus","Rek'Sai","Rell","Renata Glasc","Renekton","Rengar","Riven","Rumble","Ryze","Samira","Sejuani","Senna","Seraphine","Sett","Shaco","Shen","Shyvana","Singed","Sion","Sivir","Skarner","Smolder","Sona","Soraka","Swain","Sylas","Syndra","Tahm Kench","Taliyah","Talon","Taric","Teemo","Thresh","Tristana","Trundle","Tryndamere","Twisted Fate","Twitch","Udyr","Urgot","Varus","Vayne","Veigar","Vel'Koz","Vex","Vi","Viego","Viktor","Vladimir","Volibear","Warwick","Wukong","Xayah","Xerath","Xin Zhao","Yasuo","Yone","Yorick","Yunara","Yuumi","Zaahen","Zac","Zed","Zeri","Ziggs","Zilean","Zoe","Zyra"];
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
    dl: g && Number.isFinite(g.dl) ? g.dl : null,
    hv: g && g.hv && typeof g.hv === "object" && Number.isInteger(g.hv.i) ? { c: g.hv.c ? str(g.hv.c) : null, i: g.hv.i } : null,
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
// klíče kapitánů se odvozují z EDIT_KEY – při změně EDIT_KEY se změní i ony
const teamKey = (t) => crypto.createHmac("sha256", EDIT_KEY || "nigro").update("team:" + t).digest("hex").slice(0, 12);
function roleOf(req) {
  const k = req.headers["x-edit-key"] || "";
  if (authorized(req)) return "admin";
  for (const t of TEAM_IDS) if (k && k === teamKey(t)) return t;
  return null;
}

// ---------- pravidla draftu (stejná jako na stránce) ----------
const ORDER = [["ban","F"],["ban","S"],["ban","F"],["ban","S"],["ban","F"],["ban","S"],["pick","F"],["pick","S"],["pick","S"],["pick","F"],["pick","F"],["pick","S"],["ban","S"],["ban","F"],["ban","S"],["ban","F"],["pick","S"],["pick","F"],["pick","F"],["pick","S"]];
const oth = (t) => (t === "a" ? "b" : "a");
const blankGame = () => ({ a: [], b: [], ba: [], bb: [], seq: [], coin: null, choice: null, fp: null, sideBy: null, blue: null, w: null });
function turnOf(g) { if (!g.fp || !g.blue) return null; const i = g.seq.length; if (i >= ORDER.length) return { done: true }; const [k, w] = ORDER[i]; return { i, k, t: w === "F" ? g.fp : oth(g.fp) }; }
const coinOf = (s, i) => { const g = s.games[i]; const p = i > 0 ? s.games[i - 1] : null; return g.coin || (p && p.w ? oth(p.w) : null); };
const winsOf = (s) => { let a = 0, b = 0; s.games.forEach((g) => { if (g.w === "a") a++; if (g.w === "b") b++; }); return [a, b]; };

// časovač: nový krok = nových 30 s, jinak se nechá původní čas
const stepKey = (g) => (g && g.fp && g.blue ? g.seq.length : -1);
function fixDeadline(oldG, g) {
  const T = turnOf(g);
  if (!T || T.done || g.w) { g.dl = null; g.hv = null; return; }
  if (!oldG || stepKey(oldG) !== stepKey(g) || !oldG.dl) { g.dl = Date.now() + LIMIT_MS; g.hv = null; }
  else { g.dl = oldG.dl; g.hv = oldG.hv || null; }
}
function fixSeries(oldS, s) { s.games.forEach((g, i) => fixDeadline(oldS && oldS.games[i], g)); }
function usedIn(s, gi) {
  const g = s.games[gi]; const used = new Set([...g.a, ...g.b, ...g.ba, ...g.bb]);
  s.games.forEach((x, i) => { if (i !== gi) { x.a.forEach((y) => used.add(y)); x.b.forEach((y) => used.add(y)); } });
  return used;
}
// každou sekundu: komu vypršel čas, za toho se rozhodne
setInterval(() => {
  let changed = false;
  for (const s of Object.values(state.series)) {
    const gi = s.games.length - 1, g = s.games[gi];
    const T = turnOf(g);
    if (!T || T.done || g.w || !g.dl || Date.now() < g.dl) continue;
    const used = usedIn(s, gi);
    let c = g.hv && g.hv.i === g.seq.length && g.hv.c && !used.has(g.hv.c) ? g.hv.c : null;
    if (!c && T.k === "pick") { const free = CHAMPS.filter((x) => !used.has(x)); c = free[crypto.randomInt(free.length)]; }
    if (c) (T.k === "ban" ? g["b" + T.t] : g[T.t]).push(c);
    g.seq.push({ k: T.k, t: T.t, c });
    const old = { ...g, seq: [] }; fixDeadline(old, g);
    changed = true;
  }
  if (changed) { persist(); broadcast(); }
}, 1000);

// akce kapitána: vrací chybový text, nebo null když proběhla
function teamAction(s, X, body) {
  const gi = Number(body && body.g);
  const type = body && body.type, v = body && body.v;
  const last = s.games.length - 1;
  if (type === "add") {
    const [wa, wb] = winsOf(s), need = Math.ceil(s.bo / 2);
    if (!s.games[last].w || s.games.length >= s.bo || wa >= need || wb >= need) return "Nejdřív musí pořadatel zadat vítěze předchozí hry.";
    s.games.push(blankGame()); return null;
  }
  if (!Number.isInteger(gi) || gi !== last) return "Tahle hra už se nedá měnit.";
  const g = s.games[gi];
  if (g.w) return "Hra už je odehraná.";
  const coin = coinOf(s, gi);
  if (type === "flip") {
    if (gi !== 0 || g.coin || g.seq.length) return "Mincí už se házelo.";
    g.coin = crypto.randomInt(2) ? "a" : "b"; g.choice = g.fp = g.sideBy = g.blue = null; return null;
  }
  if (type === "choice") {
    if (!coin) return "Ještě není jasné, kdo volí.";
    if (coin !== X) return "Teď volí soupeř.";
    if (g.choice) return "Už je vybráno.";
    if (v !== "pick" && v !== "side") return "Neplatná volba.";
    g.coin = coin; g.choice = v; return null;
  }
  if (type === "fp") {
    if (!g.choice || g.fp) return "Teď se pořadí nevybírá.";
    const pickBy = g.choice === "pick" ? coin : oth(coin);
    if (pickBy !== X) return "Pořadí vybírá soupeř.";
    if (v !== "first" && v !== "last") return "Neplatná volba.";
    g.fp = v === "first" ? pickBy : oth(pickBy); g.sideBy = g.choice === "side" ? coin : oth(coin); return null;
  }
  if (type === "sd") {
    if (!g.fp || g.blue) return "Teď se strana nevybírá.";
    if (g.sideBy !== X) return "Stranu vybírá soupeř.";
    if (v !== "blue" && v !== "red") return "Neplatná volba.";
    g.blue = v === "blue" ? X : oth(X); return null;
  }
  if (type === "move") {
    const T = turnOf(g);
    if (!T || T.done) return "Teď se nepickuje ani nebanuje.";
    if (T.t !== X) return "Teď je na řadě soupeř.";
    const c = v === null || v === undefined ? null : str(v);
    if (!c && T.k !== "ban") return "Musíš vybrat championa.";
    if (c) {
      if (usedIn(s, gi).has(c)) return "Tenhle champion už nejde vybrat.";
      if ((T.k === "ban" ? g["b" + X] : g[X]).length >= 5) return "Plno.";
      (T.k === "ban" ? g["b" + X] : g[X]).push(c);
    }
    g.seq.push({ k: T.k, t: X, c }); return null;
  }
  if (type === "hover") {
    const T = turnOf(g);
    if (!T || T.done || T.t !== X) return "Teď je na řadě soupeř.";
    const c = v ? str(v) : null;
    if (c && usedIn(s, gi).has(c)) return "Tenhle champion už nejde vybrat.";
    g.hv = { c, i: g.seq.length }; return null;
  }
  return "Neznámá akce.";
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;

  try {
    if (p === "/api/state" && req.method === "GET") return send(res, 200, { ...state, needKey: !!EDIT_KEY });

    if (p === "/api/events" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("data: " + JSON.stringify({ ...state, now: Date.now() }) + "\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }

    if (p === "/api/check" && req.method === "POST") { const r = roleOf(req); return send(res, r ? 200 : 403, { ok: !!r, role: r }); }

    if (p === "/api/ping") return send(res, 200, { ok: true });
    if (p === "/api/keys" && req.method === "GET") {
      if (!authorized(req)) return send(res, 403, { error: "Jen pro pořadatele." });
      const out = {}; for (const t of TEAM_IDS) out[t] = teamKey(t);
      return send(res, 200, { keys: out, protected: !!EDIT_KEY });
    }

    const ma = p.match(/^\/api\/series\/([^/]+)\/act$/);
    if (ma && req.method === "POST") {
      const id = decodeURIComponent(ma[1]);
      const s = state.series[id];
      if (!s) return send(res, 404, { error: "Série neexistuje." });
      const r = roleOf(req);
      if (!r) return send(res, 403, { error: "Chybí klíč." });
      const X = r === "admin" ? null : (s.a === r ? "a" : s.b === r ? "b" : null);
      if (!X) return send(res, 403, { error: "Tvůj tým v téhle sérii nehraje." });
      const body = await readBody(req);
      const copy = JSON.parse(JSON.stringify(s));
      const e = teamAction(copy, X, body);
      if (e) return send(res, 409, { error: e });
      const c = cleanSeries(copy); if (!c) return send(res, 400, { error: "bad series" });
      if (!(body && body.type === "hover")) fixSeries(s, c); else c.games.forEach((g, i) => { if (i !== c.games.length - 1 || !s.games[i]) return; g.dl = s.games[i].dl; });
      state.series[id] = c; persist(); broadcast(); return send(res, 200, { ok: true });
    }

    const m = p.match(/^\/api\/series\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!ID_RE.test(id)) return send(res, 400, { error: "bad id" });
      if (!authorized(req)) return send(res, 403, { error: "Špatné heslo pro úpravy." });
      if (req.method === "PUT") {
        const s = cleanSeries(await readBody(req));
        if (!s) return send(res, 400, { error: "bad series" });
        if (!state.series[id] && Object.keys(state.series).length >= 200) return send(res, 400, { error: "too many series" });
        fixSeries(state.series[id], s);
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

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => { clearTimeout(gistTimer); await gistSave(); process.exit(0); });
gistLoad().then(() => server.listen(PORT, () => {
  console.log(`Fearless draft běží na http://localhost:${PORT}` + (EDIT_KEY ? " (úpravy chráněné heslem)" : ""));
}));
