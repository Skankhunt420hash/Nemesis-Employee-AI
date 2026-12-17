// Project Singularity Phase 2: Missionen ("Finish My Project") = Project Doctor + Infinity Loop + Quality Guardian.
// Abnahmetests 02, 03, 04, 09. Modell = Skript (Unit-Test); Dateien, Sandbox, npm test und Pruefungen sind echt.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const { createEngine } = require("../app/agenten/engine.js");

const DOCKER = (() => { try { return cp.spawnSync("docker", ["info"], { timeout: 8000 }).status === 0; } catch (e) { return false; } })();
const plan = () => ({ analyse: "Auftrag", plan: ["Lesen", "Aendern", "Pruefen"] });
const tu = (w, a) => ({ gedanke: w, aktion: { werkzeug: w, args: a || {} } });
const RECHTE = { datei_lesen: "autonom", datei_schreiben: "autonom", datei_ersetzen: "autonom", dateien_liste: "autonom", tests_ausfuehren: "autonom", code_suchen: "autonom" };

function aufbau(skript, opt) {
  const dir = (opt && opt.dir) || fs.mkdtempSync(path.join(os.tmpdir(), "nx-mission-"));
  const anfragen = []; let i = 0;
  const e = createEngine({ dir, automationTickMs: 0, sandbox: { modus: DOCKER && !(opt && opt.ohneDocker) ? "docker" : "aus", bild: process.env.NX_TEST_BILD || "node:22" },
    llm: async ({ messages }) => { anfragen.push(messages[0].content); let r = skript[i++]; if (typeof r === "function") r = await r(messages); return { text: JSON.stringify(r === undefined ? { fertig: true, ergebnis: "Ende" } : r) }; } });
  let tid = opt && opt.tid;
  if (!tid) { tid = e.mandantNeu({ name: "Mission AG", demoDaten: false }).mandant.id; e.agentSpeichern(tid, { name: "Dev", rolle: "Entwickler", autonomie: 2, werkzeuge: RECHTE }, "admin"); }
  return { e, tid, anfragen, dir };
}
async function warteMission(e, tid, id, stati, ms) {
  const bis = Date.now() + (ms || 30000);
  for (;;) { const m = e.missionLaden(tid, id); if (stati.includes(m.status)) return m; if (Date.now() > bis) throw new Error("Timeout " + m.status + "\n" + JSON.stringify(m.log.slice(-5), null, 1)); await new Promise((r) => setTimeout(r, 40)); }
}

test("TEST 02: kaputtes Projekt -> Project Doctor findet den Fehler -> Agent repariert (erst nicht, dann doch) -> Quality Guardian: npm test gruen -> abgeschlossen", { skip: !DOCKER && "Docker nicht verfuegbar", timeout: 300000 }, async () => {
  const skript = [plan(), tu("datei_lesen", { pfad: "summe.js" }), { fertig: true, ergebnis: "Sieht gut aus." },   // Iteration 1: behauptet fertig ohne Reparatur
    plan(), (m) => { reparaturText = m[0].content; return tu("datei_ersetzen", { pfad: "summe.js", alt: "return a - b;", neu: "return a + b;" }); },
    { fertig: true, ergebnis: "Fehler in summe.js behoben." }];
  let reparaturText = "";
  const { e, tid, anfragen } = aufbau(skript);
  const o = path.join(e._mandantDir(tid), "projekte", "rechner"); fs.mkdirSync(o, { recursive: true });
  fs.writeFileSync(path.join(o, "package.json"), JSON.stringify({ name: "rechner", version: "1.0.0", scripts: {} }));
  fs.writeFileSync(path.join(o, "summe.js"), "// TODO: Division ergaenzen\nmodule.exports = function summe(a, b) { return a - b; };\n");
  fs.writeFileSync(path.join(o, "pruefung.js"), "const s=require('./summe.js');const r=s(2,3);if(r!==5){console.log('FEHLER: erwartet 5, erhalten '+r);process.exit(1)}console.log('alle Tests bestanden');");
  const m0 = e.missionNeu(tid, { agent: "Dev", projekt: "rechner", ziel: "Die Summenfunktion soll korrekt addieren, alle Tests muessen bestehen.", kriterien: [{ id: "tests", art: "befehl", befehl: "node pruefung.js" }] }, "admin");
  const m = await warteMission(e, tid, m0.id, ["abgeschlossen", "blockiert", "fehler", "gestoppt"], 240000);
  assert.strictEqual(m.status, "abgeschlossen", m.grund + JSON.stringify(m.log.slice(-6)));
  assert.match(m.diagnose.befunde.join(";"), /Kein Test-Skript/); assert.ok(m.diagnose.todos.some((t) => /Division/.test(t.text)), "TODO gefunden");
  assert.match(reparaturText, /REPARATURAUFTRAG[\s\S]*\[tests\][\s\S]*erwartet 5, erhalten -1/, "echte Pruefausgabe im Reparaturauftrag");
  assert.strictEqual(m.berichte[0].ergebnisse[0].ok, false, "erste Pruefung (vor Arbeit) rot");
  assert.strictEqual(m.berichte[1].ergebnisse[0].ok, false, "nach falscher Fertigmeldung weiter rot");
  assert.strictEqual(m.berichte[2].ergebnisse[0].ok, true); assert.match(m.berichte[2].ergebnisse[0].beweis, /alle Tests bestanden/);
  assert.strictEqual(m.laeufe.length, 2, "zwei Iterationen ohne neue Nutzereingabe");
  assert.match(fs.readFileSync(path.join(o, "summe.js"), "utf8"), /a \+ b/);
  assert.ok(e.auditLesen(tid).some((x) => x.aktion === "mission.abgeschlossen"));
  assert.ok(anfragen.length >= 6);
});

