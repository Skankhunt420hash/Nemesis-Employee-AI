/* =====================================================================
   PREMIUM-BUILDER  ·  app/agenten/builder.js
   Ein Auftrag -> fertiges Produkt:
     1. Planung   : Builder-CEO recherchiert, schreibt PLAN.md und pruefbare Abnahmekriterien (JSON)
     2. Team      : Builder-CEO, Entwickler, Tester werden bei Bedarf angelegt (im eigenen Bereich)
     3. Bauen     : Mission (Infinity Loop + Quality Guardian aus mission.js) mit dem Entwickler,
                    bis alle Pflicht-Kriterien OBJEKTIV bestanden sind (Selbsteinschaetzung zaehlt nicht)
     4. Bereit    : Mensch stellt live (eigener Link /zentrale/live/<token>/), nie automatisch
     5. Weiterbauen: neuer Wunsch -> neue Mission im selben Projekt mit denselben Kriterien
   Fortschritt wird aus echten Zustaenden berechnet (Plan, Iterationen, bestandene Kriterien).
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const BID_RE = /^bu[0-9a-f]{12}$/;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();
const ENDE_MISSION = ["abgeschlossen", "blockiert", "gestoppt", "fehler"];

const TEAM = {
  ceo: { name: "Builder-CEO", rolle: "Produkt-CEO (Premium-Builder)", fachgebiet: "Markt, Produktplanung, Abnahmekriterien",
    persoenlichkeit: { ton: "klar", stil: "denkt vom Kunden her, plant pruefbar", eigenschaften: ["strategisch", "genau"], antrieb: "Ein Produkt, das wirklich funktioniert und verkauft." },
    avatar: { form: "rund", farbe: "#FF2D78", akzent: "#FFD23F", frisur: 2, accessoire: "krone" }, autonomie: 2,
    anweisungen: "Du planst Produkte so, dass ein Entwickler sie ohne Rueckfragen bauen kann und eine Maschine pruefen kann, ob sie fertig sind. Keine erfundenen Marktzahlen: nur was du mit web_lesen wirklich gelesen hast.",
    werkzeuge: { web_lesen: "lesen", datei_schreiben: "autonom", datei_lesen: "autonom", dateien_liste: "autonom", dokument_erstellen: "autonom", gedaechtnis_merken: "autonom", gehirn_fragen: "autonom" } },
  tester: { name: "Builder-Tester", rolle: "Qualitaet und Tests", fachgebiet: "Tests, Fehler finden, Bedienbarkeit am Handy",
    persoenlichkeit: { ton: "direkt", stil: "findet jeden Fehler", eigenschaften: ["kritisch", "gruendlich"], antrieb: "Nichts geht raus, was kaputt ist." },
    avatar: { form: "eckig", farbe: "#22E0FF", akzent: "#3ddc97", frisur: 4, accessoire: "lupe" }, autonomie: 2,
    anweisungen: "Pruefe gebaute Software: Dateien lesen, Tests schreiben und ausfuehren, Fehler genau beschreiben (Datei, Zeile, Ursache). Melde nur, was du wirklich geprueft hast.",
    werkzeuge: { dateien_liste: "autonom", datei_lesen: "autonom", datei_schreiben: "autonom", datei_ersetzen: "autonom", tests_ausfuehren: "autonom", befehl: "autonom", code_suchen: "autonom" } },
};

function planAuftrag(auftrag) {
  return "PREMIUM-BUILDER, PHASE PLANUNG.\nAUFTRAG DES INHABERS:\n" + auftrag + "\n\n" +
    "1. Wenn es dem Produkt hilft, lies mit web_lesen 1-3 passende Seiten (z.B. Konkurrenz). Erfinde keine Zahlen.\n" +
    "2. Schreibe PLAN.md ins Projekt: Zielgruppe, Kernfunktionen (Prioritaet), Aufbau der Dateien, Design (mobil zuerst, 375 px), Grenzen.\n" +
    "3. Das Produkt soll als Web-App mit index.html im Projektordner starten (HTML/CSS/JS ohne Build, Daten im Browser), ausser der Auftrag verlangt ausdruecklich etwas anderes.\n" +
    "4. Gib als ERGEBNIS NUR dieses JSON (kein anderer Text):\n" +
    '{"titel":"kurzer Produktname","zusammenfassung":"2-3 Saetze","anforderungen":["konkrete, pruefbare Anforderung", "..."],' +
    '"kriterien":[{"art":"enthaelt","pfad":"index.html","muster":"Text oder Regex, das vorhanden sein muss","text":"wofuer"},{"art":"datei","pfad":"app.js"}]}\n' +
    "Kriterien-Arten: datei (Datei existiert), enthaelt (Datei enthaelt Muster), befehl (argv, z.B. [\"node\",\"test.js\"], Exit 0). Mindestens 4 Kriterien, die echte Kernfunktionen abdecken.";
}

function createBuilder(d) {
  // d: { datei, liesJson, schreibJson, audit, melde, laufStarten, laufLaden, stoppe, agentHolen, agentenLaden, agentSpeichern, VORLAGEN, missionen, jsonAus, sandbox, mandanten, jetzt }
  const jetzt = d.jetzt || (() => Date.now());
  const ordner = (tid) => { const p = d.datei(tid, "bauten"); fs.mkdirSync(p, { recursive: true }); return p; };
  const bDatei = (tid, id) => { if (!BID_RE.test(String(id))) throw Object.assign(new Error("Ungueltiger Bau"), { code: 400 }); return path.join(ordner(tid), id + ".json"); };
  const roh = (tid, id) => { const b = d.liesJson(bDatei(tid, id), null); if (!b) throw Object.assign(new Error("Bau nicht gefunden"), { code: 404 }); return b; };
  const speichern = (b) => { b.geaendert = iso(jetzt()); d.schreibJson(bDatei(b.mandant, b.id), b); };
  const log = (b, x) => { b.log.push({ t: iso(jetzt()), x: kurz(x, 600) }); if (b.log.length > 300) b.log = b.log.slice(-300); };

  /** Team im Bereich sicherstellen (vorhandene Agenten mit gleichem Namen werden wiederverwendet) */
  function team(tid, akteur) {
    const alle = () => d.agentenLaden(tid);
    const finde = (name) => alle().find((a) => a.name === name);
    const dev = finde("Builder-Entwickler") || d.agentSpeichern(tid, Object.assign(JSON.parse(JSON.stringify(d.VORLAGEN.developer)), { name: "Builder-Entwickler", rolle: "Senior-Entwickler (Premium-Builder)",
      anweisungen: [d.VORLAGEN.developer.anweisungen || "", "Du baust Produkte nach PLAN.md fertig: funktionierend, mobil zuerst, ohne Platzhalter. Gib Teilpruefungen an den Builder-Tester (delegieren), bevor du fertig meldest."].filter(Boolean).join("\n\n"),
      werkzeuge: Object.assign({}, d.VORLAGEN.developer.werkzeuge, { delegieren: "autonom" }) }), akteur);
    const tester = finde("Builder-Tester") || d.agentSpeichern(tid, JSON.parse(JSON.stringify(TEAM.tester)), akteur);
    if (!(dev.team || []).includes(tester.id)) d.agentSpeichern(tid, Object.assign({}, d.agentHolen(tid, dev.id), { team: (dev.team || []).concat([tester.id]) }), akteur);
    const ceo = finde("Builder-CEO") || d.agentSpeichern(tid, JSON.parse(JSON.stringify(TEAM.ceo)), akteur);
    if (!(ceo.team || []).includes(dev.id)) d.agentSpeichern(tid, Object.assign({}, d.agentHolen(tid, ceo.id), { team: [dev.id, tester.id] }), akteur);
    return { ceo: ceo.id, entwickler: dev.id, tester: tester.id };
  }

  function neu(tid, b, akteur) {
    const auftrag = kurz(String((b && b.auftrag) || "").trim(), 6000);
    if (auftrag.length < 15) throw Object.assign(new Error("Beschreibe in mindestens einem Satz, was gebaut werden soll"), { code: 400 });
    const offen = liste(tid).filter((x) => ["planung", "bauen"].includes(x.status));
    if (offen.length >= 3) throw Object.assign(new Error("Es laufen schon 3 Bauten. Warte, bis einer fertig ist."), { code: 409 });
    const id = "bu" + crypto.randomBytes(6).toString("hex");
    const t = team(tid, akteur);
    const bau = { id, mandant: tid, auftrag, titel: kurz(auftrag.split("\n")[0], 80), projekt: "bau-" + id.slice(2), status: "planung", team: t, plan: null, planLauf: null, missionen: [], live: null, log: [], erstellt: iso(jetzt()), akteur };
    log(bau, "Auftrag angenommen. Team: Builder-CEO, Builder-Entwickler, Builder-Tester.");
    const l = d.laufStarten(tid, { agentId: t.ceo, ziel: planAuftrag(auftrag), stunden: 0.5, projekt: bau.projekt }, "builder:" + id);
    bau.planLauf = l.id; log(bau, "Phase 1: Builder-CEO plant (Lauf " + l.id + ")"); speichern(bau);
    d.audit(tid, akteur, "builder.neu", { bau: id, projekt: bau.projekt });
    return ansicht(tid, id);
  }

  function kriterienAusPlan(p) {
    const k = [{ id: "start", art: "datei", pfad: "index.html", text: "Startseite index.html vorhanden" }, { id: "mobil", art: "enthaelt", pfad: "index.html", muster: "name=[\"']?viewport", text: "Fuer Handys eingerichtet (viewport)" }];
    for (const x of (p && Array.isArray(p.kriterien) ? p.kriterien : []).slice(0, 20)) {
      if (x && x.art === "befehl" && d.sandbox.modus === "aus") continue;   // ohne Sandbox nicht pruefbar
      try { k.push(d.missionen.kriteriumPruefen(Object.assign({}, x, { id: "k" + k.length }), k.length)); } catch (e) {}
    }
    return k;
  }
  function missionStarten(bau, ziel, akteur, weiterbau) {
    const p = bau.plan || {};
    const m = d.missionen.neu(bau.mandant, { agentId: bau.team.entwickler, projekt: bau.projekt, art: "vision", titel: kurz(p.titel || bau.titel, 120),
      ziel: kurz(ziel + (p.zusammenfassung ? "\n\nPRODUKT: " + p.zusammenfassung : "") + "\n\nLies zuerst PLAN.md im Projektordner.", 6000),
      anforderungen: p.anforderungen || [], kriterien: bau.kriterien, maxIterationen: 8, stunden: 1.5, mindestensEinLauf: !!weiterbau }, akteur);
    bau.missionen.push(m.id); bau.status = "bauen"; log(bau, "Bauen: Entwickler arbeitet, Quality Guardian prueft objektiv (Mission " + m.id + ")");
  }

  /** Hook: Lauf beendet (Planungslauf) */
  function laufBeendet(tid, l) {
    if (!l || l.eltern) return;
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^bu[0-9a-f]{12}\.json$/.test(x)); } catch (e) { return; }
    for (const x of f) {
      const bau = d.liesJson(path.join(ordner(tid), x), null);
      if (!bau || bau.status !== "planung" || bau.planLauf !== l.id) continue;
      if (l.status === "gestoppt") { bau.status = "gestoppt"; log(bau, "Planung gestoppt"); speichern(bau); return; }
      const p = (l.status === "fertig" && d.jsonAus(l.ergebnis || "")) || null;
      bau.plan = p && typeof p === "object" ? { titel: kurz(p.titel || "", 80), zusammenfassung: kurz(p.zusammenfassung || "", 800), anforderungen: (Array.isArray(p.anforderungen) ? p.anforderungen : []).map((a) => kurz(String(a), 400)).slice(0, 30) } : { titel: "", zusammenfassung: "", anforderungen: [] };
      if (bau.plan.titel) bau.titel = bau.plan.titel;
      bau.kriterien = kriterienAusPlan(p);
      log(bau, p ? "Plan fertig: " + bau.plan.anforderungen.length + " Anforderungen, " + bau.kriterien.length + " pruefbare Kriterien" : "Kein lesbarer Plan (" + (l.fehler || "Ergebnis kein JSON") + "). Es wird mit den Grundkriterien gebaut.");
      try { missionStarten(bau, "Baue dieses Produkt fertig:\n" + bau.auftrag, "builder:" + bau.id); }
      catch (e) { bau.status = "blockiert"; bau.grund = kurz(e.message, 300); log(bau, "Blockiert: " + e.message); }
      speichern(bau); return;
    }
  }

  /** Zustand aus der aktuellen Mission uebernehmen und Fortschritt berechnen */
  function sync(bau) {
    if (bau.status !== "bauen" || !bau.missionen.length) return bau;
    let m; try { m = d.missionen.laden(bau.mandant, bau.missionen[bau.missionen.length - 1]); } catch (e) { return bau; }
    if (ENDE_MISSION.includes(m.status)) {
      if (m.status === "abgeschlossen") { bau.status = bau.live ? "live" : "bereit"; log(bau, "FERTIG: alle Pflicht-Kriterien objektiv bestanden (" + m.iteration + " Durchgaenge)."); d.melde({ mandant: bau.mandant, status: "fertig", agent: "Premium-Builder", ziel: bau.titel, ergebnis: "Dein Produkt ist fertig und geprueft. Du kannst es jetzt live stellen." }); }
      else { bau.status = m.status === "gestoppt" ? "gestoppt" : "blockiert"; bau.grund = m.grund || m.status; log(bau, "Bau angehalten: " + (m.grund || m.status)); }
      speichern(bau);
    }
    return bau;
  }
  function fortschritt(bau, m) {
    if (["bereit", "live"].includes(bau.status)) return 100;
    if (bau.status === "planung") return 10;
    if (!m) return 25;
    const letzter = m.berichte && m.berichte.length ? m.berichte[m.berichte.length - 1] : null;
    const anteil = letzter ? letzter.ergebnisse.filter((e) => e.ok).length / Math.max(1, letzter.ergebnisse.length) : 0;
    return Math.min(95, Math.round(30 + 60 * anteil + Math.min(5, m.iteration)));
  }
  function ansicht(tid, id) {
    const bau = sync(roh(tid, id));
    let m = null; if (bau.missionen.length) { try { m = d.missionen.laden(tid, bau.missionen[bau.missionen.length - 1]); } catch (e) {} }
    const letzter = m && m.berichte.length ? m.berichte[m.berichte.length - 1] : null;
    const phase = { planung: "Plan & Markt", bauen: m && m.status === "pruefung" ? "Prüfen" : "Bauen & Testen", bereit: "Fertig – bereit zum Live-Stellen", live: "Live", blockiert: "Braucht dich", gestoppt: "Gestoppt" }[bau.status] || bau.status;
    return { id: bau.id, titel: bau.titel, auftrag: bau.auftrag, status: bau.status, phase, fortschritt: fortschritt(bau, m), projekt: bau.projekt, plan: bau.plan, team: bau.team, grund: bau.grund || "",
      kriterien: (bau.kriterien || []).map((k) => ({ id: k.id, text: k.text, ok: letzter ? !!(letzter.ergebnisse.find((e) => e.id === k.id) || {}).ok : null })),
      iteration: m ? m.iteration : 0, mission: m ? { id: m.id, status: m.status, iteration: m.iteration, max: m.maxIterationen } : null, planLauf: bau.planLauf,
      live: bau.live ? { token: bau.live.token, am: bau.live.am } : null, log: bau.log.slice(-40), erstellt: bau.erstellt };
  }
  function liste(tid) {
    let f = []; try { f = fs.readdirSync(ordner(tid)).filter((x) => /^bu[0-9a-f]{12}\.json$/.test(x)); } catch (e) {}
    return f.map((x) => { const b = d.liesJson(path.join(ordner(tid), x), null); if (!b) return null; const a = ansicht(tid, b.id); return { id: a.id, titel: a.titel, status: a.status, phase: a.phase, fortschritt: a.fortschritt, live: !!a.live, erstellt: a.erstellt }; })
      .filter(Boolean).sort((a, b) => (a.erstellt < b.erstellt ? 1 : -1));
  }

  /** Live stellen / offline nehmen: nur durch den Menschen, nur fertig gepruefte Bauten */
  function live(tid, id, an, akteur) {
    const bau = sync(roh(tid, id));
    if (an) {
      if (!["bereit", "live"].includes(bau.status)) throw Object.assign(new Error("Erst live stellen, wenn der Bau fertig und geprueft ist"), { code: 409 });
      if (!bau.live) bau.live = { token: crypto.randomBytes(16).toString("hex"), am: iso(jetzt()) };
      bau.status = "live"; log(bau, "Live gestellt von " + akteur);
    } else { bau.live = null; if (bau.status === "live") bau.status = "bereit"; log(bau, "Offline genommen von " + akteur); }
    speichern(bau); d.audit(tid, akteur, an ? "builder.live" : "builder.offline", { bau: id });
    return ansicht(tid, id);
  }
  function perLiveToken(token) {
    if (!/^[0-9a-f]{32}$/.test(String(token || ""))) return null;
    for (const m of d.mandanten()) {
      let f = []; try { f = fs.readdirSync(ordner(m.id)).filter((x) => /^bu[0-9a-f]{12}\.json$/.test(x)); } catch (e) { continue; }
      for (const x of f) { const b = d.liesJson(path.join(ordner(m.id), x), null); if (b && b.live && b.live.token && crypto.timingSafeEqual(Buffer.from(b.live.token), Buffer.from(String(token)))) return { tid: m.id, projekt: b.projekt }; }
    }
    return null;
  }
  /** Weiterbauen: neuer Wunsch des Inhabers, gleiche Kriterien (+ altes bleibt erhalten) */
  function weiter(tid, id, b, akteur) {
    const bau = sync(roh(tid, id));
    if (["planung", "bauen"].includes(bau.status)) throw Object.assign(new Error("Der Bau laeuft noch"), { code: 409 });
    const wunsch = kurz(String((b && b.wunsch) || "").trim(), 4000);
    if (wunsch.length < 5 && bau.status !== "blockiert") throw Object.assign(new Error("Was soll verbessert oder dazugebaut werden?"), { code: 400 });
    if (!bau.kriterien) bau.kriterien = kriterienAusPlan(null);
    missionStarten(bau, (wunsch ? "WEITERENTWICKLUNG (Wunsch des Inhabers): " + wunsch + "\n\nAlles Bestehende muss weiter funktionieren.\n\nURSPRUENGLICHER AUFTRAG:\n" : "Baue fertig (vorher angehalten: " + (bau.grund || "") + "):\n") + bau.auftrag, akteur, !!wunsch);
    bau.grund = ""; speichern(bau); d.audit(tid, akteur, "builder.weiter", { bau: id });
    return ansicht(tid, id);
  }
  function stoppen(tid, id, akteur) {
    const bau = roh(tid, id);
    if (bau.status === "planung" && bau.planLauf) { try { d.stoppe(tid, bau.planLauf, akteur); } catch (e) {} }
    if (bau.status === "bauen" && bau.missionen.length) { try { d.missionen.stoppen(tid, bau.missionen[bau.missionen.length - 1], akteur); } catch (e) {} }
    const b2 = roh(tid, id); if (["planung", "bauen"].includes(b2.status)) { b2.status = "gestoppt"; log(b2, "Gestoppt von " + akteur); speichern(b2); }
    return ansicht(tid, id);
  }
  return { neu, liste, ansicht, live, perLiveToken, weiter, stoppen, laufBeendet, team };
}

module.exports = { createBuilder, BID_RE };
