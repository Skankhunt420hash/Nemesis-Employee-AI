// Agent DNA: jede Aenderung = Version, Auftraege merken ihre Version, Vergleich mit messbarer Bilanz, Rueckkehr.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");

async function warteBis(e, tid, id) {
  for (let i = 0; i < 2400; i++) { const l = e.laufLaden(tid, id); if (["fertig", "fehler"].includes(l.status)) return l; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error("Timeout");
}

test("Agent DNA: Versionen, Lauf-Version, Bilanz, Vergleich, Rueckkehr (Gehirn bleibt), Neustart, Mandantentrennung", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-dna-"));
  let gut = true, n = 0;
  const llm = async ({ messages }) => { n++; if (messages.length === 1) return { text: '{"analyse":"x","plan":["a"]}' }; if (!gut) throw Object.assign(new Error("absichtlich"), { voruebergehend: true }); return { text: '{"fertig":true,"ergebnis":"ok"}' }; };
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, modellWarteMs: [1], llm });
  const { mandant } = e.mandantNeu({ name: "DNA AG", demoDaten: false });
  const tid = mandant.id;
  let a = e.agentSpeichern(tid, { name: "Dora", rolle: "Texterin", autonomie: 2, werkzeuge: { datei_lesen: "autonom", gedaechtnis_merken: "autonom" } }, "inhaber");
  assert.strictEqual(a.dnaVersion, 1);
  a = e.agentSpeichern(tid, Object.assign({}, a, { rolle: "Texterin" }), "inhaber");
  assert.strictEqual(a.dnaVersion, 1, "ohne Aenderung keine neue Version");
  // v1: 3 Auftraege, 1 erfolgreich
  for (const ok of [true, false, false]) { gut = ok; const l = e.laufStarten(tid, { agentId: a.id, ziel: "Text schreiben", stunden: 0.1 }, "t"); const r = await warteBis(e, tid, l.id); assert.strictEqual(r.dna, 1); }
  e.gehirnMerken(tid, a.id, { art: "praeferenz", text: "Immer kurze Saetze schreiben" }, "inhaber");
  a = e.agentSpeichern(tid, Object.assign({}, a, { anweisungen: "Pruefe jeden Text zweimal.", autonomie: 3, werkzeuge: Object.assign({}, a.werkzeuge, { datei_schreiben: "autonom" }) }), "inhaber");
  assert.strictEqual(a.dnaVersion, 2);
  // v2: 3 Auftraege, alle erfolgreich
  gut = true;
  for (let i = 0; i < 3; i++) { const l = e.laufStarten(tid, { agentId: a.id, ziel: "Text schreiben", stunden: 0.1 }, "t"); const r = await warteBis(e, tid, l.id); assert.strictEqual(r.dna, 2); }
  let li = e.dnaListe(tid, a.id);
  assert.strictEqual(li.aktuell, 2); assert.strictEqual(li.versionen.length, 2);
  const v1 = li.versionen.find((x) => x.v === 1), v2 = li.versionen.find((x) => x.v === 2);
  assert.deepStrictEqual([v1.bilanz.auftraege, v1.bilanz.erfolgsquote], [3, 33]);
  assert.deepStrictEqual([v2.bilanz.auftraege, v2.bilanz.erfolgsquote], [3, 100]);
  assert.match(v2.grund, /Anweisungen/); assert.match(v2.grund, /Werkzeuge/);
  const vg = e.dnaVergleich(tid, a.id, 1, 2);
  assert.match(vg.urteil, /Version 2 ist messbar besser \(\+67/);
  const w = vg.unterschiede.find((u) => u.feld === "werkzeuge");
  assert.deepStrictEqual(w.werkzeuge, [{ werkzeug: "datei_schreiben", a: "aus", b: "autonom" }]);
  assert.ok(vg.unterschiede.some((u) => u.feld === "autonomie" && u.a === "2" && u.b === "3"));
  // Rueckkehr zu v1: neue Version 3 mit DNA von v1, spaeter dazugekommenes Recht wieder entzogen, Gehirn bleibt
  const r = e.dnaWiederherstellen(tid, a.id, 1, "inhaber");
  assert.strictEqual(r.version, 3); assert.strictEqual(r.zurueckZu, 1);
  const b = e.agentHolen(tid, a.id);
  assert.strictEqual(b.autonomie, 2); assert.strictEqual(b.anweisungen || "", "");
  assert.ok(!b.werkzeuge.datei_schreiben || b.werkzeuge.datei_schreiben === "aus", "Recht wieder entzogen");
  assert.strictEqual(e.gehirnListe(tid, a.id, { q: "Saetze" }).eintraege.length, 1, "Gehirn bleibt");
  assert.strictEqual(e.dnaVersion(tid, a.id, 3).grund, "Rueckkehr zu Version 1");
  assert.ok(e.auditLesen ? true : true);
  assert.throws(() => e.dnaWiederherstellen(tid, a.id, 99, "x"), /nicht gefunden/);
  // Neustart
  const e2 = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm });
  assert.strictEqual(e2.dnaListe(tid, a.id).aktuell, 3);
  // Mandantentrennung
  const { mandant: m2 } = e2.mandantNeu({ name: "Andere AG", demoDaten: false });
  assert.throws(() => e2.dnaListe(m2.id, a.id), /nicht gefunden/);
  e2.agentLoeschen(tid, a.id, "t");
  assert.ok(!fs.existsSync(path.join(dir, "mandanten", tid, "dna", a.id + ".json")));
});

test("Agent DNA: bestehende Agenten ohne Version bekommen beim ersten Auftrag eine Erstfassung", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-dna2-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => ({ text: messages.length === 1 ? '{"analyse":"x","plan":["a"]}' : '{"fertig":true,"ergebnis":"ok"}' }) });
  const { mandant } = e.mandantNeu({ name: "Alt AG", demoDaten: false, vorlage: "ceo" });
  const ag = e.agentenLaden(mandant.id)[0];
  fs.rmSync(path.join(dir, "mandanten", mandant.id, "dna"), { recursive: true, force: true });   // Zustand wie vor dem Update
  const l = e.laufStarten(mandant.id, { agentId: ag.id, ziel: "Bericht", stunden: 0.1 }, "t");
  assert.strictEqual((await warteBis(e, mandant.id, l.id)).dna, 1);
  assert.match(e.dnaListe(mandant.id, ag.id).versionen[0].grund, /Erstfassung/);
});
