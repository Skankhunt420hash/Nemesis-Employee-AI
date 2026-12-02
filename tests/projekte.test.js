// Projekte (Masterplan Phase 5): grosser Auftrag -> Plan -> Freigabe -> Team (parallel/nacheinander) -> Pruefung -> Gesamtergebnis.
// Modell ist ein Skript (kein API-Schluessel im Test); Laeufe, Dateien, Rechte, Audit laufen echt.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");
const { planPruefen } = require("../app/agenten/projekte.js");

const PL = "Du bist die Projektleitung";
/** Skript-Modell: Projektleitung (Planung/Pruefung) und Mitarbeiter (nach Name) getrennt */
function modell(s, protokoll) {
  const pos = {};
  return async ({ system, messages }) => {
    let name;
    if (system.startsWith(PL)) name = system.includes("Zerlege") ? "#plan" : "#pruefung";
    else name = (system.match(/^Du bist ([^,]+),/) || [])[1];
    protokoll.push({ name, erste: messages[0].content, letzte: messages[messages.length - 1].content });
    pos[name] = pos[name] || 0;
    let r = (s[name] || [])[pos[name]++];
    if (typeof r === "function") r = await r();
    if (r === undefined) r = { fertig: true, ergebnis: "Skript zu Ende" };
    if (r instanceof Error) throw r;
    return { text: typeof r === "string" ? r : JSON.stringify(r), modell: "skript" };
  };
}
const plan = () => ({ analyse: "Test", plan: ["Arbeiten"] });
const tu = (werkzeug, args) => ({ gedanke: werkzeug, aktion: { werkzeug, args } });
const fertig = (ergebnis) => ({ fertig: true, ergebnis });

function aufbau(skripte) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-projekt-"));
  const protokoll = [], meldungen = [];
  const e = createEngine({ dir, llm: modell(skripte, protokoll), sandbox: { modus: "aus" }, melde: (x) => meldungen.push(x) });
  const { mandant } = e.mandantNeu({ name: "Projekt AG", demoDaten: false });
  const rechte = { datei_schreiben: "autonom", datei_lesen: "autonom", dateien_liste: "autonom" };
  e.agentSpeichern(mandant.id, { name: "Mira", rolle: "Recherche", autonomie: 2, werkzeuge: rechte }, "test");
  e.agentSpeichern(mandant.id, { name: "Kai", rolle: "Entwicklung", autonomie: 2, werkzeuge: rechte }, "test");
  e.agentSpeichern(mandant.id, { name: "Pia", rolle: "Test", autonomie: 2, werkzeuge: rechte, limits: { maxSchritte: 1 } }, "test");
  return { e, tid: mandant.id, protokoll, meldungen, agenten: e.agentenLaden(mandant.id) };
}
async function warte(e, tid, pid, stati, ms) {
  const bis = Date.now() + (ms || 20000);
  for (;;) {
    const p = e.projektLaden(tid, pid);
    if (stati.includes(p.status)) return p;
    if (Date.now() > bis) throw new Error("Timeout, Status " + p.status + "\n" + JSON.stringify(p.log.slice(-6), null, 1));
    await new Promise((r) => setTimeout(r, 30));
  }
}

test("Plan-Pruefung: unbekannte Mitarbeiter, Vorwaerts-Abhaengigkeiten, zu viele Aufgaben werden abgelehnt", () => {
  const ag = [{ id: "ag000000000001", name: "Mira" }, { id: "ag000000000002", name: "Kai" }];
  const auf = (id, agent, nach) => ({ id, titel: "Aufgabe " + id, beschreibung: "Mach etwas Sinnvolles", agent, nach });
  const ok = planPruefen({ aufgaben: [auf("a1", "mira"), auf("a2", "ag000000000002", ["a1"])] }, ag);
  assert.deepStrictEqual(ok.map((a) => [a.id, a.agentName, a.nach.join()]), [["a1", "Mira", ""], ["a2", "Kai", "a1"]]);
  assert.throws(() => planPruefen({ aufgaben: [auf("a1", "Zoe")] }, ag), /Unbekannter Mitarbeiter/);
  assert.throws(() => planPruefen({ aufgaben: [auf("a1", "Mira", ["a2"]), auf("a2", "Kai")] }, ag), /nicht vorher/);
  assert.throws(() => planPruefen({ aufgaben: [auf("a1", "Mira", ["a1"])] }, ag), /nicht vorher/, "keine Selbst-Abhaengigkeit");
  assert.throws(() => planPruefen({ aufgaben: Array.from({ length: 13 }, (_, i) => auf("a" + i, "Mira")) }, ag), /Zu viele/);
  assert.throws(() => planPruefen({ aufgaben: [] }, ag), /keine Aufgaben/);
});

