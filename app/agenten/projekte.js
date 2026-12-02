/* =====================================================================
   NEMESIS PROJEKTE (zentrale Steuerung, Masterplan Phase 5)  ·  app/agenten/projekte.js
   Ein grosser Auftrag -> Plan (Aufgaben, Mitarbeiter, Abhaengigkeiten) -> Freigabe ->
   Ausfuehrung als normale Laeufe (parallel, wo moeglich) -> Pruefung -> ein Gesamtergebnis.

   Zustaende: planung -> wartet_freigabe -> laeuft -> pruefung -> fertig
              (jederzeit: abgebrochen; bei Fehlern: fehler; Gratis-Kontingent leer: wartet_kontingent)
   Sicherheit: Jede Aufgabe laeuft als gewoehnlicher Lauf des gewaehlten Mitarbeiters, mit dessen
   Rechten und Freigaben (entscheide()). Der Plan kann keine Rechte vergeben. Ohne Freigabe des
   Plans startet nichts (Standard). Alle Schritte stehen im Audit.
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MAX_AUFGABEN = 12;
const MAX_VERSUCHE = 2;            // pro Aufgabe: erster Versuch + eine Wiederholung
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();
const PID_RE = /^p[0-9a-f]{12}$/;
const ENDE = ["fertig", "fehler", "abgebrochen"];

/** JSON aus einer Modellantwort holen (erstes {...}) */
function jsonAus(text) {
  const t = String(text || ""); const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Keine JSON-Antwort");
  return JSON.parse(t.slice(a, b + 1));
}

/** Plan pruefen: Mitarbeiter vorhanden, Abhaengigkeiten nur auf fruehere Aufgaben (damit keine Kreise) */
function planPruefen(roh, agenten) {
  const liste = roh && Array.isArray(roh.aufgaben) ? roh.aufgaben : null;
  if (!liste || !liste.length) throw new Error("Plan enthaelt keine Aufgaben");
  if (liste.length > MAX_AUFGABEN) throw new Error("Zu viele Aufgaben (" + liste.length + ", hoechstens " + MAX_AUFGABEN + ")");
  const ids = new Set(), out = [];
  liste.forEach((x, i) => {
    const id = /^[a-z0-9_-]{1,20}$/i.test(String(x.id || "")) ? String(x.id) : "a" + (i + 1);
    if (ids.has(id)) throw new Error("Doppelte Aufgaben-ID: " + id);
    const wer = String(x.agent || x.mitarbeiter || "").trim().toLowerCase();
    const a = agenten.find((g) => g.id.toLowerCase() === wer || g.name.toLowerCase() === wer);
    if (!a) throw new Error("Unbekannter Mitarbeiter in Aufgabe " + id + ": " + (x.agent || "?"));
    const nach = (Array.isArray(x.nach) ? x.nach : []).map(String);
    for (const n of nach) if (!ids.has(n)) throw new Error("Aufgabe " + id + " haengt von " + n + " ab, die nicht vorher kommt");
    const titel = kurz(x.titel || x.title, 120).trim(), beschreibung = kurz(x.beschreibung || x.auftrag, 2000).trim();
    if (titel.length < 3 || beschreibung.length < 5) throw new Error("Aufgabe " + id + " ohne Titel oder Beschreibung");
    ids.add(id);
    out.push({ id, titel, beschreibung, agentId: a.id, agentName: a.name, nach, status: "offen", lauf: null, laeufe: [], versuche: 0, ergebnis: "", fehler: "" });
  });
  return out;
}

