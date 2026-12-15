// CEO-Agent: Mandat im Denken, Selbstpruefung erzwingt Nachbesserung, Lernen, Team-Projekt starten, Training durch Feedback, Autopilot.
// Modell = Skript (Unit-Test). Live-Test mit echtem Modell: siehe NEMESIS_UPGRADE_STATUS.md.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");

const plan = () => ({ analyse: "Lage", plan: ["Pruefen", "Entscheiden", "Umsetzen"] });
const tu = (w, a) => ({ gedanke: w, aktion: { werkzeug: w, args: a || {} } });

function aufbau(skript) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ceo-"));
  const anfragen = [];
  let i = 0;
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ system, messages }) => {
    anfragen.push({ system, letzte: messages[messages.length - 1].content });
    let r = skript[i++]; if (typeof r === "function") r = r(messages);
    return { text: JSON.stringify(r === undefined ? { fertig: true, ergebnis: "Ende" } : r) };
  } });
  const { mandant } = e.mandantNeu({ name: "CEO Test AG", demoDaten: false, agenten: ["ceo", "developer"] });
  return { e, tid: mandant.id, anfragen, ceo: e.agentHolen(mandant.id, "Victor") };
}
async function warte(e, tid, id) {
  for (let i = 0; i < 400; i++) { const l = e.laufLaden(tid, id); if (["fertig", "fehler", "wartet_freigabe"].includes(l.status)) return l; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error("Timeout");
}

test("CEO-Vorlage: Mandat, Selbstpruefung und Lernen aktiv, Rechte begrenzt", () => {
  const { ceo } = aufbau([]);
  assert.strictEqual(ceo.mandat.selbstpruefung, true); assert.strictEqual(ceo.mandat.lernen, true);
  assert.match(ceo.mandat.leitplanken, /ohne Freigabe/);
  assert.strictEqual(ceo.werkzeuge.antwort_senden, "bestaetigung"); assert.strictEqual(ceo.werkzeuge.projekt_starten, "autonom");
  assert.ok(!("befehl" in ceo.werkzeuge) && !("datei_loeschen" in ceo.werkzeuge), "keine Terminal-/Loeschrechte");
});

test("Selbstpruefung erzwingt Nachbesserung; Erkenntnis landet im Gedaechtnis; Mandat und Lektionen stehen im Denken", async () => {
  const skript = [plan(),
    { fertig: true, ergebnis: "Bericht: alles gut." },                          // erste Abgabe
    { ok: false, mangel: "Keine Zahlen, nicht belegt" },                         // Selbstpruefung lehnt ab
    tu("aktivitaet_auswerten", { tage: 7 }),                                     // Nachbesserung mit echtem Werkzeug
    { fertig: true, ergebnis: "Bericht mit Zahlen der letzten 7 Tage." },        // zweite Abgabe
    { ok: true, mangel: "" },                                                    // Selbstpruefung ok
    { erkenntnis: "Berichte immer mit belegten Zahlen erstellen." }];            // Lernen
  const { e, tid, anfragen, ceo } = aufbau(skript);
  e.agentSpeichern(tid, Object.assign({}, ceo, { mandat: Object.assign({}, ceo.mandat, { ziele: "Mehr Terminbuchungen" }), lektionen: [{ text: "Immer mit Vorwoche vergleichen", bewertung: "schlecht" }] }), "admin");
  const l = await warte(e, tid, e.laufStarten(tid, { agent: "Victor", ziel: "Erstelle den Wochenbericht", stunden: 0.1 }, "admin").id);
  assert.strictEqual(l.status, "fertig", l.fehler);
  assert.strictEqual(l.ergebnis, "Bericht mit Zahlen der letzten 7 Tage.", "nachgebessertes Ergebnis");
  assert.ok(l.log.some((x) => x.typ === "pruefung" && x.ok === false && /Keine Zahlen/.test(x.x)), "Selbstpruefung protokolliert");
  assert.ok(l.verlauf.some((v) => v.werkzeug === "aktivitaet_auswerten" && v.ok), "echtes Werkzeug zur Nachbesserung");
  assert.match(anfragen[0].system, /DEIN MANDAT[\s\S]*Ziele: Mehr Terminbuchungen[\s\S]*Wohl des Kunden/);
  assert.match(anfragen[0].system, /LEKTIONEN[\s\S]*\[schlecht\] Immer mit Vorwoche vergleichen/);
  assert.ok(e.agentHolen(tid, "Victor").gedaechtnis.some((g) => /belegten Zahlen/.test(g.text)), "Erkenntnis gelernt");
});

test("CEO startet ein Team-Projekt (Plan wartet auf Freigabe) und liest den Stand; Feedback wird Lektion; Autopilot", async () => {
  const skript = [plan(), tu("projekt_starten", { ziel: "Neue Terminseite fuer den Salon bauen und testen" }),
    { aufgaben: [{ id: "a1", titel: "Seite bauen", beschreibung: "Terminseite mit Formular bauen", agent: "Kai" }] },   // Planung des Projekts
    tu("projekt_status", {}),
    { fertig: true, ergebnis: "Projekt gestartet, Plan wartet auf Freigabe." }, { ok: true }, { erkenntnis: "Grosse Vorhaben als Projekt." }];
  const { e, tid, ceo } = aufbau(skript);
  const l = await warte(e, tid, e.laufStarten(tid, { agent: "Victor", ziel: "Wir brauchen eine Online-Terminbuchung", stunden: 0.1 }, "admin").id);
  assert.strictEqual(l.status, "fertig", l.fehler);
  const p = e.projekteListe(tid);
  assert.strictEqual(p.length, 1); assert.strictEqual(p[0].status, "wartet_freigabe", "ohne Freigabe des Inhabers startet nichts");
  assert.ok(e.auditLesen(tid).some((x) => x.aktion === "projekt.angelegt" && x.akteur === "agent:" + ceo.id));
  // Training durch Feedback
  const fb = e.feedback(tid, l.id, { bewertung: "gut", text: "Genau so, erst den Plan zeigen." }, "admin");
  assert.strictEqual(fb.lektionen, 1); assert.match(e.agentHolen(tid, "Victor").lektionen[0].text, /erst den Plan zeigen/);
  assert.ok(e.auditLesen(tid).some((x) => x.aktion === "agent.lektion"));
  // Autopilot = taegliche Automation; aus = pausiert
  const ap = e.autopilot(tid, ceo.id, { an: true, zeit: "07:45" }, "admin");
  assert.strictEqual(ap.automation.beschreibung, "Mo–Fr um 07:45"); assert.match(ap.automation.auftrag, /FUEHRUNGSZYKLUS/);
  e.autopilot(tid, ceo.id, { an: false }, "admin");
  assert.strictEqual(e.automationenListe(tid)[0].aktiv, false);
});