test("Team-Auftrag: Plan wartet auf Freigabe, dann parallel und nacheinander, Ergebnisse fliessen weiter, ein Gesamtergebnis", async () => {
  let freiA1 = null;
  const s = {
    "#plan": [{ analyse: "Recherche und Bau parallel, dann Abnahme", aufgaben: [
      { id: "a1", titel: "Konkurrenz recherchieren", beschreibung: "Finde drei Coiffeure in Zuerich und ihre Preise", agent: "Mira", nach: [] },
      { id: "a2", titel: "Grundgeruest bauen", beschreibung: "Erstelle index.html fuer die Terminseite", agent: "Kai", nach: [] },
      { id: "a3", titel: "Preise einbauen", beschreibung: "Baue die recherchierten Preise in die Seite ein", agent: "Kai", nach: ["a1", "a2"] }] }],
    Mira: [plan(), () => new Promise((ok) => { freiA1 = ok; }), tu("datei_schreiben", { pfad: "recherche.md", inhalt: "Salon A 45 CHF" }), fertig("Preise: Salon A 45 CHF, Salon B 52 CHF")],
    Kai: [plan(), tu("datei_schreiben", { pfad: "index.html", inhalt: "<h1>Termine</h1>" }), fertig("Grundgeruest steht"),
      plan(), fertig("Preise eingebaut")],
    "#pruefung": [{ erfuellt: true, ergebnis: "Terminseite mit Preisen von Salon A und B fertig.", offen: [] }],
  };
  // Mira wartet, bis Kais erste Aufgabe fertig ist -> beweist, dass a1 und a2 gleichzeitig liefen
  const { e, tid, protokoll, meldungen } = aufbau(s);
  const p0 = e.projektNeu(tid, { ziel: "Baue eine Terminseite fuer einen Coiffeur mit Marktpreisen" }, "test");
  let p = await warte(e, tid, p0.id, ["wartet_freigabe", "fehler"]);
  assert.strictEqual(p.status, "wartet_freigabe", p.fehler);
  assert.strictEqual(p.aufgaben.length, 3);
  assert.strictEqual(e.laeufeListe(tid).length, 0, "ohne Freigabe startet nichts");
  assert.ok(meldungen.some((m) => m.projekt === p.id && m.status === "freigabe"), "Handy-Meldung: Plan wartet");

  e.projektFreigeben(tid, p.id, {}, "test");
  const bis = Date.now() + 10000;
  while (!(e.projektLaden(tid, p.id).aufgaben.find((a) => a.id === "a2").status === "fertig")) { if (Date.now() > bis) throw new Error("a2 nicht fertig"); await new Promise((r) => setTimeout(r, 20)); }
  assert.strictEqual(e.projektLaden(tid, p.id).aufgaben.find((a) => a.id === "a1").status, "laeuft", "a1 lief parallel zu a2");
  assert.strictEqual(e.projektLaden(tid, p.id).aufgaben.find((a) => a.id === "a3").status, "offen", "a3 wartet auf a1 und a2");
  freiA1(plan());   // Mira darf weiter (zweite Antwort: Plan)

  p = await warte(e, tid, p.id, ["fertig", "fehler"]);
  assert.strictEqual(p.status, "fertig", p.fehler);
  assert.deepStrictEqual(p.aufgaben.map((a) => a.status), ["fertig", "fertig", "fertig"]);
  assert.match(p.ergebnis, /Terminseite mit Preisen/);
  assert.strictEqual(p.bewertung.erfuellt, true);
  // a3 bekam die Ergebnisse von a1 und a2 im Auftrag
  const a3Auftrag = protokoll.filter((x) => x.name === "Kai").map((x) => x.erste).find((t) => t.includes("Preise einbauen"));
  assert.ok(a3Auftrag && a3Auftrag.includes("Salon A 45 CHF") && a3Auftrag.includes("Grundgeruest steht"), "Ergebnisse der Vorgaenger weitergegeben");
  // gemeinsamer Projektordner
  const ordner = path.join(e._mandantDir(tid), "projekte", p.id);
  assert.ok(fs.existsSync(path.join(ordner, "index.html")) && fs.existsSync(path.join(ordner, "recherche.md")), "Team arbeitet im selben Ordner");
  const au = e.auditLesen(tid).map((x) => x.aktion);
  for (const x of ["projekt.angelegt", "projekt.geplant", "projekt.freigegeben", "projekt.aufgabe", "projekt.fertig"]) assert.ok(au.includes(x), x);
  assert.ok(e.auditPruefen(tid).ok, "Audit-Kette intakt");
  assert.ok(meldungen.some((m) => m.projekt === p.id && m.status === "fertig"), "Handy-Meldung: fertig");
  assert.ok(e.projekteListe(tid).some((x) => x.id === p.id && x.fertig === 3));
});

