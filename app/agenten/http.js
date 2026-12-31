/* =====================================================================
   NEMESIS ZENTRALE · HTTP-API  (app/agenten/http.js)
   Alle Routen unter /zentrale/api/...
   Rollen (vom Host festgestellt, nie vom Client behauptet):
     admin   = Betreiber (Zugangs-Pfad /k/<NEMESIS_ZUGANG>/) -> alle Mandanten
     mandant = Kunde mit Token "Authorization: Bearer nxm_..." -> NUR der eigene Mandant
   Oeffentlich (ohne Login): POST /zentrale/oeffentlich/<mandant>/anfrage (Kontaktformular, gebremst)
   ===================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const AL = require("./agentlink.js");

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".woff2": "font/woff2" };

function createHttp(engine, opt) {
  opt = opt || {};
  const bremse = new Map();
  const zuViel = (k, max, ms) => { const n = Date.now(), l = (bremse.get(k) || []).filter((t) => n - t < ms); l.push(n); bremse.set(k, l); return l.length > max; };
  setInterval(() => { const n = Date.now(); for (const [k, v] of bremse) if (!v.some((t) => n - t < 3600000)) bremse.delete(k); }, 600000).unref();

  const sende = (res, code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(JSON.stringify(obj));
  };
  const lies = (req, max) => new Promise((ok, no) => {
    let n = 0; const t = [];
    req.on("data", (c) => { n += c.length; if (n > (max || 1048576)) { no(Object.assign(new Error("Anfrage zu gross"), { code: 413 })); req.destroy(); } else t.push(c); });
    req.on("end", () => { if (!n) return ok({}); try { const o = JSON.parse(Buffer.concat(t).toString("utf8")); ok(o && typeof o === "object" ? o : {}); } catch (e) { no(Object.assign(new Error("Ungueltiges JSON"), { code: 400 })); } });
    req.on("error", no);
  });

  /** Stellt fest, wer anfragt. adminVomHost: true, wenn der Host den Betreiber-Zugang bestaetigt hat. */
  function wer(req, adminVomHost) {
    if (adminVomHost) return { rolle: "admin", akteur: "admin" };
    const h = String(req.headers.authorization || "");
    const t = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    const tid = t ? engine.mandantPerToken(t) : null;
    return tid ? { rolle: "mandant", tid, akteur: "mandant:" + tid } : null;
  }
  const darf = (w, tid) => w && (w.rolle === "admin" || (w.rolle === "mandant" && w.tid === tid));

  async function oeffentlich(req, res, p) {
    // Webhook fuer Automationen: geheime Adresse, nur POST, Daten werden als Fremdinhalt an den Agenten gegeben
    const hk = p.match(/^\/zentrale\/hook\/([a-z0-9][a-z0-9-]{2,40})\/(au[0-9a-f]{12})\/([A-Za-z0-9_-]{20,64})$/);
    if (hk) {
      if (req.method !== "POST") { sende(res, 405, { error: "POST erwartet" }); return true; }
      const ip = String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "");
      if (zuViel("hook:" + ip, 60, 3600000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
      let daten; try { daten = await lies(req, 64 * 1024); } catch (e) { sende(res, e.code === 413 ? 413 : 400, { error: e.message }); return true; }
      const r = engine._automationen.webhook(hk[1], hk[2], hk[3], daten);
      if (r.status !== 200) { sende(res, r.status, { error: r.status === 429 ? "Zu viele Aufrufe" : "Unbekannt" }); return true; }
      sende(res, 200, { ok: true, gestartet: r.ergebnis.gestartet, grund: r.ergebnis.grund || undefined });
      return true;
    }
    const m = p.match(/^\/zentrale\/oeffentlich\/([a-z0-9][a-z0-9-]{2,40})\/anfrage$/);
    if (!m) return false;
    if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" }); res.end(); return true; }
    if (req.method !== "POST") { sende(res, 405, { error: "POST erwartet" }); return true; }
    const ip = String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "");
    if (zuViel("anfrage:" + ip, 10, 3600000) || zuViel("anfrage-m:" + m[1], 200, 86400000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
    try {
      const b = await lies(req, 64 * 1024);
      if (b.website) { sende(res, 200, { ok: true }); return true; } // Honeypot
      engine.mandantLaden(m[1]);
      const r = engine.mailEingang(m[1], { von: b.email, name: b.name, betreff: b.betreff || "Anfrage ueber Webseite", text: b.nachricht || b.text, quelle: "formular" }, "oeffentlich:" + ip.replace(/[^0-9a-f.:]/gi, "").slice(0, 40));
      res.setHeader("Access-Control-Allow-Origin", "*");
      sende(res, 200, { ok: true, id: r.id });
    } catch (e) { sende(res, e.code === 404 ? 404 : 400, { error: e.code === 404 ? "Unbekannt" : e.message }); }
    return true;
  }

  async function vorschau(req, res, p) {
    const m = p.match(/^\/zentrale\/vorschau\/([a-z0-9][a-z0-9-]{2,40})\/(l[0-9a-f]{12})\/([0-9a-f]{32})(\/.*)?$/);
    if (!m) return false;
    let f = null; try { f = engine.vorschauDatei(m[1], m[2], m[3], decodeURIComponent((m[4] || "/").slice(1)) || "index.html"); } catch (e) {}
    if (!f) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Nicht gefunden"); return true; }
    if (!m[4]) { res.writeHead(302, { Location: p + "/" }); res.end(); return true; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups; default-src 'self' 'unsafe-inline' data: https:; connect-src 'none'", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" });
    fs.createReadStream(f).pipe(res);
    return true;
  }

  /* ----- Agent online: eigener Link fuer EINEN Agenten (/zentrale/a/<token>/...) ----- */
  async function agentLink(req, res, p) {
    const m = p.match(/^\/zentrale\/a\/([0-9a-f]{32})(\/.*)?$/); if (!m) return false;
    const ip = String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "");
    if (zuViel("alink-ip:" + ip, 400, 60000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
    const g = engine.agentPerLink(m[1]);
    if (!g) { if (zuViel("alink-falsch:" + ip, 30, 3600000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; } res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Dieser Agenten-Link ist ausgeschaltet oder ungültig."); return true; }
    const r = m[2] || "", POST = req.method === "POST", tid = g.tid, a = g.agent, AK = "agent-link:" + a.id;
    if (r === "") { res.writeHead(302, { Location: p + "/" }); res.end(); return true; }
    if (r === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'" });
      res.end(AL.agentSeite()); return true;
    }
    const v = r.match(/^\/v\/(.+)$/);
    if (v && !POST) {
      let f = null; try { f = engine.agentLinkDatei(tid, g.projekt, decodeURIComponent(v[1])); fs.statSync(f); } catch (e) { f = null; }
      if (!f) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Nicht gefunden"); return true; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups; default-src 'self' 'unsafe-inline' data: https:; connect-src 'none'", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" });
      fs.createReadStream(f).pipe(res); return true;
    }
    const url = new URL(req.url, "http://x");
    try {
      const eigene = () => engine.laeufeListe(tid).filter((k) => k.agentId === a.id);
      const meinLauf = (id) => { const l = engine.laufLaden(tid, id); if (l.agentId !== a.id) throw Object.assign(new Error("Kein Zugriff"), { code: 403 }); return l; };
      if (r === "/api/zustand" && !POST) {
        const ls = eigene(), ids = new Set(ls.map((k) => k.id));
        const team = (a.team || []).map((id) => (engine.agentHolen(tid, id) || {}).name).filter(Boolean);
        return sende(res, 200, { agent: { name: a.name, rolle: a.rolle || "", fachgebiet: a.fachgebiet || "" }, team, werkzeuge: Object.keys(a.werkzeuge || {}).filter((k) => a.werkzeuge[k] !== "aus"),
          laeufe: ls.slice(0, 12).map((k) => ({ id: k.id, ziel: k.ziel, status: k.status, erstellt: k.erstellt, ergebnis: k.status === "fertig" ? String(engine.laufLaden(tid, k.id).ergebnis || "").slice(0, 400) : "" })),
          freigaben: engine.freigabenListe(tid).filter((f) => f.lauf && ids.has(f.lauf)).map((f) => ({ lauf: f.lauf, id: f.id, art: f.art, agent: f.agent, werkzeug: f.werkzeug, args: f.args, frage: f.frage, ziel: f.ziel })) }), true;
      }
      let x;
      if ((x = r.match(/^\/api\/lauf\/(l[0-9a-f]{12})$/)) && !POST) {
        const l = meinLauf(x[1]);
        return sende(res, 200, { status: l.status, ergebnis: l.ergebnis || l.fehler || "", log: l.log.slice(-80).filter((e) => ["gedanke", "werkzeug", "delegation", "frage", "freigabe", "fehler", "pruefung"].includes(e.typ)).map((e) => ({ typ: e.typ, x: String(e.x || "").slice(0, 600), werkzeug: e.werkzeug, args: e.args ? String(e.args).slice(0, 300) : undefined })) }), true;
      }
      if (r === "/api/auftrag" && POST) {
        if (zuViel("alink-auftrag:" + a.id, 30, 3600000)) return sende(res, 429, { error: "Zu viele Aufträge in dieser Stunde" }), true;
        const b = await lies(req, 16 * 1024);
        const l = engine.laufStarten(tid, { agentId: a.id, ziel: String(b.ziel || "").slice(0, 4000), projekt: g.projekt, stunden: 2 }, AK);
        return sende(res, 200, { lauf: l.id }), true;
      }
      if (r === "/api/freigabe" && POST) {
        const b = await lies(req, 16 * 1024); const l = meinLauf(String(b.lauf || ""));
        if (!l.freigabe) return sende(res, 400, { error: "Keine offene Entscheidung" }), true;
        engine.freigabeEntscheiden(tid, l.id, { id: l.freigabe.id, entscheid: b.ja ? "ja" : "nein", antwort: String(b.antwort || "").slice(0, 2000), notiz: String(b.antwort || "").slice(0, 500) }, AK);
        return sende(res, 200, { ok: true }), true;
      }
      if (r === "/api/dateien" && !POST) return sende(res, 200, { dateien: engine.agentLinkDateien(tid, g.projekt) }), true;
      if (r === "/api/datei" && !POST) {
        const f = engine.agentLinkDatei(tid, g.projekt, url.searchParams.get("pfad") || ""); const st = fs.statSync(f);
        if (st.size > 300 * 1024) return sende(res, 200, { inhalt: "(Datei zu gross für die Anzeige: " + Math.ceil(st.size / 1024) + " KB)" }), true;
        return sende(res, 200, { inhalt: fs.readFileSync(f, "utf8") }), true;
      }
      return sende(res, 404, { error: "Unbekannt" }), true;
    } catch (e) { return sende(res, e.code >= 400 && e.code < 500 ? e.code : e.code === "ENOENT" ? 404 : 400, { error: e.code === "ENOENT" ? "Nicht gefunden" : e.message }), true; }
  }

  /* ----- Laden: oeffentliche Verkaufsseite + Download nach dem Kauf ----- */
  async function laden(req, res, p) {
    const m = p.match(/^\/zentrale\/laden\/([a-z0-9][a-z0-9-]{2,40})(?:\/(ag[0-9a-f]{12})\/([0-9a-f]{32}))?\/?$/); if (!m) return false;
    const ip = String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "");
    if (zuViel("laden:" + ip, 120, 3600000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
    if (m[2]) {
      const pr = engine.ladenDownload(m[1], m[2], m[3]);
      if (!pr) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Download nicht gefunden."); return true; }
      const dn = "agent-" + (String(pr.name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "nemesis") + ".js";
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Content-Disposition": 'attachment; filename="' + dn + '"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" });
      res.end(pr.skript); return true;
    }
    const d = engine.ladenOeffentlich(m[1]);
    if (!d) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Dieser Laden ist geschlossen."); return true; }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'" });
    res.end(AL.ladenSeite(d)); return true;
  }

  /* ----- Premium-Builder: live gestelltes Produkt (/zentrale/live/<token>/...) ----- */
  const SPEICHER_ERSATZ = '<script>(function(){function M(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}try{window.localStorage.length}catch(e){try{Object.defineProperty(window,"localStorage",{value:M(),configurable:true});Object.defineProperty(window,"sessionStorage",{value:M(),configurable:true})}catch(x){}}})();</script>';
  async function liveProdukt(req, res, p) {
    const m = p.match(/^\/zentrale\/live\/([0-9a-f]{32})(\/.*)?$/); if (!m) return false;
    const ip = String(req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "");
    if (zuViel("live:" + ip, 600, 60000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
    const g = engine.bauPerLiveToken(m[1]);
    if (!g) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Nicht (mehr) online."); return true; }
    if (!m[2]) { res.writeHead(302, { Location: p + "/" }); res.end(); return true; }
    let f = null; try { f = engine.agentLinkDatei(g.tid, g.projekt, decodeURIComponent(m[2].slice(1)) || "index.html"); fs.statSync(f); } catch (e) { f = null; }
    if (!f) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Nicht gefunden"); return true; }
    const ext = path.extname(f).toLowerCase();
    const kopf = { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads; default-src 'self' 'unsafe-inline' data: blob: https:; connect-src https:" };
    if (ext === ".html" || ext === ".htm") {
      let t = fs.readFileSync(f, "utf8");
      t = /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, (h) => h + SPEICHER_ERSATZ) : SPEICHER_ERSATZ + t;
      res.writeHead(200, kopf); res.end(t); return true;
    }
    res.writeHead(200, kopf); fs.createReadStream(f).pipe(res); return true;
  }

  async function handle(req, res, p, adminVomHost) {
    if (await oeffentlich(req, res, p)) return true;
    if (await liveProdukt(req, res, p)) return true;
    if (await agentLink(req, res, p)) return true;
    if (await laden(req, res, p)) return true;
    if (await vorschau(req, res, p)) return true;
    // Als App installierbar (Handy-Startbildschirm): Manifest + Symbol, ohne Geheimnisse.
    // Relativ zur Manifest-Adresse: Betreiber /k/<Zugang>/zentrale, Kunden /zentrale.
    if (p === "/zentrale/app.webmanifest") {
      res.writeHead(200, { "Content-Type": "application/manifest+json", "Cache-Control": "no-cache" });
      res.end(JSON.stringify({ name: "NEMESIS Zentrale", short_name: "NEMESIS", id: "../zentrale", start_url: "../zentrale", scope: "../", display: "standalone",
        background_color: "#06060B", theme_color: "#06060B", icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }, { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" }] }));
      return true;
    }
    if (p === "/zentrale/icon.svg") {
      res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "max-age=86400" });
      res.end("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><rect width='512' height='512' fill='#06060B'/><path d='M256 96 L416 256 L256 416 L96 256 Z' fill='none' stroke='#FF2D78' stroke-width='36'/><circle cx='256' cy='256' r='34' fill='#22E0FF'/></svg>");
      return true;
    }
    if (p === "/zentrale" || p === "/zentrale/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-src 'self'; connect-src 'self'" });
      res.end(opt.html ? opt.html() : "<h1>Zentrale</h1>");
      return true;
    }
    if (!p.startsWith("/zentrale/api/")) return false;
    const w = wer(req, adminVomHost);
    if (!w) { sende(res, 401, { error: "Nicht angemeldet" }); return true; }
    const ip = String((req.socket && req.socket.remoteAddress) || "");
    if (zuViel("api:" + (w.tid || "admin") + ":" + ip, 600, 60000)) { sende(res, 429, { error: "Zu viele Anfragen" }); return true; }
    const url = new URL(req.url, "http://x");
    const M = req.method, POST = M === "POST", r = p.slice("/zentrale/api".length);
    try {
      // ----- global -----
      if (r === "/ich" && !POST) return sende(res, 200, { rolle: w.rolle, mandant: w.tid || null, notaus: engine.notausAn, sandbox: engine.sandbox.info(), version: engine.VERSION, openclaw: w.rolle === "admin" ? engine.openclawInfo() : { verfuegbar: (engine.openclawInfo().mandanten || []).includes(w.tid) && engine.openclawInfo().aktiv } }), true;
      if (r === "/katalog" && !POST) return sende(res, 200, { werkzeuge: engine.werkzeugKatalog(), modi: engine.MODI.map((m) => ({ id: m, text: engine.MODUS_TEXT[m] })), autonomie: engine.AUTONOMIE, vorlagen: Object.keys(engine.VORLAGEN), vorlagenDaten: engine.VORLAGEN, modelle: opt.modelle ? opt.modelle() : ["auto"] }), true;
      if (r === "/mandanten" && !POST) { if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true; return sende(res, 200, { mandanten: engine.mandanten().map((m) => Object.assign(m, { offeneFreigaben: engine.freigabenListe(m.id).length, aktiv: engine.laeufeListe(m.id).filter((l) => ["laeuft", "wartet"].includes(l.status)).length })) }), true; }
      if (r === "/mandanten" && POST) { if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true; return sende(res, 200, engine.mandantNeu(await lies(req), "admin")), true; }
      if (r === "/modelle" || r.startsWith("/modelle/")) {
        if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true;
        if (!opt.router) return sende(res, 503, { error: "Modell-Router nicht verfuegbar" }), true;
        if (r === "/modelle/bibliothek" && !POST) return sende(res, 200, await opt.router.bibliothek()), true;
        if (r === "/modelle/anfragen" && !POST) return sende(res, 200, { anfragen: opt.router.anfragen(Math.min(500, Number(url.searchParams.get("n")) || 100)) }), true;
        if (r === "/modelle/leistungstest" && POST) { const b = await lies(req); return sende(res, 200, { ergebnis: await opt.router.leistungstest(String(b.anbieter || ""), String(b.modell || "")) }), true; }
        if (r === "/modelle/verifizieren" && POST) return sende(res, 200, { ergebnis: await opt.router.verifiziere((await lies(req)).anbieter) }), true;
        if (r === "/modelle" && POST) return sende(res, 200, { modelle: opt.router.setze(await lies(req), "admin") }), true;
        if (r === "/modelle" && !POST) return sende(res, 200, { modelle: opt.router.status() }), true;
        return sende(res, 404, { error: "Unbekannt" }), true;
      }
      if (r === "/system" || r.startsWith("/system/") || r === "/integrationen" || r.startsWith("/integrationen/")) {
        if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true;
        if (r === "/system" && !POST) return sende(res, 200, opt.system ? opt.system() : { pruefungen: [] }), true;
        const rp = r.match(/^\/system\/reparatur\/([a-z]+)$/);
        if (rp && POST) { if (!opt.reparatur) return sende(res, 503, { error: "nicht verfuegbar" }), true; return sende(res, 200, opt.reparatur(rp[1])), true; }
        if (!opt.integrationen) return sende(res, 503, { error: "Integrationsverwaltung nicht verfuegbar" }), true;
        if (r === "/integrationen" && !POST) return sende(res, 200, { integrationen: opt.integrationen.liste() }), true;
        const wm = r.match(/^\/integrationen\/([a-z]+)\/worker$/);
        if (wm && POST) { const b = await lies(req); return sende(res, 200, b.trennen ? { integration: opt.integrationen.workerTrennen(wm[1], "admin") } : opt.integrationen.workerVerbinden(wm[1], "admin")), true; }
        const im = r.match(/^\/integrationen\/([a-z]+)(\/test)?$/);
        if (im && POST && im[2]) { await opt.integrationen.teste(im[1]); return sende(res, 200, { integration: opt.integrationen.oeffentlich(im[1]) }), true; }
        if (im && POST) return sende(res, 200, { integration: opt.integrationen.setze(im[1], await lies(req), "admin") }), true;
        return sende(res, 404, { error: "Unbekannt" }), true;
      }
      if (r === "/openclaw") {
        if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true;
        if (POST) return sende(res, 200, { openclaw: engine.openclawSetzen(await lies(req), "admin") }), true;
        return sende(res, 200, { openclaw: await engine.openclawStatus() }), true;
      }
      if (r === "/notaus" && POST) { if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true; const b = await lies(req); return sende(res, 200, engine.notaus(b.an !== false, "admin")), true; }

      // ----- pro Mandant: /m/<tid>/... -----
      const mm = r.match(/^\/m\/([a-z0-9][a-z0-9-]{2,40})(\/.*)$/);
      if (!mm) return sende(res, 404, { error: "Unbekannt" }), true;
      const tid = mm[1], q = mm[2];
      if (!darf(w, tid)) return sende(res, 403, { error: "Kein Zugriff auf diesen Mandanten" }), true;
      const A = w.akteur;
      let x;
      if (q === "/uebersicht" && !POST) {
        const laeufe = engine.laeufeListe(tid);
        return sende(res, 200, { mandant: engine.mandantLaden(tid), agenten: engine.agentenLaden(tid).map((a) => ({ id: a.id, name: a.name, rolle: a.rolle, avatar: a.avatar, autonomie: a.autonomie, statistik: a.statistik, aktiv: laeufe.some((l) => l.agentId === a.id && ["laeuft", "wartet", "wartet_freigabe"].includes(l.status)) })),
          laeufe: laeufe.slice(0, 30), freigaben: engine.freigabenListe(tid).length, kosten: engine.kosten(tid).heute, limits: engine.mandantLaden(tid).limits, office: engine.aktivitaet(tid, 7) }), true;
      }
      if (q === "/agenten" && !POST) return sende(res, 200, { agenten: engine.agentenLaden(tid) }), true;
      if (q === "/agenten/entwurf" && POST) return sende(res, 200, await engine.agentEntwerfen(tid, await lies(req), A)), true;
      if (q === "/agenten" && POST) return sende(res, 200, { agent: engine.agentSpeichern(tid, await lies(req, 2 * 1048576), A) }), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/loeschen$/)) && POST) return sende(res, 200, engine.agentLoeschen(tid, x[1], A)), true;
      if (q === "/laeufe" && !POST) return sende(res, 200, { laeufe: engine.laeufeListe(tid) }), true;
      if (q === "/laeufe" && POST) return sende(res, 200, { lauf: engine.laufStarten(tid, await lies(req), A) }), true;
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})$/)) && !POST) {
        const l = engine.laufLaden(tid, x[1]);
        const { verlauf, ...rest } = l; if (rest.vorschau) rest.vorschauUrl = "vorschau/" + tid + "/" + l.id + "/" + rest.vorschau.token + "/";
        if (rest.freigabe) rest.freigabe = Object.assign({}, rest.freigabe, { antwort: undefined });
        return sende(res, 200, { lauf: rest }), true;
      }
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})\/feedback$/)) && POST) return sende(res, 200, engine.feedback(tid, x[1], await lies(req), A)), true;
      // Agenten mitnehmen: Paket (JSON), eigenstaendiges Programm (.js), Import
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/paket$/)) && !POST) return sende(res, 200, engine.agentPaket(tid, x[1])), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/programm$/)) && !POST) {
        const pr = engine.agentProgramm(tid, x[1]);
        const dn = "agent-" + (String(pr.name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "nemesis") + ".js";
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Content-Disposition": 'attachment; filename="' + dn + '"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(pr.skript); return true;
      }
      if (q === "/agenten/import" && POST) return sende(res, 200, engine.agentImportieren(tid, await lies(req, 8 * 1048576), A)), true;
      // Premium-Builder
      if (q === "/bauten" && !POST) return sende(res, 200, { bauten: engine.bautenListe(tid) }), true;
      if (q === "/bauten" && POST) return sende(res, 200, { bau: engine.bauNeu(tid, await lies(req, 64 * 1024), A) }), true;
      if ((x = q.match(/^\/bauten\/(bu[0-9a-f]{12})$/)) && !POST) return sende(res, 200, { bau: engine.bauAnsicht(tid, x[1]) }), true;
      if ((x = q.match(/^\/bauten\/(bu[0-9a-f]{12})\/live$/)) && POST) return sende(res, 200, { bau: engine.bauLive(tid, x[1], (await lies(req)).an !== false, A) }), true;
      if ((x = q.match(/^\/bauten\/(bu[0-9a-f]{12})\/weiter$/)) && POST) return sende(res, 200, { bau: engine.bauWeiter(tid, x[1], await lies(req, 64 * 1024), A) }), true;
      if ((x = q.match(/^\/bauten\/(bu[0-9a-f]{12})\/stopp$/)) && POST) return sende(res, 200, { bau: engine.bauStoppen(tid, x[1], A) }), true;
      // Agent online (eigener Link) und Laden (verkaufen)
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/online$/))) return sende(res, 200, engine.agentOnline(tid, x[1], POST ? await lies(req) : null, A)), true;
      if (q === "/laden" && !POST) return sende(res, 200, engine.ladenAnsicht(tid, true)), true;
      if (q === "/laden" && POST) return sende(res, 200, engine.ladenSetzen(tid, await lies(req, 64 * 1024), A)), true;
      // Gruender: Ideen-Pipeline und gegruendete Firmen
      if (q === "/ideen" && !POST) return sende(res, 200, { ideen: engine.ideenListe(tid, { status: String(url.searchParams.get("status") || "") }), firmen: engine.gegruendeteFirmen(tid) }), true;
      if ((x = q.match(/^\/ideen\/(i[0-9a-f]{10})\/status$/)) && POST) { const b = await lies(req); return sende(res, 200, { idee: engine.ideeStatus(tid, x[1], String(b.status || ""), A) }), true; }
      // Voraussetzungspruefung: gespeicherter Agent (GET) oder Entwurf (POST, z.B. aus dem Generator)
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/voraussetzungen$/)) && !POST) return sende(res, 200, engine.voraussetzungen(tid, { id: x[1] })), true;
      if (q === "/agenten/voraussetzungen" && POST) return sende(res, 200, engine.voraussetzungen(tid, await lies(req, 2 * 1048576))), true;
      // Agent DNA: Versionen, Vergleich, Rueckkehr (nur menschliche API)
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/dna$/)) && !POST) return sende(res, 200, engine.dnaListe(tid, x[1])), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/dna\/vergleich$/)) && !POST) return sende(res, 200, engine.dnaVergleich(tid, x[1], Number(url.searchParams.get("a")), Number(url.searchParams.get("b")))), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/dna\/(\d{1,4})$/)) && !POST) return sende(res, 200, { version: engine.dnaVersion(tid, x[1], Number(x[2])) }), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/dna\/(\d{1,4})\/wiederherstellen$/)) && POST) return sende(res, 200, engine.dnaWiederherstellen(tid, x[1], Number(x[2]), A)), true;
      // Gehirn des Agenten (nur menschliche API): ansehen, suchen, eintragen, bearbeiten, loeschen, exportieren
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/gehirn$/)) && !POST) return sende(res, 200, engine.gehirnListe(tid, x[1], { q: String(url.searchParams.get("q") || ""), art: String(url.searchParams.get("art") || "") })), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/gehirn$/)) && POST) return sende(res, 200, engine.gehirnMerken(tid, x[1], await lies(req), A)), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/gehirn\/export$/)) && !POST) return sende(res, 200, engine.gehirnExport(tid, x[1])), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/gehirn\/(g[0-9a-f]{12}|alle)\/loeschen$/)) && POST) return sende(res, 200, engine.gehirnLoeschen(tid, x[1], x[2], A)), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/gehirn\/(g[0-9a-f]{12})$/)) && POST) return sende(res, 200, engine.gehirnAendern(tid, x[1], x[2], await lies(req), A)), true;
      if ((x = q.match(/^\/agenten\/(ag[0-9a-f]{12})\/autopilot$/)) && POST) return sende(res, 200, engine.autopilot(tid, x[1], await lies(req), A)), true;
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})\/stopp$/)) && POST) return sende(res, 200, engine.stoppe(tid, x[1], A)), true;
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})\/pause$/)) && POST) return sende(res, 200, engine.pausiere(tid, x[1], A)), true;
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})\/fortsetzen$/)) && POST) return sende(res, 200, engine.setzeFort(tid, x[1], A)), true;
      if ((x = q.match(/^\/laeufe\/(l[0-9a-f]{12})\/freigabe$/)) && POST) return sende(res, 200, { lauf: engine.freigabeEntscheiden(tid, x[1], await lies(req), A) }), true;
      // Firmenwissen (Agent Factory): Import Text/HTML/Website/PDF/FAQ, Suche, Loeschen
      if (q === "/firmenwissen" && !POST) return sende(res, 200, { dokumente: engine._firmenwissen.liste(tid) }), true;
      if (q === "/firmenwissen" && POST) return sende(res, 200, { dokument: await engine._firmenwissen.importieren(tid, await lies(req, 15 * 1048576), A) }), true;
      if (q === "/firmenwissen/suche" && !POST) return sende(res, 200, { treffer: engine._firmenwissen.suchen(tid, String(url.searchParams.get("q") || ""), 8) }), true;
      if ((x = q.match(/^\/firmenwissen\/(d[0-9a-f]{12})$/)) && !POST) return sende(res, 200, { dokument: engine._firmenwissen.lesen(tid, x[1]) }), true;
      if ((x = q.match(/^\/firmenwissen\/(d[0-9a-f]{12})\/loeschen$/)) && POST) return sende(res, 200, engine._firmenwissen.loeschen(tid, x[1], A)), true;
      // Werkstatt: Projektordner, Editor, Terminal (Sandbox), Git-Import, ZIP-Export
      if (q === "/werkstatt" && !POST) return sende(res, 200, { projekte: engine.werkstattProjekte(tid), sandbox: engine.sandbox.info() }), true;
      if (q === "/werkstatt/datei" && POST) return sende(res, 200, engine.werkstattSchreiben(tid, await lies(req, 3 * 1048576), A)), true;
      if (q === "/werkstatt/befehl" && POST) return sende(res, 200, await engine.werkstattBefehl(tid, await lies(req), A)), true;
      if (q === "/werkstatt/import" && POST) return sende(res, 200, await engine.werkstattImport(tid, await lies(req), A)), true;
      if (q === "/werkstatt/zip" && !POST) {
        const pj = String(url.searchParams.get("projekt") || ""); const buf = engine.werkstattZip(tid, pj, A);
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="' + pj.replace(/[^a-z0-9_-]/g, "") + '.zip"', "Content-Length": buf.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(buf); return true;
      }
      // Automationen (Vollautomatik)
      if (q === "/automationen" && !POST) return sende(res, 200, { automationen: engine.automationenListe(tid) }), true;
      if (q === "/automationen" && POST) return sende(res, 200, engine.automationSetzen(tid, await lies(req), A)), true;
      if ((x = q.match(/^\/automationen\/(au[0-9a-f]{12})\/loeschen$/)) && POST) return sende(res, 200, engine.automationLoeschen(tid, x[1], A)), true;
      if ((x = q.match(/^\/automationen\/(au[0-9a-f]{12})\/jetzt$/)) && POST) return sende(res, 200, engine.automationJetzt(tid, x[1])), true;
      // Werkzeug-Fabrik: eigene Werkzeuge (Freigabe nur hier, durch Menschen)
      if (q === "/werkzeuge" && !POST) return sende(res, 200, { werkzeuge: engine.werkzeugeEigen(tid), isolation: engine._fabrik.ISOLATION }), true;
      if (q === "/werkzeuge" && POST) return sende(res, 200, { werkzeug: await engine._fabrik.entwurf(tid, await lies(req, 512 * 1024), A) }), true;
      if (q === "/werkzeuge/import" && POST) return sende(res, 200, { werkzeug: await engine._fabrik.importieren(tid, await lies(req, 512 * 1024), A) }), true;
      if ((x = q.match(/^\/werkzeuge\/([a-z][a-z0-9_]{2,30})$/)) && !POST) return sende(res, 200, { werkzeug: engine._fabrik.holen(tid, x[1]) }), true;
      if ((x = q.match(/^\/werkzeuge\/([a-z][a-z0-9_]{2,30})\/export$/)) && !POST) return sende(res, 200, engine._fabrik.exportieren(tid, x[1])), true;
      if ((x = q.match(/^\/werkzeuge\/([a-z][a-z0-9_]{2,30})\/(testen|freigeben|deaktivieren|loeschen)$/)) && POST) {
        const b = await lies(req);
        const r = x[2] === "testen" ? await engine._fabrik.nachtesten(tid, x[1], b.version, A) : x[2] === "freigeben" ? engine._fabrik.freigeben(tid, x[1], b.version, A)
          : x[2] === "deaktivieren" ? engine._fabrik.deaktivieren(tid, x[1], A) : engine._fabrik.loeschen(tid, x[1], A);
        return sende(res, 200, { werkzeug: r }), true;
      }
      // Missionen: Finish My Project / Build From My Vision
      if (q === "/missionen" && !POST) return sende(res, 200, { missionen: engine.missionenListe(tid) }), true;
      if (q === "/missionen" && POST) return sende(res, 200, { mission: engine.missionNeu(tid, await lies(req), A) }), true;
      if ((x = q.match(/^\/missionen\/(mi[0-9a-f]{12})$/)) && !POST) return sende(res, 200, { mission: engine.missionLaden(tid, x[1]) }), true;
      if ((x = q.match(/^\/missionen\/(mi[0-9a-f]{12})\/stopp$/)) && POST) return sende(res, 200, { mission: engine.missionStoppen(tid, x[1], A) }), true;
      if ((x = q.match(/^\/missionen\/(mi[0-9a-f]{12})\/fortsetzen$/)) && POST) return sende(res, 200, { mission: engine.missionFortsetzen(tid, x[1], await lies(req), A) }), true;
      // Projekte: grosser Auftrag -> Plan -> Freigabe -> Team -> Gesamtergebnis
      if (q === "/projekte" && !POST) return sende(res, 200, { projekte: engine.projekteListe(tid) }), true;
      if (q === "/projekte" && POST) return sende(res, 200, { projekt: engine.projektNeu(tid, await lies(req), A) }), true;
      if ((x = q.match(/^\/projekte\/(p[0-9a-f]{12})$/)) && !POST) return sende(res, 200, { projekt: engine.projektLaden(tid, x[1]) }), true;
      if ((x = q.match(/^\/projekte\/(p[0-9a-f]{12})\/freigabe$/)) && POST) return sende(res, 200, { projekt: engine.projektFreigeben(tid, x[1], await lies(req), A) }), true;
      if ((x = q.match(/^\/projekte\/(p[0-9a-f]{12})\/abbrechen$/)) && POST) return sende(res, 200, { projekt: engine.projektAbbrechen(tid, x[1], A) }), true;
      if (q === "/stopp-alle" && POST) return sende(res, 200, engine.stoppeAlle(tid, A)), true;
      if (q === "/freigaben" && !POST) return sende(res, 200, { freigaben: engine.freigabenListe(tid) }), true;
      if (q === "/dateien" && !POST) return sende(res, 200, { dateien: engine.dateien(tid, url.searchParams.get("projekt") || "") }), true;
      if (q === "/datei" && !POST) return sende(res, 200, { inhalt: engine.dateiLesen(tid, url.searchParams.get("projekt") || "", url.searchParams.get("pfad") || "") }), true;
      if (q === "/dokumente" && !POST) return sende(res, 200, { dokumente: engine.dokumente(tid) }), true;
      if (q === "/dokument" && !POST) return sende(res, 200, { inhalt: engine.dokumentLesen(tid, url.searchParams.get("pfad") || "") }), true;
      if (q === "/office" && !POST) return sende(res, 200, engine.office(tid)), true;
      if (q === "/office/demo" && POST) return sende(res, 200, engine.demoLaden(tid, A)), true;
      if (q === "/office/eingang" && POST) return sende(res, 200, engine.mailEingang(tid, await lies(req), A)), true;
      if ((x = q.match(/^\/office\/entwurf\/(e[0-9a-f]{12})\/senden$/)) && POST) return sende(res, 200, await engine.entwurfSenden(tid, x[1], A, await lies(req))), true;
      if ((x = q.match(/^\/office\/entwurf\/(e[0-9a-f]{12})\/verwerfen$/)) && POST) return sende(res, 200, engine.entwurfVerwerfen(tid, x[1], A)), true;
      if (q === "/audit" && !POST) return sende(res, 200, { eintraege: engine.auditLesen(tid, Math.min(2000, Number(url.searchParams.get("n")) || 300)), pruefung: engine.auditPruefen(tid) }), true;
      if (q === "/kosten" && !POST) return sende(res, 200, engine.kosten(tid)), true;
      if (q === "/einstellungen" && POST) {
        const b = await lies(req);
        // Limits und Politik setzt nur der Betreiber; der Kunde darf nur den Namen aendern
        if (w.rolle !== "admin") { delete b.limits; delete b.politik; }
        return sende(res, 200, { mandant: engine.mandantEinstellungen(tid, b, A) }), true;
      }
      if (q === "/smtp" && POST) return sende(res, 200, { smtp: engine.smtpSetzen(tid, (await lies(req)).smtp || null, A) }), true;
      if (q === "/geheimnisse" && !POST) return sende(res, 200, { geheimnisse: engine.geheimNamen(tid) }), true;
      if (q === "/geheimnisse" && POST) { const b = await lies(req); engine.geheimSetzen(tid, b.name, b.wert, A); return sende(res, 200, { ok: true }), true; }
      if (q === "/export" && !POST) return sende(res, 200, engine.exportieren(tid)), true;
      if (q === "/token" && POST) { if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true; return sende(res, 200, { token: engine.tokenNeu(tid, A) }), true; }
      if (q === "/loeschen" && POST) { if (w.rolle !== "admin") return sende(res, 403, { error: "Nur Betreiber" }), true; return sende(res, 200, engine.mandantLoeschen(tid, (await lies(req)).bestaetigung, A)), true; }
      return sende(res, 404, { error: "Unbekannt" }), true;
    } catch (e) {
      const code = [400, 403, 404, 409, 413, 423, 502].includes(e.code) ? e.code : 400;
      sende(res, code, { error: String(e.message || e).slice(0, 400) });
      return true;
    }
  }
  return { handle, wer };
}

module.exports = { createHttp };
