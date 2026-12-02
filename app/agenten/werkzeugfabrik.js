/* =====================================================================
   WERKZEUG-FABRIK (Masterplan Phase 6: Skill Factory + Skill Registry)  ·  app/agenten/werkzeugfabrik.js
   Agenten (oder Menschen) bauen neue Werkzeuge: eine JavaScript-Funktion  eingabe -> ergebnis.
   Ablauf: Entwurf (Version) -> automatische Tests -> Freigabe NUR durch einen Menschen -> nutzbar.
   Danach: Versionen, Zurueck auf eine fruehere freigegebene Version, Deaktivieren, Export/Import.

   Sicherheit (im Code, nicht im Prompt):
   - Der Code laeuft NIE im Server-Prozess: eigener Kindprozess (Node-Permission-Model: kein Dateisystem,
     keine weiteren Prozesse/Worker; 64 MB Speicher; harte Zeitgrenze), darin ein leerer vm-Kontext ohne
     require/process/fetch/Timer und ohne Code-Erzeugung aus Strings. Eingabe/Ausgabe nur als JSON.
   - Eigene Werkzeuge haben keine Nebenwirkungen (Art "lesen"): Sie rechnen, wandeln und pruefen Daten.
   - Ein Agent kann Werkzeuge bauen und testen, aber nie freigeben und sich nie selbst Rechte darauf geben.
     Rechte vergibt der Mensch im Avatar Studio. Jede Freigabe steht mit Code-Hash im Audit.
   - Werkzeuge gehoeren einem Mandanten (keine Weitergabe zwischen Kunden ausser per Export/Import).
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const cp = require("child_process");
const path = require("path");
const fs = require("fs");

const NAME_RE = /^[a-z][a-z0-9_]{2,30}$/;
const PRAEFIX = "x_";
const MAX_CODE = 50000, MAX_TESTS = 20, MAX_VERSIONEN = 30, MAX_WERKZEUGE = 100, ZEIT_MS = 5000, MAX_AUSGABE = 200000;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();

/** Kanonische JSON-Form fuer Vergleiche (Schluessel sortiert) */
function kanon(x) {
  if (Array.isArray(x)) return "[" + x.map(kanon).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + kanon(x[k])).join(",") + "}";
  return JSON.stringify(x === undefined ? null : x);
}

/* ---------- Ausfuehrung im isolierten Kindprozess ---------- */
function arbeiterMain() {
  const vm = require("vm");
  let roh = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => { roh += c; });
  process.stdin.on("end", async () => {
    const aus = (o) => { try { process.stdout.write(JSON.stringify(o)); } catch (e) { process.stdout.write('{"ok":false,"fehler":"Ergebnis nicht als JSON darstellbar"}'); } };
    try {
      const { code, eingabe } = JSON.parse(roh);
      const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
      vm.runInContext("var module = { exports: {} }; var exports = module.exports; var __logs = []; var console = { log: function () { if (__logs.length < 50) __logs.push(Array.prototype.map.call(arguments, function (a) { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch (e) { return String(a); } }).join(' ').slice(0, 500)); } };", ctx, { timeout: 500 });
      vm.runInContext(String(code), ctx, { timeout: 2000, filename: "werkzeug.js" });
      // Eingabe als JSON-Text in den Kontext geben: keine Host-Objekte im Kontext
      const wert = await vm.runInContext("(function (t) { var f = module.exports; if (typeof f !== 'function' && f && typeof f.run === 'function') f = f.run; if (typeof f !== 'function') throw new Error('module.exports muss eine Funktion sein'); return Promise.resolve(f(JSON.parse(t))).then(function (r) { return JSON.stringify(r === undefined ? null : r); }); })", ctx, { timeout: 500 })(JSON.stringify(eingabe === undefined ? null : eingabe));
      const logs = JSON.parse(vm.runInContext("JSON.stringify(__logs)", ctx, { timeout: 500 }));
      aus({ ok: true, wert: JSON.parse(wert), logs });
    } catch (e) { aus({ ok: false, fehler: String((e && e.message) || e).slice(0, 500) }); }
  });
}
function arbeiterArgs() {
  const f = process.allowedNodeEnvironmentFlags;
  const perm = f.has("--permission") ? ["--permission"] : f.has("--experimental-permission") ? ["--experimental-permission"] : [];
  return perm.concat(["--max-old-space-size=64", "-e", "(" + arbeiterMain.toString() + ")()"]);
}
const ISOLATION = (() => { const f = process.allowedNodeEnvironmentFlags; return f.has("--permission") || f.has("--experimental-permission") ? "Kindprozess mit Node-Permission-Model + vm-Kontext" : "Kindprozess + vm-Kontext (Node ohne Permission-Model)"; })();

