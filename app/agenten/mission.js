/* =====================================================================
   MISSIONEN: "Finish My Project" / "Build From My Vision"  ·  app/agenten/mission.js
   Fundament aus Project Singularity: Project Doctor + Infinity Loop + Quality Guardian.

   Project Doctor  : echte Analyse des Projektordners ohne KI (Dateien, Sprachen, Skripte,
                     Abhaengigkeiten, TODO/FIXME, Tests vorhanden?) und echte Build-/Testlaeufe in der Sandbox.
   Infinity Loop   : Auftrag -> Lauf des Entwickler-Agenten -> Quality Guardian -> bei Fehlern
                     Reparaturauftrag mit den echten Pruefausgaben -> ... bis alle Pflicht-Kriterien bestehen.
   Quality Guardian: prueft objektiv (Befehle in der Sandbox, Dateien, Inhalte). Nur er setzt
                     "abgeschlossen". Die Selbsteinschaetzung des Agenten zaehlt nicht.
   Stopp statt Endlosschleife: Iterationslimit, wiederholt identische Fehler (Stagnation), Notaus,
   gestoppter Lauf, Lauf-Fehler ohne Fortschritt -> "blockiert" / "gestoppt", nie "abgeschlossen".
   Zustaende: analyse -> arbeit -> pruefung -> (arbeit ...) -> abgeschlossen | blockiert | gestoppt | fehler
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ENDE = ["abgeschlossen", "blockiert", "gestoppt", "fehler"];
const LAUF_ENDE = ["fertig", "fehler", "gestoppt"];
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();
const MID_RE = /^mi[0-9a-f]{12}$/;
const SPRACHEN = { ".js": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript", ".ts": "TypeScript", ".tsx": "TypeScript", ".jsx": "JavaScript", ".py": "Python", ".html": "HTML", ".css": "CSS", ".json": "JSON", ".md": "Markdown", ".sh": "Shell", ".vue": "Vue", ".svelte": "Svelte" };

/** Kriterium pruefen und normalisieren */
function kriteriumPruefen(k, i) {
  const art = String(k.art || "");
  const out = { id: /^[a-z0-9_-]{1,20}$/i.test(String(k.id || "")) ? String(k.id) : "k" + (i + 1), art, text: kurz(k.text || "", 300), pflicht: k.pflicht !== false };
  if (art === "befehl") {
    const argv = Array.isArray(k.argv) ? k.argv.map(String) : String(k.befehl || "").trim().split(/\s+/).filter(Boolean);
    if (!argv.length) throw Object.assign(new Error("Kriterium " + out.id + ": Befehl fehlt"), { code: 400 });
    out.argv = argv.slice(0, 20); out.text = out.text || "Befehl erfolgreich: " + argv.join(" ");
  } else if (art === "datei" || art === "enthaelt") {
    out.pfad = kurz(k.pfad, 300); if (!out.pfad) throw Object.assign(new Error("Kriterium " + out.id + ": Pfad fehlt"), { code: 400 });
    if (art === "enthaelt") { out.muster = kurz(k.muster || "", 300); if (!out.muster) throw Object.assign(new Error("Kriterium " + out.id + ": Muster fehlt"), { code: 400 }); out.text = out.text || out.pfad + " enthaelt " + out.muster; }
    else out.text = out.text || "Datei vorhanden: " + out.pfad;
  } else throw Object.assign(new Error("Unbekannte Kriterium-Art (befehl, datei, enthaelt)"), { code: 400 });
  return out;
}