function createProjekte(d) {
  // d: { datei(tid,n), liesJson, schreibJson, agentenLaden, laufStarten, laufLaden, stoppe, llmFn, audit, mandantLaden, mandanten, zaehle, verbrauch, melde, jetzt, opt }
  const jetzt = d.jetzt || (() => Date.now());
  const ordner = (tid) => { const p = d.datei(tid, "projekte-steuerung"); fs.mkdirSync(p, { recursive: true }); return p; };
  const pDatei = (tid, pid) => { if (!PID_RE.test(String(pid))) throw Object.assign(new Error("Ungueltiges Projekt"), { code: 400 }); return path.join(ordner(tid), pid + ".json"); };
  const laden = (tid, pid) => { const p = d.liesJson(pDatei(tid, pid), null); if (!p) throw Object.assign(new Error("Projekt nicht gefunden"), { code: 404 }); return p; };
  const speichern = (p) => { p.geaendert = iso(jetzt()); d.schreibJson(pDatei(p.mandant, p.id), p); };
  const log = (p, x) => { p.log.push({ t: iso(jetzt()), x: kurz(x, 500) }); if (p.log.length > 300) p.log = p.log.slice(-300); };
  const warter = new Map();   // pid -> timer (Kontingent-Pause bei Planung/Pruefung)
  const kurzform = (p) => ({ id: p.id, ziel: kurz(p.ziel, 200), status: p.status, erstellt: p.erstellt, ende: p.ende || null,
    aufgaben: p.aufgaben.length, fertig: p.aufgaben.filter((a) => a.status === "fertig").length });

  function liste(tid) {
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^p[0-9a-f]{12}\.json$/.test(x)); } catch (e) {}
    return f.map((x) => d.liesJson(path.join(ordner(tid), x), null)).filter(Boolean).sort((a, b) => (a.erstellt < b.erstellt ? 1 : -1)).map(kurzform);
  }

  /** Modell-Aufruf fuer Planung/Pruefung (Tageslimit und Kosten wie bei Laeufen; Gratis-Kontingent leer -> Pause) */
  async function denke(p, system, nutzer, max) {
    const m = d.mandantLaden(p.mandant), v = d.verbrauch(m);
    if (v.llm >= m.limits.llmProTag) throw new Error("Tageslimit KI-Aufrufe des Mandanten erreicht (" + m.limits.llmProTag + ")");
    if (!d.llmFn) throw new Error("Kein Modell angebunden");
    const r = await d.llmFn({ system, messages: [{ role: "user", content: nutzer }], max_tokens: max || 2000, modell: "auto", mandant: p.mandant });
    const text = String((r && r.text) || "");
    if (!text.trim()) throw new Error("Leere Antwort des Modells");
    d.zaehle(p.mandant, "llm", r.tokens || Math.ceil((system.length + nutzer.length + text.length) / 4), Number(r.kostenChf) || 0);
    return text;
  }
  function kontingentPause(p, e, weiter) {
    const ab = Math.max(jetzt() + 30000, Number(e.wiederAb) || jetzt() + 15 * 60000);
    p.status = "wartet_kontingent"; p.weiterAb = ab; p.weiterMit = weiter; log(p, "Gratis-Kontingent erschoepft, weiter ab " + iso(ab)); speichern(p);
    planeWeiter(p.mandant, p.id, ab - jetzt());
  }
  function planeWeiter(tid, pid, ms) {
    clearTimeout(warter.get(pid));
    const t = setTimeout(() => { warter.delete(pid); fortsetzen(tid, pid).catch((e) => console.warn("[projekte] " + e.message)); }, Math.max(0, ms));
    if (t.unref) t.unref(); warter.set(pid, t);
  }

  /** Neues Projekt: plant sofort (asynchron). freigabe=true (Standard): Plan wartet auf "Freigeben". */
  function neu(tid, b, akteur) {
    const m = d.mandantLaden(tid); if (m.gestoppt) throw Object.assign(new Error("Mandant ist gestoppt"), { code: 423 });
    const ziel = String((b && b.ziel) || "").trim(); if (ziel.length < 10) throw Object.assign(new Error("Beschreibe den Auftrag in mindestens einem Satz"), { code: 400 });
    const offen = liste(tid).filter((x) => !ENDE.includes(x.status)).length;
    if (offen >= (m.limits.maxProjekte || 5)) throw Object.assign(new Error("Zu viele offene Projekte (" + offen + "). Erst eines abschliessen oder abbrechen."), { code: 429 });
    if (!d.agentenLaden(tid).length) throw Object.assign(new Error("Keine Mitarbeiter vorhanden"), { code: 400 });
    const p = { id: "p" + crypto.randomBytes(6).toString("hex"), mandant: tid, ziel: kurz(ziel, 4000), status: "planung", erstellt: iso(jetzt()), ende: null, akteur,
      freigabeNoetig: !(b && b.freigabe === false), stunden: Math.max(0.1, Math.min(Number(b && b.stunden) || 1, m.limits.maxStunden || 12)),
      analyse: "", aufgaben: [], ergebnis: "", bewertung: null, log: [] };
    log(p, "Projekt angelegt von " + akteur); speichern(p);
    d.audit(tid, akteur, "projekt.angelegt", { projekt: p.id, ziel: kurz(ziel, 200), freigabeNoetig: p.freigabeNoetig });
    planen(tid, p.id).catch((e) => console.warn("[projekte] " + e.message));
    return kurzform(p);
  }

  async function planen(tid, pid) {
    let p = laden(tid, pid); if (p.status !== "planung" && p.status !== "wartet_kontingent") return p;
    p.status = "planung"; speichern(p);
    const agenten = d.agentenLaden(tid);
    const system = "Du bist die Projektleitung von NEMESIS. Zerlege den Auftrag in hoechstens " + MAX_AUFGABEN + " klare Aufgaben fuer die vorhandenen Mitarbeiter. " +
      "Nutze nur diese Mitarbeiter (id: Name, Rolle, Werkzeuge):\n" + agenten.map((a) => "- " + a.id + ": " + a.name + ", " + kurz(a.rolle, 120) + "; Werkzeuge: " + Object.keys(a.werkzeuge || {}).filter((w) => a.werkzeuge[w] !== "aus").join(", ")).join("\n") +
      "\nEine Aufgabe darf nur von frueheren Aufgaben abhaengen (Feld nach). Was nicht voneinander abhaengt, laeuft parallel. " +
      'Antworte NUR mit JSON: {"analyse":"kurz","aufgaben":[{"id":"a1","titel":"...","beschreibung":"vollstaendiger Auftrag an den Mitarbeiter","agent":"<id>","nach":[]}]}';
    let fehler = "";
    for (let v = 0; v < 2; v++) {
      try {
        const text = await denke(p, system, "AUFTRAG:\n" + p.ziel + (fehler ? "\n\nDein letzter Plan war ungueltig: " + fehler + ". Bitte korrigieren." : ""), 2500);
        const j = jsonAus(text);
        p = laden(tid, pid); if (p.status === "abgebrochen") return p;
        p.aufgaben = planPruefen(j, agenten); p.analyse = kurz(j.analyse, 1000);
        log(p, "Plan erstellt: " + p.aufgaben.length + " Aufgaben");
        d.audit(tid, "system", "projekt.geplant", { projekt: pid, aufgaben: p.aufgaben.map((a) => ({ id: a.id, agent: a.agentId, nach: a.nach })) });
        if (p.freigabeNoetig) { p.status = "wartet_freigabe"; log(p, "Wartet auf Freigabe des Plans"); speichern(p);
          d.melde({ mandant: tid, projekt: pid, status: "freigabe", agent: "Projektleitung", ziel: kurz(p.ziel, 120), ergebnis: "Plan mit " + p.aufgaben.length + " Aufgaben wartet auf deine Freigabe." }); return p; }
        p.status = "laeuft"; speichern(p); weiter(tid, pid); return laden(tid, pid);
      } catch (e) {
        if (e && e.code === "KONTINGENT") { kontingentPause(laden(tid, pid), e, "planung"); return laden(tid, pid); }
        fehler = e.message;
      }
    }
    p = laden(tid, pid); p.status = "fehler"; p.fehler = "Planung fehlgeschlagen: " + kurz(fehler, 300); p.ende = iso(jetzt()); log(p, p.fehler); speichern(p);
    d.audit(tid, "system", "projekt.fehler", { projekt: pid, grund: kurz(fehler, 200) });
    return p;
  }

  /** Plan freigeben (optional mit geaenderten Mitarbeitern pro Aufgabe) oder ablehnen */
  function freigeben(tid, pid, b, akteur) {
    const p = laden(tid, pid);
    if (p.status !== "wartet_freigabe") throw Object.assign(new Error("Projekt wartet nicht auf Freigabe"), { code: 409 });
    if (b && b.ok === false) return abbrechen(tid, pid, akteur, "Plan abgelehnt");
    const agenten = d.agentenLaden(tid);
    for (const [aid, wer] of Object.entries((b && b.zuweisung) || {})) {
      const auf = p.aufgaben.find((a) => a.id === aid), ag = agenten.find((g) => g.id === wer);
      if (auf && ag) { auf.agentId = ag.id; auf.agentName = ag.name; log(p, "Aufgabe " + aid + " neu an " + ag.name); }
    }
    p.status = "laeuft"; log(p, "Plan freigegeben von " + akteur); speichern(p);
    d.audit(tid, akteur, "projekt.freigegeben", { projekt: pid, aufgaben: p.aufgaben.map((a) => ({ id: a.id, agent: a.agentId })) });
    weiter(tid, pid);
    return laden(tid, pid);
  }

  /** Bereite Aufgaben starten (alle Vorgaenger fertig) */
  function weiter(tid, pid) {
    const p = laden(tid, pid); if (p.status !== "laeuft") return p;
    const nachId = (id) => p.aufgaben.find((a) => a.id === id);
    let gestartet = 0;
    for (const a of p.aufgaben) {
      if (a.status !== "offen") continue;
      if (!a.nach.every((n) => (nachId(n) || {}).status === "fertig")) continue;
      const vorher = a.nach.map((n) => nachId(n)).map((v) => "- " + v.titel + " (" + v.agentName + "): " + kurz(v.ergebnis, 1500)).join("\n");
      const ziel = "PROJEKT: " + kurz(p.ziel, 1500) + "\n\nDEINE AUFGABE (" + a.titel + "):\n" + a.beschreibung +
        (vorher ? "\n\nERGEBNISSE DER VORHERIGEN AUFGABEN:\n" + vorher : "") + "\n\nDateien liegen im gemeinsamen Projektordner. Liefere ein klares Ergebnis.";
      try {
        const l = d.laufStarten(tid, { agentId: a.agentId, ziel, stunden: p.stunden, projekt: pid }, "projekt:" + pid);
        a.lauf = l.id; a.laeufe.push(l.id); a.versuche++; a.status = "laeuft"; gestartet++;
        log(p, "Aufgabe " + a.id + " gestartet (" + a.agentName + ", Versuch " + a.versuche + ")");
      } catch (e) {
        a.status = "fehler"; a.fehler = kurz(e.message, 300); log(p, "Aufgabe " + a.id + " konnte nicht starten: " + e.message);
      }
    }
    speichern(p);
    pruefeStand(tid, pid);
    return laden(tid, pid);
  }

  /** Hook aus der Engine: ein Lauf ist beendet (fertig/fehler/gestoppt) */
  function laufBeendet(tid, l) {
    if (!l || !PID_RE.test(String(l.projekt || "")) || l.eltern) return;
    let p; try { p = laden(tid, l.projekt); } catch (e) { return; }
    const a = p.aufgaben.find((x) => x.lauf === l.id); if (!a || a.status !== "laeuft") return;
    if (l.status === "fertig") { a.status = "fertig"; a.ergebnis = kurz(l.ergebnis, 6000); log(p, "Aufgabe " + a.id + " fertig"); }
    else if (l.status === "gestoppt") { a.status = "abgebrochen"; log(p, "Aufgabe " + a.id + " gestoppt"); }
    else if (l.status === "fehler") {
      if (a.versuche < MAX_VERSUCHE && p.status === "laeuft") { a.status = "offen"; a.fehler = kurz(l.fehler, 300); log(p, "Aufgabe " + a.id + " fehlgeschlagen (" + kurz(l.fehler, 120) + "), neuer Versuch"); }
      else { a.status = "fehler"; a.fehler = kurz(l.fehler, 300); log(p, "Aufgabe " + a.id + " endgueltig fehlgeschlagen: " + kurz(l.fehler, 200)); }
    } else return;   // wartet_freigabe / wartet_kontingent: laeuft spaeter weiter
    speichern(p);
    d.audit(tid, "system", "projekt.aufgabe", { projekt: p.id, aufgabe: a.id, lauf: l.id, status: a.status });
    if (p.status === "laeuft") weiter(tid, p.id);
  }

  /** Alles erledigt? Dann pruefen und zusammenfassen. Blockiert? Dann Fehler mit Teilergebnis. */
  function pruefeStand(tid, pid) {
    const p = laden(tid, pid); if (p.status !== "laeuft") return;
    if (p.aufgaben.some((a) => a.status === "laeuft" || a.status === "offen" && a.nach.every((n) => (p.aufgaben.find((x) => x.id === n) || {}).status === "fertig"))) return;
    if (p.aufgaben.every((a) => a.status === "fertig")) { p.status = "pruefung"; log(p, "Alle Aufgaben fertig, Pruefung"); speichern(p); pruefen(tid, pid).catch((e) => console.warn("[projekte] " + e.message)); return; }
    // Etwas ist fehlgeschlagen/abgebrochen und blockiert den Rest
    for (const a of p.aufgaben) if (a.status === "offen") { a.status = "uebersprungen"; }
    p.status = "fehler"; p.ende = iso(jetzt());
    p.fehler = "Nicht alle Aufgaben konnten erledigt werden: " + p.aufgaben.filter((a) => a.status === "fehler" || a.status === "abgebrochen").map((a) => a.titel + " (" + (a.fehler || a.status) + ")").join("; ");
    p.ergebnis = teilErgebnis(p); log(p, p.fehler); speichern(p);
    d.audit(tid, "system", "projekt.fehler", { projekt: pid, grund: kurz(p.fehler, 200) });
    d.melde({ mandant: tid, projekt: pid, status: "fehler", agent: "Projektleitung", ziel: kurz(p.ziel, 120), ergebnis: kurz(p.fehler, 300) });
  }
  const teilErgebnis = (p) => p.aufgaben.filter((a) => a.status === "fertig").map((a) => "## " + a.titel + " (" + a.agentName + ")\n" + a.ergebnis).join("\n\n");

  async function pruefen(tid, pid) {
    let p = laden(tid, pid); if (p.status !== "pruefung" && p.status !== "wartet_kontingent") return p;
    p.status = "pruefung"; speichern(p);
    const system = "Du bist die Projektleitung von NEMESIS. Pruefe, ob die Ergebnisse der Aufgaben den Auftrag erfuellen, und fasse sie zu EINEM Ergebnis fuer den Auftraggeber zusammen. " +
      "Erfinde nichts, was nicht in den Ergebnissen steht. Antworte NUR mit JSON: {\"erfuellt\":true|false,\"ergebnis\":\"Gesamtergebnis (Markdown)\",\"offen\":[\"was fehlt\"]}";
    const nutzer = "AUFTRAG:\n" + p.ziel + "\n\nERGEBNISSE:\n" + p.aufgaben.map((a) => "### " + a.titel + " (" + a.agentName + ")\n" + kurz(a.ergebnis, 4000)).join("\n\n");
    try {
      const j = jsonAus(await denke(p, system, nutzer, 3000));
      p = laden(tid, pid); if (p.status === "abgebrochen") return p;
      p.ergebnis = kurz(j.ergebnis, 20000) || teilErgebnis(p);
      p.bewertung = { erfuellt: j.erfuellt !== false, offen: (Array.isArray(j.offen) ? j.offen : []).map((x) => kurz(x, 300)).slice(0, 10) };
    } catch (e) {
      if (e && e.code === "KONTINGENT") { kontingentPause(laden(tid, pid), e, "pruefung"); return laden(tid, pid); }
      p = laden(tid, pid); p.ergebnis = teilErgebnis(p); p.bewertung = { erfuellt: null, offen: [], hinweis: "Automatische Pruefung nicht moeglich: " + kurz(e.message, 200) };
    }
    p.status = "fertig"; p.ende = iso(jetzt()); log(p, "Projekt fertig" + (p.bewertung.erfuellt === false ? " (Auftrag laut Pruefung nicht ganz erfuellt)" : "")); speichern(p);
    d.audit(tid, "system", "projekt.fertig", { projekt: pid, erfuellt: p.bewertung.erfuellt });
    d.melde({ mandant: tid, projekt: pid, status: "fertig", agent: "Projektleitung", ziel: kurz(p.ziel, 120), ergebnis: kurz(p.ergebnis, 300) });
    return p;
  }

  function abbrechen(tid, pid, akteur, grund) {
    const p = laden(tid, pid); if (ENDE.includes(p.status)) return p;
    clearTimeout(warter.get(pid)); warter.delete(pid);
    for (const a of p.aufgaben) {
      if (a.status === "laeuft" && a.lauf) { try { d.stoppe(tid, a.lauf, akteur); } catch (e) {} }
      if (a.status === "laeuft" || a.status === "offen") a.status = "abgebrochen";
    }
    p.status = "abgebrochen"; p.ende = iso(jetzt()); p.ergebnis = teilErgebnis(p); log(p, (grund || "Abgebrochen") + " von " + akteur); speichern(p);
    d.audit(tid, akteur, "projekt.abgebrochen", { projekt: pid, grund: grund || "" });
    return p;
  }

  /** Nach Pause/Neustart: Stand mit den Laeufen abgleichen und weitermachen */
  async function fortsetzen(tid, pid) {
    const p = laden(tid, pid);
    if (p.status === "wartet_kontingent") { if (p.weiterMit === "pruefung") return pruefen(tid, pid); return planen(tid, pid); }
    if (p.status === "planung") return planen(tid, pid);
    if (p.status === "pruefung") return pruefen(tid, pid);
    if (p.status === "laeuft") {
      for (const a of p.aufgaben) if (a.status === "laeuft" && a.lauf) {
        let l = null; try { l = d.laufLaden(tid, a.lauf); } catch (e) {}
        if (!l) { a.status = "offen"; continue; }
        if (["fertig", "fehler", "gestoppt"].includes(l.status)) { speichern(p); laufBeendet(tid, l); }
      }
      return weiter(tid, pid);
    }
    return p;
  }
  function wiederaufnehmen() {
    for (const m of d.mandanten()) for (const k of liste(m.id)) {
      if (ENDE.includes(k.status) || k.status === "wartet_freigabe") continue;
      const p = laden(m.id, k.id);
      planeWeiter(m.id, k.id, k.status === "wartet_kontingent" ? Math.max(0, (p.weiterAb || 0) - jetzt()) : 0);
    }
  }

  return { neu, liste, laden, freigeben, abbrechen, laufBeendet, fortsetzen, wiederaufnehmen, stop: () => { for (const t of warter.values()) clearTimeout(t); warter.clear(); } };
}

module.exports = { createProjekte, planPruefen, MAX_AUFGABEN };
