/* =====================================================================
   NEMESIS INTEGRATIONSVERWALTUNG  (app/agenten/integrationen/index.js)
   Jede externe Engine ist ein austauschbares Modul mit: META, adapter(cfg).test()
   - einzeln aktivieren/deaktivieren, Adresse wechseln (z.B. Worker-PC), ohne den Rest zu beruehren
   - Schluessel verschluesselt (Tresor), nie im Klartext zurueckgegeben
   - Status: aus | nicht_konfiguriert | ok | warnung | fehler  (+ Meldung + Loesungshinweis)
   - Gesundheitspruefung aktiver Integrationen in festem Abstand (fuer Systemstatus/Self-Healing)
   ===================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const { pruefeUrl } = require("./basis.js");
const W = require("./worker.js");

const MODULE = {
  omniroute: require("./omniroute.js"),
  openhands: require("./openhands.js"),
  openclaw: require("./openclaw.js"),
};

function createIntegrationen(opt) {
  opt = opt || {};
  const datei = opt.datei;
  const T = opt.tresor;
  const jetzt = opt.jetzt || (() => Date.now());
  let K = {};
  try { if (datei) K = JSON.parse(fs.readFileSync(datei, "utf8")); } catch (e) {}
  const zustand = {}; // id -> letzter Test
  // Ein Worker-Server bedient OpenHands und OpenClaw: eine Verbindung, ein Schluessel
  const relay = W.createRelay(opt.relay || {});
  const relays = { openhands: relay, openclaw: relay };
  const istWorker = (id) => !!(K[id] && K[id].extra && K[id].extra.modus === "worker");
  const speichern = () => { if (!datei) return; fs.mkdirSync(path.dirname(datei), { recursive: true }); const t = datei + ".tmp"; fs.writeFileSync(t, JSON.stringify(K, null, 1), { mode: 0o600 }); fs.renameSync(t, datei); };
  const modul = (id) => { const m = MODULE[id]; if (!m) throw Object.assign(new Error("Unbekannte Integration: " + id), { code: 404 }); return m; };

  /** Konfiguration inkl. entschluesseltem Token (nur intern) */
  function konfig(id) {
    modul(id); const c = K[id] || {};
    const k = Object.assign({}, c.extra || {}, { url: c.url || "", aktiv: !!c.aktiv, token: c.token && T ? T.auf(c.token, "integration:" + id) : "" });
    delete k.workerHash;
    if (istWorker(id) && relays[id]) { k.relay = relays[id]; k.url = k.url || "worker"; }
    return k;
  }
  function oeffentlich(id) {
    const m = modul(id), c = K[id] || {}, z = zustand[id] || null;
    return {
      id, name: m.META.name, rolle: m.META.rolle, lizenz: m.META.lizenz, quelle: m.META.quelle, getestetMit: m.META.getestetMit, start: m.META.start,
      felder: m.META.felder, url: c.url || "", standardUrl: m.META.standardUrl, aktiv: !!c.aktiv, tokenGesetzt: !!c.token,
      extra: Object.assign({}, c.extra || {}, { workerHash: undefined }), workerFaehig: !!relays[id],
      modus: istWorker(id) ? "worker" : "direkt", worker: relays[id] ? Object.assign(relays[id].status(), { eingerichtet: !!(c.extra && c.extra.workerHash) }) : null,
      status: !c.aktiv ? "aus" : !c.url && !istWorker(id) ? "nicht_konfiguriert" : z ? z.status : "ungeprueft",
      letzterTest: z, geaendert: c.geaendert || null,
    };
  }
  function liste() { return Object.keys(MODULE).map(oeffentlich); }

  function setze(id, b, akteur) {
    modul(id); b = b || {};
    const c = Object.assign({}, K[id] || {});
    if (b.url !== undefined) c.url = b.url ? pruefeUrl(b.url) : "";
    if (b.token === null || b.token === "") c.token = null;
    else if (typeof b.token === "string") { if (!T) throw new Error("Kein Tresor"); c.token = T.zu(b.token.trim(), "integration:" + id); }
    if (b.aktiv !== undefined) {
      if (b.aktiv && !c.url && !(c.extra && c.extra.modus === "worker")) throw Object.assign(new Error("Erst eine Adresse eintragen"), { code: 400 });
      c.aktiv = !!b.aktiv;
    }
    if (b.extra && typeof b.extra === "object") { const x = Object.assign({}, b.extra); delete x.workerHash; delete x.modus; c.extra = Object.assign({}, c.extra || {}, x); }
    c.geaendert = { von: akteur || "admin", am: new Date(jetzt()).toISOString() };
    K[id] = c; delete zustand[id]; speichern();
    if (opt.protokoll) opt.protokoll(akteur || "admin", "integration." + id + ".geaendert", { url: c.url, aktiv: c.aktiv, tokenGesetzt: !!c.token });
    return oeffentlich(id);
  }

  /** Worker-Schluessel erzeugen (nur einmal sichtbar) und Integration auf "ueber Worker" stellen */
  // Gilt fuer alle Worker-faehigen Integrationen zugleich (OpenHands + OpenClaw laufen auf demselben Worker)
  function workerVerbinden(id, akteur) {
    if (!relays[id]) throw Object.assign(new Error("Diese Integration unterstuetzt keinen Worker"), { code: 400 });
    const { schluessel, hash } = W.neuerSchluessel();
    for (const x of Object.keys(relays)) {
      const c = Object.assign({}, K[x] || {}); c.extra = Object.assign({}, c.extra || {}, { modus: "worker", workerHash: hash }); c.aktiv = true;
      c.geaendert = { von: akteur || "admin", am: new Date(jetzt()).toISOString() };
      K[x] = c; delete zustand[x];
      if (opt.protokoll) opt.protokoll(akteur || "admin", "integration." + x + ".worker_verbunden", {});
    }
    speichern();
    return { schluessel, integration: oeffentlich(id) };
  }
  function workerTrennen(id, akteur) {
    for (const x of Object.keys(relays)) {
      if (!istWorker(x)) continue;
      const c = Object.assign({}, K[x] || {}); c.extra = Object.assign({}, c.extra || {}); delete c.extra.workerHash; delete c.extra.modus; c.aktiv = false;
      K[x] = c; delete zustand[x];
      if (opt.protokoll) opt.protokoll(akteur || "admin", "integration." + x + ".worker_getrennt", {});
    }
    speichern();
    return oeffentlich(id);
  }
  /** Fuer die oeffentlichen Routen /worker/*: welcher Worker gehoert zu diesem Schluessel? */
  function workerZuSchluessel(token) {
    for (const id of Object.keys(relays)) { const c = K[id]; if (c && c.extra && c.extra.modus === "worker" && W.schluesselPasst(token, c.extra.workerHash)) return { id, relay: relays[id] }; }
    return null;
  }
  async function teste(id) {
    const m = modul(id), c = konfig(id);
    if (!c.url) return (zustand[id] = { status: "nicht_konfiguriert", meldung: "Keine Adresse eingetragen.", hilfe: "Standard: " + m.META.standardUrl, zeit: new Date(jetzt()).toISOString(), schritte: [] });
    let r;
    try { r = await m.adapter(c).test(); } catch (e) { r = { status: "fehler", meldung: String(e.message || e), schritte: [] }; }
    r.zeit = new Date(jetzt()).toISOString();
    zustand[id] = r;
    return r;
  }
  function adapter(id) {
    const c = konfig(id);
    if (!c.aktiv) throw Object.assign(new Error(modul(id).META.name + " ist deaktiviert (Zentrale → Integrationen)"), { code: 423 });
    if (!c.url && !c.relay) throw Object.assign(new Error(modul(id).META.name + " ist nicht eingerichtet"), { code: 423 });
    return modul(id).adapter(c);
  }
  // Gesundheitspruefung aktiver Integrationen (nur aktive, nacheinander)
  let uhr = null;
  if (opt.pruefIntervallMs) {
    uhr = setInterval(async () => { for (const id of Object.keys(MODULE)) if (K[id] && K[id].aktiv && K[id].url) { try { await teste(id); } catch (e) {} } }, opt.pruefIntervallMs);
    if (uhr.unref) uhr.unref();
  }
  return { liste, oeffentlich, setze, teste, konfig, adapter, workerVerbinden, workerTrennen, workerZuSchluessel, stop: () => uhr && clearInterval(uhr), MODULE };
}

module.exports = { createIntegrationen, MODULE };