/** Fuehrt Werkzeug-Code mit einer Eingabe aus. Liefert { ok, wert?, fehler?, logs?, ms } */
function ausfuehren(code, eingabe, ms) {
  return new Promise((fertig) => {
    const t0 = Date.now();
    let roh = "", err = "", ende = false;
    const k = cp.spawn(process.execPath, arbeiterArgs(), { env: {}, stdio: ["pipe", "pipe", "pipe"] });
    const uhr = setTimeout(() => { if (!ende) { ende = true; try { k.kill("SIGKILL"); } catch (e) {} fertig({ ok: false, fehler: "Zeitlimit (" + Math.round((ms || ZEIT_MS) / 1000) + " s) ueberschritten", ms: Date.now() - t0 }); } }, ms || ZEIT_MS);
    k.stdout.on("data", (c) => { roh += c; if (roh.length > MAX_AUSGABE && !ende) { ende = true; clearTimeout(uhr); try { k.kill("SIGKILL"); } catch (e) {} fertig({ ok: false, fehler: "Ergebnis zu gross (max. 200 KB)", ms: Date.now() - t0 }); } });
    k.stderr.on("data", (c) => { if (err.length < 2000) err += c; });
    k.on("error", (e) => { if (!ende) { ende = true; clearTimeout(uhr); fertig({ ok: false, fehler: "Start fehlgeschlagen: " + e.message, ms: Date.now() - t0 }); } });
    k.on("close", () => {
      if (ende) return; ende = true; clearTimeout(uhr);
      let r; try { r = JSON.parse(roh); } catch (e) { r = { ok: false, fehler: "Werkzeug abgestuerzt" + (/heap|memory/i.test(err) ? " (Speichergrenze 64 MB)" : "") }; }
      r.ms = Date.now() - t0; fertig(r);
    });
    k.stdin.on("error", () => {});
    k.stdin.end(JSON.stringify({ code: String(code), eingabe }));
  });
}