test("TEST 03: mehrere Anforderungen in einem Durchgang ohne neue Nutzereingabe -> abgeschlossen (Pruefung objektiv per Datei/Inhalt)", async () => {
  const skript = [plan(), tu("datei_schreiben", { pfad: "index.html", inhalt: "<h1>Salon Bella</h1><form id=termin></form><p>Preise ab 45 CHF</p>" }), tu("datei_schreiben", { pfad: "README.md", inhalt: "# Salon Bella\nStart: index.html oeffnen" }), { fertig: true, ergebnis: "Seite, Formular, Preise und README erstellt." }];
  const { e, tid } = aufbau(skript, { ohneDocker: true });
  const m0 = e.missionNeu(tid, { agent: "Dev", projekt: "salon", art: "vision", ziel: "Eine Startseite fuer Salon Bella mit Terminformular, Preisen und README.", anforderungen: "Titel Salon Bella\nTerminformular\nPreise\nREADME",
    kriterien: [{ art: "enthaelt", pfad: "index.html", muster: "Salon Bella" }, { art: "enthaelt", pfad: "index.html", muster: "<form" }, { art: "enthaelt", pfad: "index.html", muster: "CHF" }, { art: "datei", pfad: "README.md" }] }, "admin");
  const m = await warteMission(e, tid, m0.id, ["abgeschlossen", "blockiert"]);
  assert.strictEqual(m.status, "abgeschlossen", m.grund);
  assert.strictEqual(m.laeufe.length, 1); assert.ok(m.berichte[m.berichte.length - 1].ergebnisse.every((x) => x.ok));
  assert.match(m.diagnose.sandbox, /fehlt/, "ohne Docker ehrlich ausgewiesen");
});

test("TEST 09: Quality Guardian verweigert 'abgeschlossen', wenn eine Pflichtpruefung scheitert; Stagnation -> blockiert; Fortsetzen nur durch Menschen", async () => {
  const immerFalsch = [plan(), { fertig: true, ergebnis: "Alles erledigt!" }];
  const skript = [].concat(immerFalsch, immerFalsch, immerFalsch, immerFalsch);
  const { e, tid } = aufbau(skript, { ohneDocker: true });
  const m0 = e.missionNeu(tid, { agent: "Dev", projekt: "leer", ziel: "Eine Datei impressum.html mit dem Wort Impressum erstellen.", kriterien: [{ art: "enthaelt", pfad: "impressum.html", muster: "Impressum" }], maxIterationen: 6 }, "admin");
  const m = await warteMission(e, tid, m0.id, ["abgeschlossen", "blockiert"]);
  assert.strictEqual(m.status, "blockiert"); assert.match(m.grund, /Stagnation/);
  assert.ok(m.laeufe.length >= 2 && m.laeufe.length < 6, "stoppt frueh statt Ressourcen zu verbrennen");
  assert.ok(m.laeufe.every((x) => e.laufLaden(tid, x.lauf).status === "fertig"), "Agent meldete jedes Mal 'fertig' - zaehlt nicht");
  assert.throws(() => e.missionFortsetzen(tid, "mi000000000000", {}, "admin"), /nicht gefunden/);
  const f = e.missionFortsetzen(tid, m.id, { mehr: 1 }, "admin"); assert.notStrictEqual(f.status, "blockiert");
  await assert.rejects(Promise.resolve().then(() => e.missionNeu(tid, { agent: "Dev", projekt: "x1", ziel: "Ohne Kriterien geht es nicht.", kriterien: [] }, "admin")), /Akzeptanzkriterium/);
});

test("TEST 04: Neustart waehrend der Ausfuehrung -> Mission und Lauf werden fortgesetzt, ohne doppelte Laeufe", async () => {
  let haengen = true;
  const skript1 = [plan(), () => new Promise(() => {})];   // alter Prozess bleibt mitten im Lauf haengen (= "abgestuerzt")
  const { e: e1, tid, dir } = aufbau(skript1, { ohneDocker: true });
  const m0 = e1.missionNeu(tid, { agent: "Dev", projekt: "neustart", ziel: "Datei fertig.txt mit dem Inhalt OK anlegen.", kriterien: [{ art: "enthaelt", pfad: "fertig.txt", muster: "^OK$" }] }, "admin");
  await warteMission(e1, tid, m0.id, ["arbeit"]);
  for (let i = 0; i < 100 && e1.laufLaden(tid, e1.missionLaden(tid, m0.id).laeufe[0].lauf).status !== "laeuft"; i++) await new Promise((r) => setTimeout(r, 20));
  // "Neustart": neuer Prozess auf denselben Daten, Wiederaufnahme
  const skript2 = [tu("datei_schreiben", { pfad: "fertig.txt", inhalt: "OK" }), { fertig: true, ergebnis: "Datei angelegt." }];
  const { e: e2 } = aufbau(skript2, { dir, tid, ohneDocker: true });
  e2.wiederaufnehmen();
  const m = await warteMission(e2, tid, m0.id, ["abgeschlossen", "blockiert"]);
  assert.strictEqual(m.status, "abgeschlossen", m.grund);
  assert.strictEqual(m.laeufe.length, 1, "kein zweiter Lauf gestartet");
  assert.strictEqual(fs.readFileSync(path.join(e2._mandantDir(tid), "projekte/neustart/fertig.txt"), "utf8"), "OK");
});

// TEST 04 laesst den "abgestuerzten" alten Prozess absichtlich mit offenem Zeitgeber haengen
test.after(() => setTimeout(() => process.exit(0), 50).unref());
