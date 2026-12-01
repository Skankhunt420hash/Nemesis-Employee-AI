/* =====================================================================
   WORKER-VERBINDUNG (z.B. Oracle-Server) ohne offene Ports beim Worker.
   Der Worker holt Anfragen selbst ab (ausgehende HTTPS-Verbindung zu NEMESIS):
     POST /worker/abholen  (Bearer nxw_...)  -> naechste Anfragen (Long-Poll, max. 25 s), zugleich Lebenszeichen
     POST /worker/antwort  (Bearer nxw_...)  -> Ergebnis einer Anfrage
   NEMESIS leitet nur dokumentierte Pfade (OpenHands, OpenClaw) weiter (Freigabeliste); der Worker prueft dieselbe Liste.
   OpenHands- und OpenClaw-Schluessel bleiben auf dem Worker. Der Worker-Schluessel taugt fuer nichts anderes.
   ===================================================================== */
"use strict";
const crypto = require("crypto");

// Dokumentierte Pfade je Ziel auf dem Worker:
//   openhands: OpenHands Agent Server (docs/integrationen/openhands-endpunkte.md)
//   openclaw:  OpenClaw Gateway (docs/gateway/health.md, tools-invoke-http-api.md, openai-http-api.md)
const ERLAUBT = [/^\/alive$/, /^\/ready$/, /^\/health$/, /^\/server_info$/, /^\/api\/conversations(\/[A-Za-z0-9_.\/-]*)?(\?[A-Za-z0-9_=&%.-]*)?$/];
const ERLAUBT_OPENCLAW = [/^\/healthz$/, /^\/readyz$/, /^\/tools\/invoke$/, /^\/v1\/chat\/completions$/, /^\/v1\/models$/];
const ZIELE = { openhands: ERLAUBT, openclaw: ERLAUBT_OPENCLAW };
const pfadErlaubt = (p, ziel) => typeof p === "string" && !p.includes("..") && (ZIELE[ziel || "openhands"] || []).some((r) => r.test(p));
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

function createRelay(opt) {
  opt = opt || {};
  const warteschlange = [];          // { id, ziel, methode, pfad, body, ohneSchluessel }
  const offen = new Map();           // id -> { ok, timer }
  const abholer = [];                // wartende Long-Polls: fn(auftraege)
  let zuletzt = null, info = null;

  function geben() {
    while (abholer.length && warteschlange.length) { const f = abholer.shift(); f(warteschlange.splice(0, 5)); }
  }
  /** Anfrage ueber den Worker; gleiche Form wie basis.anfrage(): { status, j, text, kopf } */
  function anfrage(methode, pfad, o) {
    o = o || {};
    const ziel = o.ziel || "openhands";
    if (!pfadErlaubt(pfad, ziel)) return Promise.reject(new Error("Pfad fuer den Worker nicht freigegeben: " + pfad));
    if (!verbunden()) return Promise.reject(Object.assign(new Error("Worker ist nicht verbunden (letztes Lebenszeichen: " + (zuletzt ? new Date(zuletzt).toLocaleString("de-CH") : "nie") + ")"), { code: "ECONNREFUSED" }));
    const id = crypto.randomBytes(8).toString("hex");
    return new Promise((ok, nein) => {
      const timer = setTimeout(() => { offen.delete(id); const i = warteschlange.findIndex((a) => a.id === id); if (i >= 0) warteschlange.splice(i, 1); nein(Object.assign(new Error("Zeitlimit: Worker hat nicht geantwortet"), { name: "AbortError" })); }, o.ms || 30000);
      offen.set(id, { ok, timer });
      warteschlange.push({ id, ziel, methode, pfad, body: o.body === undefined ? null : o.body, ohneSchluessel: !!o.ohneSchluessel });
      geben();
    });
  }
  function abholen(meldung) {
    zuletzt = Date.now(); if (meldung && typeof meldung === "object") info = { version: String(meldung.version || "").slice(0, 40), system: String(meldung.system || "").slice(0, 80) };
    if (warteschlange.length) return Promise.resolve(warteschlange.splice(0, 5));
    return new Promise((ok) => {
      const f = (a) => { clearTimeout(t); ok(a); };
      const t = setTimeout(() => { const i = abholer.indexOf(f); if (i >= 0) abholer.splice(i, 1); ok([]); }, opt.pollMs || 25000);
      abholer.push(f);
    });
  }
  function antwort(b) {
    zuletzt = Date.now();
    const w = offen.get(String(b && b.id)); if (!w) return false;
    offen.delete(b.id); clearTimeout(w.timer);
    const text = String(b.text == null ? "" : b.text).slice(0, 2000000); let j = null; try { j = JSON.parse(text); } catch (e) {}
    const kopf = (b.kopf && typeof b.kopf === "object") ? b.kopf : {};
    w.ok({ status: Number(b.status) || 0, j, text: text.slice(0, 4000), volltext: text, kopf: (n) => kopf[String(n).toLowerCase()] || null });
    return true;
  }
  const verbunden = () => !!zuletzt && Date.now() - zuletzt < (opt.verbundenMs || 70000);
  return { anfrage, abholen, antwort, verbunden, status: () => ({ verbunden: verbunden(), zuletzt: zuletzt ? new Date(zuletzt).toISOString() : null, info, wartend: warteschlange.length }) };
}

/** Worker-Schluessel: nur der Hash wird gespeichert */
function neuerSchluessel() { const t = "nxw_" + crypto.randomBytes(24).toString("base64url"); return { schluessel: t, hash: sha(t) }; }
function schluesselPasst(token, hash) {
  if (!hash || !/^nxw_[A-Za-z0-9_-]{20,}$/.test(String(token || ""))) return false;
  const a = Buffer.from(sha(token)), b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { createRelay, neuerSchluessel, schluesselPasst, pfadErlaubt, ERLAUBT, ERLAUBT_OPENCLAW, ZIELE };