/* ---------- Register pro Mandant ---------- */
function createFabrik(d) {
  // d: { datei(tid,n), liesJson, schreibJson, audit, melde, eingebaut: Set der eingebauten Werkzeugnamen }
  const ordner = (tid) => { const p = d.datei(tid, "werkzeugfabrik"); fs.mkdirSync(p, { recursive: true }); return p; };
  const datei = (tid, name) => { if (!NAME_RE.test(String(name))) throw Object.assign(new Error("Ungueltiger Werkzeugname (a-z, 0-9, _; 3-31 Zeichen, beginnt mit Buchstabe)"), { code: 400 }); return path.join(ordner(tid), name + ".json"); };
  const laden = (tid, name) => d.liesJson(datei(tid, name), null);
  const speichern = (tid, w) => d.schreibJson(datei(tid, w.name), w);
  const ohnePraefix = (n) => String(n || "").replace(/^x_/, "");

  function oeffentlich(w) {
    const akt = w.versionen.find((v) => v.v === w.aktiv) || null;
    return { name: w.name, werkzeug: PRAEFIX + w.name, titel: w.titel, beschreibung: w.beschreibung, args: w.args, erstellt: w.erstellt, von: w.von,
      aktiv: w.aktiv, status: w.aktiv ? "freigegeben" : w.versionen.length && w.versionen[w.versionen.length - 1].test.ok ? "getestet" : "entwurf",
      neueste: w.versionen.length ? w.versionen[w.versionen.length - 1].v : null, aktiveVersion: akt ? { v: akt.v, hash: akt.hash, freigegebenVon: akt.freigegebenVon, freigegebenAm: akt.freigegebenAm } : null,
      versionen: w.versionen.map((v) => ({ v: v.v, erstellt: v.erstellt, von: v.von, hash: v.hash, code: v.code, tests: v.tests, test: v.test, freigegebenAm: v.freigegebenAm || null, freigegebenVon: v.freigegebenVon || null })) };
  }
  function liste(tid) {
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^[a-z][a-z0-9_]{2,30}\.json$/.test(x)); } catch (e) {}
    return f.map((x) => d.liesJson(path.join(ordner(tid), x), null)).filter(Boolean).map(oeffentlich).sort((a, b) => a.name.localeCompare(b.name));
  }
  function holen(tid, name) { const w = laden(tid, ohnePraefix(name)); if (!w) throw Object.assign(new Error("Werkzeug nicht gefunden"), { code: 404 }); return w; }

  async function testen(code, tests) {
    const faelle = [];
    for (const t of tests) {
      const r = await ausfuehren(code, t.eingabe);
      const ok = r.ok && kanon(r.wert) === kanon(t.erwartet);
      faelle.push({ ok, eingabe: t.eingabe, erwartet: t.erwartet, erhalten: r.ok ? r.wert : null, fehler: r.ok ? (ok ? "" : "Ergebnis weicht ab") : r.fehler, ms: r.ms });
    }
    return { ok: faelle.length > 0 && faelle.every((f) => f.ok), faelle, zeit: iso() };
  }

  /** Neue Version anlegen (Agent oder Mensch) und sofort testen. Nie automatisch freigegeben. */
  async function entwurf(tid, b, akteur) {
    b = b || {};
    const name = ohnePraefix(String(b.name || "").trim().toLowerCase());
    if (!NAME_RE.test(name)) throw Object.assign(new Error("Ungueltiger Werkzeugname (a-z, 0-9, _; 3-31 Zeichen, beginnt mit Buchstabe)"), { code: 400 });
    if (d.eingebaut.has(name) || d.eingebaut.has(PRAEFIX + name)) throw Object.assign(new Error("Name gehoert einem eingebauten Werkzeug"), { code: 400 });
    const code = String(b.code || "");
    if (code.trim().length < 20) throw Object.assign(new Error("Code fehlt (module.exports = function (eingabe) { ... })"), { code: 400 });
    if (code.length > MAX_CODE) throw Object.assign(new Error("Code zu lang (max. 50 KB)"), { code: 400 });
    const tests = (Array.isArray(b.tests) ? b.tests : []).slice(0, MAX_TESTS).filter((t) => t && typeof t === "object" && "eingabe" in t && "erwartet" in t).map((t) => ({ eingabe: t.eingabe, erwartet: t.erwartet }));
    if (!tests.length) throw Object.assign(new Error("Mindestens ein Test noetig: [{\"eingabe\":...,\"erwartet\":...}]"), { code: 400 });
    let w = laden(tid, name);
    if (!w) {
      if (liste(tid).length >= MAX_WERKZEUGE) throw Object.assign(new Error("Zu viele eigene Werkzeuge (max. " + MAX_WERKZEUGE + ")"), { code: 429 });
      w = { name, titel: "", beschreibung: "", args: "", erstellt: iso(), von: akteur, aktiv: null, versionen: [] };
    }
    w.titel = kurz(b.titel || w.titel || name, 80); w.beschreibung = kurz(b.beschreibung || w.beschreibung, 600); w.args = kurz(b.args || w.args || "{}", 400);
    const v = { v: (w.versionen.length ? w.versionen[w.versionen.length - 1].v : 0) + 1, erstellt: iso(), von: akteur, code, hash: sha(code), tests, test: await testen(code, tests) };
    w.versionen.push(v);
    if (w.versionen.length > MAX_VERSIONEN) w.versionen = w.versionen.filter((x) => x.v === w.aktiv || x.freigegebenAm).concat(w.versionen.filter((x) => x.v !== w.aktiv && !x.freigegebenAm).slice(-10)).sort((a, b2) => a.v - b2.v);
    speichern(tid, w);
    d.audit(tid, akteur, "werkzeug.entwurf", { werkzeug: name, version: v.v, hash: v.hash, testsOk: v.test.ok, tests: tests.length });
    if (v.test.ok && String(akteur).startsWith("agent:")) d.melde({ mandant: tid, status: "freigabe", agent: "Werkzeug-Fabrik", ziel: "Neues Werkzeug " + PRAEFIX + name, ergebnis: "Version " + v.v + " besteht alle Tests und wartet auf deine Freigabe." });
    return oeffentlich(w);
  }
  async function nachtesten(tid, name, version, akteur) {
    const w = holen(tid, name); const v = w.versionen.find((x) => x.v === Number(version)); if (!v) throw Object.assign(new Error("Version nicht gefunden"), { code: 404 });
    v.test = await testen(v.code, v.tests); speichern(tid, w);
    d.audit(tid, akteur, "werkzeug.getestet", { werkzeug: w.name, version: v.v, ok: v.test.ok });
    return oeffentlich(w);
  }
  /** Nur Menschen (die HTTP-API ruft das mit dem menschlichen Akteur auf; Agenten-Werkzeuge haben keinen Zugang) */
  function freigeben(tid, name, version, akteur) {
    if (String(akteur).startsWith("agent:")) throw Object.assign(new Error("Agenten koennen Werkzeuge nicht freigeben"), { code: 403 });
    const w = holen(tid, name); const v = w.versionen.find((x) => x.v === Number(version));
    if (!v) throw Object.assign(new Error("Version nicht gefunden"), { code: 404 });
    if (!v.test || !v.test.ok) throw Object.assign(new Error("Erst freigeben, wenn alle Tests bestanden sind"), { code: 409 });
    v.freigegebenAm = iso(); v.freigegebenVon = akteur; w.aktiv = v.v; speichern(tid, w);
    d.audit(tid, akteur, "werkzeug.freigegeben", { werkzeug: w.name, version: v.v, hash: v.hash });
    return oeffentlich(w);
  }
  function deaktivieren(tid, name, akteur) {
    const w = holen(tid, name); const alt = w.aktiv; w.aktiv = null; speichern(tid, w);
    d.audit(tid, akteur, "werkzeug.deaktiviert", { werkzeug: w.name, version: alt });
    return oeffentlich(w);
  }
  function loeschen(tid, name, akteur) {
    const w = holen(tid, name); fs.unlinkSync(datei(tid, w.name));
    d.audit(tid, akteur, "werkzeug.geloescht", { werkzeug: w.name });
    return { ok: true };
  }
  function exportieren(tid, name) {
    const w = holen(tid, name); const v = w.versionen.find((x) => x.v === w.aktiv) || w.versionen[w.versionen.length - 1];
    return { format: "nemesis-werkzeug-1", name: w.name, titel: w.titel, beschreibung: w.beschreibung, args: w.args, code: v.code, tests: v.tests, hash: v.hash };
  }
  /** Import = neuer Entwurf: wird neu getestet und muss wieder freigegeben werden */
  async function importieren(tid, j, akteur) {
    if (!j || j.format !== "nemesis-werkzeug-1") throw Object.assign(new Error("Keine NEMESIS-Werkzeugdatei"), { code: 400 });
    return entwurf(tid, j, akteur);
  }

  /** Fuer die Engine: eigenes Werkzeug als normales Werkzeug (nur freigegebene Version) */
  function alsWerkzeug(tid, werkzeugName) {
    if (!String(werkzeugName).startsWith(PRAEFIX)) return null;
    let w; try { w = laden(tid, ohnePraefix(werkzeugName)); } catch (e) { return null; }
    if (!w || !w.aktiv) return null;
    const v = w.versionen.find((x) => x.v === w.aktiv); if (!v) return null;
    return { name: PRAEFIX + w.name, art: "lesen", kategorie: "Eigene Werkzeuge", eigen: true, timeoutMs: ZEIT_MS + 2000, text: w.beschreibung || w.titel, args: w.args || "{}",
      run: async (_ctx, args) => { const r = await ausfuehren(v.code, args); if (!r.ok) throw new Error(r.fehler); return { ergebnis: r.wert, logs: r.logs && r.logs.length ? r.logs : undefined, version: v.v }; } };
  }

  return { liste, holen: (t, n) => oeffentlich(holen(t, n)), entwurf, nachtesten, freigeben, deaktivieren, loeschen, exportieren, importieren, alsWerkzeug, ISOLATION };
}

module.exports = { createFabrik, ausfuehren, kanon, PRAEFIX, NAME_RE, ISOLATION };