function createMissionen(d) {
  // d: { datei, liesJson, schreibJson, audit, melde, laufStarten, laufLaden, stoppe, agentHolen, projektOrdner, sicherer, sandbox, mandanten, notaus, jetzt }
  const jetzt = d.jetzt || (() => Date.now());
  const ordner = (tid) => { const p = d.datei(tid, "missionen"); fs.mkdirSync(p, { recursive: true }); return p; };
  const mDatei = (tid, id) => { if (!MID_RE.test(String(id))) throw Object.assign(new Error("Ungueltige Mission"), { code: 400 }); return path.join(ordner(tid), id + ".json"); };
  const laden = (tid, id) => { const m = d.liesJson(mDatei(tid, id), null); if (!m) throw Object.assign(new Error("Mission nicht gefunden"), { code: 404 }); return m; };
  const speichern = (m) => { m.geaendert = iso(jetzt()); d.schreibJson(mDatei(m.mandant, m.id), m); };
  const log = (m, x) => { m.log.push({ t: iso(jetzt()), x: kurz(x, 600) }); if (m.log.length > 400) m.log = m.log.slice(-400); };
  const kurzform = (m) => ({ id: m.id, titel: m.titel, projekt: m.projekt, agent: m.agentName, status: m.status, iteration: m.iteration, maxIterationen: m.maxIterationen, erstellt: m.erstellt, ende: m.ende || null,
    kriterien: m.kriterien.length, bestanden: m.berichte.length ? m.berichte[m.berichte.length - 1].ergebnisse.filter((e) => e.ok).length : 0 });
  const laufend = new Set();   // Missionen, deren Pruefung/Analyse gerade laeuft (kein doppeltes Ausfuehren)

  function liste(tid) {
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^mi[0-9a-f]{12}\.json$/.test(x)); } catch (e) {}
    return f.map((x) => d.liesJson(path.join(ordner(tid), x), null)).filter(Boolean).sort((a, b) => (a.erstellt < b.erstellt ? 1 : -1)).map(kurzform);
  }

  /* ---------- Project Doctor: echte Analyse ---------- */
  async function diagnose(tid, projekt) {
    const basis = d.projektOrdner(tid, projekt);
    const sprachen = {}, todos = []; let dateien = 0, bytes = 0, testdateien = 0;
    const geh = (dir, tiefe) => {
      if (tiefe > 8 || dateien > 4000) return;
      for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
        if (["node_modules", ".git", ".npm", "dist", "build"].includes(n.name)) continue;
        const f = path.join(dir, n.name);
        if (n.isDirectory()) { geh(f, tiefe + 1); continue; }
        if (!n.isFile()) continue;
        dateien++; const st = fs.statSync(f); bytes += st.size;
        const ext = path.extname(n.name).toLowerCase(); if (SPRACHEN[ext]) sprachen[SPRACHEN[ext]] = (sprachen[SPRACHEN[ext]] || 0) + 1;
        if (/(^|[._-])(test|spec)s?([._-]|$)|^test/i.test(n.name)) testdateien++;
        if (st.size < 512 * 1024 && SPRACHEN[ext] && todos.length < 60) {
          fs.readFileSync(f, "utf8").split("\n").forEach((z, i) => { if (todos.length < 60 && /\b(TODO|FIXME|XXX|HACK)\b/.test(z)) todos.push({ datei: path.relative(basis, f), zeile: i + 1, text: kurz(z.trim(), 160) }); });
        }
      }
    };
    geh(basis, 0);
    let pkg = null; try { pkg = JSON.parse(fs.readFileSync(path.join(basis, "package.json"), "utf8")); } catch (e) {}
    const skripte = pkg && pkg.scripts ? pkg.scripts : {};
    const laeufe = {};
    const sbAn = d.sandbox.modus !== "aus";
    if (sbAn && pkg) {
      const lauf = async (name, argv, netz) => { try { const r = await d.sandbox.fuehreAus({ ordner: basis, argv, netz, timeoutMs: 5 * 60000 }); laeufe[name] = { ok: r.code === 0, code: r.code, ausgabe: kurz((r.stdout || "") + "\n" + (r.stderr || ""), 3000) }; } catch (e) { laeufe[name] = { ok: false, fehler: kurz(e.message, 300) }; } };
      if ((pkg.dependencies || pkg.devDependencies) && !fs.existsSync(path.join(basis, "node_modules"))) await lauf("install", ["npm", "install", "--no-audit", "--no-fund"], true);
      if (skripte.build) await lauf("build", ["npm", "run", "build"], false);
      if (skripte.test) await lauf("test", ["npm", "test"], false);
    }
    return { zeit: iso(jetzt()), dateien, bytes, sprachen, testdateien, readme: fs.existsSync(path.join(basis, "README.md")), paket: pkg ? { name: pkg.name || "", skripte: Object.keys(skripte), abhaengigkeiten: Object.keys(pkg.dependencies || {}).length, devAbhaengigkeiten: Object.keys(pkg.devDependencies || {}).length } : null,
      todos, laeufe, sandbox: sbAn ? "aktiv" : "fehlt (Build/Tests nicht ausfuehrbar)", befunde: [
        ...(!pkg && sprachen.JavaScript ? ["JavaScript ohne package.json"] : []),
        ...(pkg && !skripte.test ? ["Kein Test-Skript (npm test)"] : []),
        ...(pkg && !testdateien ? ["Keine Testdateien gefunden"] : []),
        ...(laeufe.build && !laeufe.build.ok ? ["Build schlaegt fehl"] : []),
        ...(laeufe.test && !laeufe.test.ok ? ["Tests schlagen fehl"] : []),
        ...(todos.length ? [todos.length + " offene TODO/FIXME"] : [])] };
  }

  /* ---------- Quality Guardian: objektive Pruefung ---------- */
  async function guardian(m) {
    const basis = d.projektOrdner(m.mandant, m.projekt), ergebnisse = [];
    for (const k of m.kriterien) {
      try {
        if (k.art === "befehl") {
          if (d.sandbox.modus === "aus") { ergebnisse.push({ id: k.id, ok: false, blockiert: true, beweis: "Keine Sandbox: Befehl nicht ausfuehrbar" }); continue; }
          const netz = k.argv[0] === "npm" && ["install", "ci"].includes(k.argv[1]);
          const r = await d.sandbox.fuehreAus({ ordner: basis, argv: k.argv, netz, timeoutMs: 5 * 60000 });
          ergebnisse.push({ id: k.id, ok: r.code === 0, beweis: kurz("$ " + k.argv.join(" ") + "\n[Exit " + r.code + "]\n" + (r.stdout || "") + (r.stderr ? "\n" + r.stderr : ""), 4000) });
        } else {
          const f = d.sicherer(basis, k.pfad);
          if (!fs.existsSync(f)) { ergebnisse.push({ id: k.id, ok: false, beweis: "Datei fehlt: " + k.pfad }); continue; }
          if (k.art === "datei") { ergebnisse.push({ id: k.id, ok: true, beweis: "Datei vorhanden (" + fs.statSync(f).size + " Bytes)" }); continue; }
          const t = fs.readFileSync(f, "utf8"); let ok;
          try { ok = new RegExp(k.muster, "i").test(t); } catch (e) { ok = t.includes(k.muster); }
          ergebnisse.push({ id: k.id, ok, beweis: ok ? "Muster gefunden" : "Muster nicht gefunden in " + k.pfad });
        }
      } catch (e) { ergebnisse.push({ id: k.id, ok: false, beweis: "Pruefung nicht moeglich: " + kurz(e.message, 300) }); }
    }
    return ergebnisse;
  }

  /* ---------- Ablauf ---------- */
  function neu(tid, b, akteur) {
    b = b || {};
    const ag = d.agentHolen(tid, b.agentId || b.agent); if (!ag) throw Object.assign(new Error("Agent nicht gefunden"), { code: 400 });
    if (!["datei_schreiben", "datei_ersetzen"].some((w) => ag.werkzeuge[w] && ag.werkzeuge[w] !== "aus")) throw Object.assign(new Error("Der Agent darf keine Dateien schreiben (Werkzeug datei_schreiben)"), { code: 400 });
    const projekt = String(b.projekt || "").toLowerCase(); d.projektOrdner(tid, projekt);   // prueft den Namen, legt den Ordner an
    const ziel = kurz(String(b.ziel || "").trim(), 6000); if (ziel.length < 10) throw Object.assign(new Error("Beschreibe das gewuenschte Endergebnis in mindestens einem Satz"), { code: 400 });
    const anforderungen = (Array.isArray(b.anforderungen) ? b.anforderungen : String(b.anforderungen || "").split("\n")).map((x) => kurz(String(x).replace(/^[-*\d.)\s]+/, "").trim(), 400)).filter((x) => x.length > 2).slice(0, 40);
    const kriterien = (Array.isArray(b.kriterien) ? b.kriterien : []).slice(0, 30).map(kriteriumPruefen);
    if (!kriterien.length) throw Object.assign(new Error("Mindestens ein pruefbares Akzeptanzkriterium noetig (z.B. Befehl 'npm test')"), { code: 400 });
    const m = { id: "mi" + crypto.randomBytes(6).toString("hex"), mandant: tid, titel: kurz(b.titel || ziel.split("\n")[0], 120), art: b.art === "vision" ? "vision" : "fertigstellen",
      ziel, anforderungen, kriterien, projekt, agentId: ag.id, agentName: ag.name, status: "analyse", iteration: 0,
      maxIterationen: Math.max(1, Math.min(Number(b.maxIterationen) || 6, 20)), stundenProLauf: Math.max(0.1, Math.min(Number(b.stunden) || 1, 6)),
      mindestensEinLauf: !!b.mindestensEinLauf, diagnose: null, laeufe: [], berichte: [], signaturen: [], log: [], erstellt: iso(jetzt()), ende: null, akteur };
    log(m, "Mission angelegt von " + akteur); speichern(m);
    d.audit(tid, akteur, "mission.angelegt", { mission: m.id, projekt, agent: ag.id, kriterien: kriterien.map((k) => k.id) });
    schritt(tid, m.id).catch((e) => console.warn("[mission] " + e.message));
    return kurzform(m);
  }

  function auftragText(m, letzterBericht) {
    const fehl = letzterBericht ? letzterBericht.ergebnisse.filter((e) => !e.ok) : [];
    return "MISSION (" + (m.art === "vision" ? "Neues Projekt nach Vision" : "Projekt fertigstellen") + "): " + m.titel + "\n\nZIEL:\n" + m.ziel +
      (m.anforderungen.length ? "\n\nANFORDERUNGEN:\n" + m.anforderungen.map((a, i) => (i + 1) + ". " + a).join("\n") : "") +
      "\n\nAKZEPTANZKRITERIEN (werden nach deiner Arbeit unabhaengig und objektiv geprueft, nur diese entscheiden ueber 'fertig'):\n" + m.kriterien.map((k) => "- [" + k.id + "] " + k.text + (k.pflicht ? "" : " (optional)")).join("\n") +
      (m.diagnose ? "\n\nANALYSE DES PROJEKTS (Project Doctor):\n" + JSON.stringify({ dateien: m.diagnose.dateien, sprachen: m.diagnose.sprachen, paket: m.diagnose.paket, befunde: m.diagnose.befunde, todos: m.diagnose.todos.slice(0, 15), laeufe: Object.fromEntries(Object.entries(m.diagnose.laeufe).map(([k, v]) => [k, { ok: v.ok, ausgabe: kurz(v.ausgabe || v.fehler, 1200) }])) }, null, 1) : "") +
      (fehl.length ? "\n\nREPARATURAUFTRAG (Iteration " + m.iteration + "): Diese Kriterien sind bei der letzten Pruefung DURCHGEFALLEN. Behebe die Ursachen:\n" + fehl.map((e) => "- [" + e.id + "] " + (m.kriterien.find((k) => k.id === e.id) || {}).text + "\n" + kurz(e.beweis, 1500)).join("\n") : "") +
      "\n\nArbeite im Projektordner. Pruefe selbst mit Build/Tests, bevor du fertig meldest. Erfinde keine Ergebnisse.";
  }

  /** Ein Schritt des Infinity Loops (idempotent: ein Durchlauf gleichzeitig pro Mission) */
  async function schritt(tid, id) {
    if (laufend.has(id)) return; laufend.add(id);
    try {
      let m = laden(tid, id);
      if (ENDE.includes(m.status)) return;
      if (d.notaus()) { m.status = "gestoppt"; m.ende = iso(jetzt()); log(m, "NOTAUS"); speichern(m); return; }
      if (m.status === "analyse") {
        m.diagnose = await diagnose(tid, m.projekt);
        m = Object.assign(laden(tid, id), { diagnose: m.diagnose });
        log(m, "Project Doctor: " + m.diagnose.dateien + " Dateien, Befunde: " + (m.diagnose.befunde.join("; ") || "keine"));
        // Schon alles erfuellt? Dann direkt pruefen (keine unnoetige Arbeit)
        m.status = "pruefung"; speichern(m);
        d.audit(tid, "system", "mission.diagnose", { mission: id, befunde: m.diagnose.befunde });
      }
      if (m.status === "pruefung") {
        const ergebnisse = await guardian(m);
        m = laden(tid, id); if (ENDE.includes(m.status)) return;
        const bericht = { iteration: m.iteration, zeit: iso(jetzt()), ergebnisse };
        m.berichte.push(bericht); if (m.berichte.length > 40) m.berichte = m.berichte.slice(-40);
        const pflichtFehl = ergebnisse.filter((e) => !e.ok && (m.kriterien.find((k) => k.id === e.id) || {}).pflicht);
        log(m, "Quality Guardian (Iteration " + m.iteration + "): " + ergebnisse.filter((e) => e.ok).length + "/" + ergebnisse.length + " bestanden");
        d.audit(tid, "system", "mission.pruefung", { mission: id, iteration: m.iteration, bestanden: ergebnisse.filter((e) => e.ok).map((e) => e.id), durchgefallen: ergebnisse.filter((e) => !e.ok).map((e) => e.id) });
        // Weiterentwicklung: mindestens ein Arbeitsdurchgang, auch wenn die alten Kriterien schon bestehen
        if (!pflichtFehl.length && !(m.mindestensEinLauf && m.iteration === 0)) {
          m.status = "abgeschlossen"; m.ende = iso(jetzt()); log(m, "ABGESCHLOSSEN: alle Pflicht-Kriterien objektiv bestanden"); speichern(m);
          d.audit(tid, "system", "mission.abgeschlossen", { mission: id, iterationen: m.iteration });
          d.melde({ mandant: tid, mission: id, status: "fertig", agent: m.agentName, ziel: m.titel, ergebnis: "Mission abgeschlossen: alle " + ergebnisse.length + " Kriterien bestanden (" + m.iteration + " Iterationen)." });
          return;
        }
        if (pflichtFehl.some((e) => e.blockiert)) return blockieren(m, "Pruefung nicht ausfuehrbar: keine Sandbox (Docker) verfuegbar");
        const sig = pflichtFehl.map((e) => e.id + ":" + kurz(e.beweis, 400)).join("|");
        const gleich = m.signaturen.slice(-2).filter((s) => s === sig).length;
        m.signaturen.push(sig); if (m.signaturen.length > 20) m.signaturen = m.signaturen.slice(-20);
        if (m.iteration > 0 && gleich >= 2) return blockieren(m, "Stagnation: dreimal hintereinander dieselben Fehler (" + pflichtFehl.map((e) => e.id).join(", ") + ")");
        if (m.iteration >= m.maxIterationen) return blockieren(m, "Iterationslimit erreicht (" + m.maxIterationen + "), offen: " + pflichtFehl.map((e) => e.id).join(", "));
        m.iteration++; m.status = "arbeit"; speichern(m);
        let lauf;
        try { lauf = d.laufStarten(tid, { agentId: m.agentId, ziel: auftragText(m, bericht), stunden: m.stundenProLauf, projekt: m.projekt }, "mission:" + id); }
        catch (e) { return blockieren(laden(tid, id), "Lauf konnte nicht starten: " + e.message); }
        m = laden(tid, id); m.laeufe.push({ iteration: m.iteration, lauf: lauf.id }); log(m, "Iteration " + m.iteration + ": Lauf " + lauf.id + " gestartet (" + (m.iteration === 1 ? "Umsetzung" : "Reparatur") + ")"); speichern(m);
        d.audit(tid, "system", "mission.iteration", { mission: id, iteration: m.iteration, lauf: lauf.id });
      }
    } finally { laufend.delete(id); }
  }
  function blockieren(m, grund) {
    m.status = "blockiert"; m.grund = kurz(grund, 400); m.ende = iso(jetzt()); log(m, "BLOCKIERT: " + grund); speichern(m);
    d.audit(m.mandant, "system", "mission.blockiert", { mission: m.id, grund: m.grund });
    d.melde({ mandant: m.mandant, mission: m.id, status: "fehler", agent: m.agentName, ziel: m.titel, ergebnis: "Mission blockiert: " + m.grund });
  }

  /** Hook aus der Engine: Lauf beendet */
  function laufBeendet(tid, l) {
    if (!l || l.eltern) return;
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^mi[0-9a-f]{12}\.json$/.test(x)); } catch (e) { return; }
    for (const x of f) {
      const m = d.liesJson(path.join(ordner(tid), x), null);
      if (!m || m.status !== "arbeit" || !m.laeufe.length || m.laeufe[m.laeufe.length - 1].lauf !== l.id) continue;
      if (l.status === "gestoppt") { m.status = "gestoppt"; m.ende = iso(jetzt()); log(m, "Lauf gestoppt, Mission gestoppt"); speichern(m); return; }
      log(m, "Lauf " + l.id + " beendet (" + l.status + (l.fehler ? ": " + kurz(l.fehler, 200) : "") + "), Quality Guardian prueft");
      m.status = "pruefung"; speichern(m);
      schritt(tid, m.id).catch((e) => console.warn("[mission] " + e.message));
      return;
    }
  }
  function stoppen(tid, id, akteur) {
    const m = laden(tid, id); if (ENDE.includes(m.status)) return m;
    const letzter = m.laeufe[m.laeufe.length - 1];
    m.status = "gestoppt"; m.ende = iso(jetzt()); log(m, "Gestoppt von " + akteur); speichern(m);
    if (letzter) { try { d.stoppe(tid, letzter.lauf, akteur); } catch (e) {} }
    d.audit(tid, akteur, "mission.gestoppt", { mission: id });
    return laden(tid, id);
  }
  /** Blockierte Mission mit mehr Iterationen fortsetzen (Mensch entscheidet) */
  function fortsetzen(tid, id, b, akteur) {
    const m = laden(tid, id); if (m.status !== "blockiert" && m.status !== "gestoppt") throw Object.assign(new Error("Nur blockierte oder gestoppte Missionen koennen fortgesetzt werden"), { code: 409 });
    m.maxIterationen = Math.min(m.iteration + Math.max(1, Math.min(Number(b && b.mehr) || 3, 10)), 40); m.signaturen = []; m.status = "pruefung"; m.ende = null; m.grund = "";
    log(m, "Fortgesetzt von " + akteur + " (bis Iteration " + m.maxIterationen + ")"); speichern(m);
    d.audit(tid, akteur, "mission.fortgesetzt", { mission: id, maxIterationen: m.maxIterationen });
    schritt(tid, id).catch((e) => console.warn("[mission] " + e.message));
    return kurzform(laden(tid, id));
  }
  /** Nach Neustart: offene Missionen weiterfuehren (Lauf schon beendet? dann pruefen) */
  function wiederaufnehmen() {
    for (const mm of d.mandanten()) for (const k of liste(mm.id)) {
      if (ENDE.includes(k.status)) continue;
      const m = laden(mm.id, k.id);
      if (m.status === "arbeit") {
        const letzter = m.laeufe[m.laeufe.length - 1]; let st = null;
        try { st = d.laufLaden(mm.id, letzter.lauf).status; } catch (e) {}
        if (!st || LAUF_ENDE.includes(st)) { if (st === "gestoppt") { m.status = "gestoppt"; m.ende = iso(jetzt()); speichern(m); continue; } m.status = "pruefung"; log(m, "Nach Neustart: Lauf beendet, pruefe"); speichern(m); }
        else continue;   // Lauf laeuft weiter (wird von der Engine selbst wieder aufgenommen)
      }
      schritt(mm.id, m.id).catch((e) => console.warn("[mission] " + e.message));
    }
  }
  return { neu, liste, laden, diagnose, guardian, schritt, laufBeendet, stoppen, fortsetzen, wiederaufnehmen, kriteriumPruefen };
}

module.exports = { createMissionen, kriteriumPruefen };