test("Ungueltiger Plan wird einmal korrigiert; ohne Freigabe-Pflicht startet sofort", async () => {
  const { e, tid, protokoll } = aufbau({
    "#plan": [{ aufgaben: [{ id: "a1", titel: "Etwas", beschreibung: "Unbekannte Person soll arbeiten", agent: "Zoe" }] },
      { aufgaben: [{ id: "a1", titel: "Notiz", beschreibung: "Schreibe eine kurze Notiz", agent: "Kai" }] }],
    Kai: [plan(), fertig("Notiz geschrieben")],
    "#pruefung": [{ erfuellt: true, ergebnis: "Notiz liegt vor.", offen: [] }],
  });
  const p0 = e.projektNeu(tid, { ziel: "Schreibe eine Notiz fuer das Team", freigabe: false }, "test");
  const p = await warte(e, tid, p0.id, ["fertig", "fehler"]);
  assert.strictEqual(p.status, "fertig", p.fehler);
  assert.match(protokoll.filter((x) => x.name === "#plan")[1].letzte, /ungueltig: Unbekannter Mitarbeiter/, "Fehler wurde dem Modell zurueckgemeldet");
});

test("Aufgabe scheitert: eine Wiederholung, dann Projekt mit Teilergebnis beendet; abhaengige Aufgabe wird nicht gestartet", async () => {
  const { e, tid } = aufbau({
    "#plan": [{ aufgaben: [
      { id: "a1", titel: "Gute Aufgabe", beschreibung: "Das klappt sicher", agent: "Kai" },
      { id: "a2", titel: "Wackelige Aufgabe", beschreibung: "Das scheitert am Schrittlimit", agent: "Pia" },
      { id: "a3", titel: "Abschluss", beschreibung: "Braucht a2", agent: "Kai", nach: ["a2"] }] }],
    Kai: [plan(), fertig("Gutes Ergebnis")],
    Pia: [plan(), tu("dateien_liste", {}), tu("dateien_liste", {}), plan(), tu("dateien_liste", {}), tu("dateien_liste", {})],
  });
  const p0 = e.projektNeu(tid, { ziel: "Ein Projekt, bei dem etwas schiefgeht", freigabe: false }, "test");
  const p = await warte(e, tid, p0.id, ["fertig", "fehler"]);
  assert.strictEqual(p.status, "fehler");
  const a2 = p.aufgaben.find((a) => a.id === "a2");
  assert.strictEqual(a2.status, "fehler"); assert.strictEqual(a2.versuche, 2, "genau eine Wiederholung"); assert.match(a2.fehler, /Schrittlimit/);
  assert.strictEqual(p.aufgaben.find((a) => a.id === "a3").status, "uebersprungen");
  assert.strictEqual(p.aufgaben.find((a) => a.id === "a3").laeufe.length, 0, "abhaengige Aufgabe nie gestartet");
  assert.match(p.ergebnis, /Gutes Ergebnis/, "Teilergebnis bleibt erhalten");
});

test("Abbrechen stoppt laufende Aufgaben; Kontingent leer pausiert die Planung statt zu scheitern", async () => {
  let n = 0;
  const { e, tid } = aufbau({
    "#plan": [() => { if (n++ === 0) throw Object.assign(new Error("Gratis-Kontingente erschoepft"), { code: "KONTINGENT", wiederAb: Date.now() + 100 }); },
      { aufgaben: [{ id: "a1", titel: "Langsam", beschreibung: "Dauert lange", agent: "Kai" }] }],
    Kai: [plan(), () => new Promise(() => {})],
  });
  // erster Planungsversuch: Kontingent -> Pause (kein Fehler, kein Bezahl-Fallback)
  const p0 = e.projektNeu(tid, { ziel: "Langer Auftrag zum Abbrechen", freigabe: false }, "test");
  let p = await warte(e, tid, p0.id, ["wartet_kontingent", "laeuft", "fehler"]);
  assert.strictEqual(p.status, "wartet_kontingent");
  // nach der Pause geht es automatisch weiter (Mindestpause 30 s wird hier direkt ausgeloest)
  await e._projekte.fortsetzen(tid, p.id);
  p = await warte(e, tid, p.id, ["laeuft"]);
  const bis = Date.now() + 5000;
  while (e.projektLaden(tid, p.id).aufgaben[0].status !== "laeuft" || !e.aktive.length) { if (Date.now() > bis) throw new Error("startet nicht"); await new Promise((r) => setTimeout(r, 20)); }
  const lauf = e.projektLaden(tid, p.id).aufgaben[0].lauf;
  e.projektAbbrechen(tid, p.id, "test");
  p = e.projektLaden(tid, p.id);
  assert.strictEqual(p.status, "abgebrochen");
  assert.strictEqual(e.laufLaden(tid, lauf).status, "gestoppt", "laufende Aufgabe gestoppt");
  assert.throws(() => e.projektFreigeben(tid, p.id, {}, "test"), /wartet nicht/);
});

test("Grenzen: kurzer Auftrag abgelehnt, fremdes Projekt nicht ladbar", () => {
  const { e, tid } = aufbau({});
  assert.throws(() => e.projektNeu(tid, { ziel: "kurz" }, "test"), /mindestens/);
  assert.throws(() => e.projektLaden(tid, "../../x"), /Ungueltiges Projekt/);
  assert.throws(() => e.projektLaden(tid, "p000000000000"), /nicht gefunden/);
});
