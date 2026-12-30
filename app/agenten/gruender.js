/* =====================================================================
   GRUENDER (Venture Studio)  ·  app/agenten/gruender.js
   Ideen-Pipeline eines Gruender-CEOs: Ideen mit Problem, Zielgruppe, Loesung, Umsatzmodell,
   Konkurrenz, Risiken und ehrlicher Bewertung (1-10). Quellen werden als "belegt" markiert,
   wenn der Agent sie im selben Auftrag wirklich mit web_lesen gelesen hat (aus dem Protokoll).
   Gruendungen (neue Firma = neuer Mandant) und Einstellungen laufen in engine.js und brauchen
   immer die Freigabe des Inhabers.
   ===================================================================== */
"use strict";
const crypto = require("crypto");

const KRITERIEN = { markt: "Marktgroesse/Nachfrage", zahlungsbereitschaft: "Zahlungsbereitschaft", machbarkeit: "Machbarkeit mit NEMESIS-Agenten", vorsprung: "Vorsprung gegenueber Konkurrenz" };
const STATUS = ["neu", "favorit", "verworfen", "gegruendet"];
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const note = (x) => { const n = Math.round(Number(x)); return n >= 1 && n <= 10 ? n : null; };

function createGruender(d) {
  // d: { datei(tid, name), liesJson, schreibJson, audit, jetzt }
  const jetzt = d.jetzt || (() => Date.now());
  const iso = () => new Date(jetzt()).toISOString();
  const f = (tid) => d.datei(tid, "ideen.json");
  const laden = (tid) => { const x = d.liesJson(f(tid), null); return x && Array.isArray(x.ideen) ? x : { ideen: [] }; };
  const speichernDatei = (tid, x) => d.schreibJson(f(tid), x);

  /** gelesen: Liste der URLs, die im Auftrag wirklich mit web_lesen geladen wurden */
  function speichern(tid, b, akteur, gelesen) {
    b = b || {};
    const titel = kurz(String(b.titel || "").trim(), 120); if (titel.length < 3) throw new Error("titel fehlt");
    const bew = {}; for (const k of Object.keys(KRITERIEN)) { const n = note((b.bewertung || {})[k]); if (n == null) throw new Error("bewertung." + k + " fehlt (1-10)"); bew[k] = n; }
    const gesamt = Math.round((Object.values(bew).reduce((s, n) => s + n, 0) / 4) * 10) / 10;
    const gl = new Set((gelesen || []).map((u) => String(u).replace(/\/+$/, "")));
    const quellen = (Array.isArray(b.quellen) ? b.quellen : []).slice(0, 12).map((u) => kurz(u, 400)).filter((u) => /^https?:\/\//.test(u))
      .map((u) => ({ url: u, belegt: gl.has(u.replace(/\/+$/, "")) }));
    const x = laden(tid);
    const alt = x.ideen.find((i) => i.titel.toLowerCase() === titel.toLowerCase() && i.status !== "gegruendet");
    const idee = Object.assign(alt || { id: "i" + crypto.randomBytes(5).toString("hex"), erstellt: iso(), status: "neu" }, {
      titel, problem: kurz(b.problem, 1500), zielgruppe: kurz(b.zielgruppe, 600), loesung: kurz(b.loesung, 2000), umsatzmodell: kurz(b.umsatzmodell, 800),
      preis: kurz(b.preis, 200), konkurrenz: kurz(b.konkurrenz, 1500), risiken: kurz(b.risiken, 1500), ersteSchritte: kurz(b.ersteSchritte, 1500),
      bewertung: bew, gesamt, quellen, belegteQuellen: quellen.filter((q) => q.belegt).length, von: kurz(akteur, 80), geaendert: iso(),
    });
    if (!alt) { x.ideen.push(idee); if (x.ideen.length > 300) x.ideen = x.ideen.filter((i) => i.status !== "verworfen").slice(-300); }
    speichernDatei(tid, x);
    d.audit(tid, akteur, alt ? "idee.aktualisiert" : "idee.neu", { idee: idee.id, titel, gesamt, belegt: idee.belegteQuellen });
    return { idee, aktualisiert: !!alt };
  }
  function liste(tid, o) {
    o = o || {};
    let l = laden(tid).ideen.slice();
    if (o.status) l = l.filter((i) => i.status === o.status);
    return l.sort((a, b) => b.gesamt - a.gesamt || (b.geaendert > a.geaendert ? 1 : -1));
  }
  function holen(tid, id) { const i = laden(tid).ideen.find((x) => x.id === id); if (!i) throw Object.assign(new Error("Idee nicht gefunden"), { code: 404 }); return i; }
  function status(tid, id, st, akteur, extra) {
    if (!STATUS.includes(st)) throw Object.assign(new Error("Status ungueltig"), { code: 400 });
    const x = laden(tid); const i = x.ideen.find((y) => y.id === id); if (!i) throw Object.assign(new Error("Idee nicht gefunden"), { code: 404 });
    if (i.status === "gegruendet" && st !== "gegruendet") throw Object.assign(new Error("Idee ist schon gegruendet"), { code: 409 });
    i.status = st; Object.assign(i, extra || {}); i.geaendert = iso(); speichernDatei(tid, x);
    d.audit(tid, akteur, "idee.status", { idee: id, status: st });
    return i;
  }
  return { speichern, liste, holen, status, KRITERIEN };
}

module.exports = { createGruender, KRITERIEN, STATUS };
