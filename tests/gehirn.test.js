// Gehirn: wachsendes Langzeitgedaechtnis pro Agent. Lernt aus echten Laeufen, uebersteht Neustarts,
// ruft passende Erinnerungen fuer neue Auftraege ab, schwaerzt Zugangsdaten. Modell = Skript (kein Schluessel).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");
const { createGehirn, schwaerzen } = require("../app/agenten/gehirn.js");

const plan = (...p) => ({ analyse: "Test", plan: p.length ? p : ["Arbeiten"] });
const tu = (werkzeug, args) => ({ gedanke: "Test: " + werkzeug, aktion: { werkzeug, args: args || {} } });
async function warteBis(e, tid, id, stati, ms) {
  const bis = Date.now() + (ms || 10000);
  for (;;) { const l = e.laufLaden(tid, id); if (stati.includes(l.status)) return l; if (Date.now() > bis) throw new Error("Timeout " + l.status); await new Promise((r) => setTimeout(r, 30)); }
}
function einfachesGehirn() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gh-")), audits = [];
  const g = createGehirn({ datei: (tid, n) => path.join(dir, tid, n), liesJson: (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } },
    schreibJson: (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(x)); }, audit: (...a) => audits.push(a),
    altesGedaechtnis: () => [{ t: "2026-12-01T10:00:00Z", text: "Kunde Meier will Rechnungen als PDF", lauf: "l1" }] });
  return { g, dir, audits };
}
const AG = "ag0123456789ab";

test("Gehirn (Einheit): Uebernahme, Zusammenlegen, Relevanz, Vorlieben, Schwaerzen, Bearbeiten, Loeschen, Export", () => {
  const { g } = einfachesGehirn();
  assert.strictEqual(g.liste("m1", AG).statistik.gesamt, 1, "altes Gedaechtnis uebernommen");
  g.merken("m1", AG, { art: "strategie", text: "Bei Node-Projekten zuerst npm install, dann npm test ausfuehren" });
  const z = g.merken("m1", AG, { art: "strategie", text: "Bei Node Projekten zuerst npm install, dann npm test ausfuehren." });
  assert.strictEqual(z.zusammengelegt, true, "Doppeltes wird zusammengelegt");
  assert.strictEqual(z.eintrag.bestaetigt, 2);
  g.merken("m1", AG, { art: "wissen", text: "Die Firma hat Oeffnungszeiten Montag bis Freitag 8 bis 17 Uhr" });
  g.merken("m1", AG, { art: "praeferenz", text: "Immer Du-Form verwenden" });
  const r = g.abrufen("m1", AG, "Baue eine Node-App und fuehre die Tests aus");
  assert.strictEqual(r[0].art, "strategie", "relevanteste Erinnerung zuerst: " + JSON.stringify(r.map((x) => x.text)));
  assert.ok(r.some((x) => x.art === "praeferenz"), "Vorlieben des Inhabers immer dabei");
  assert.ok(!r.some((x) => /Oeffnungszeiten/.test(x.text)), "Unpassendes bleibt draussen");
  assert.ok(g.liste("m1", AG).eintraege.find((x) => x.art === "strategie").genutzt >= 1, "Nutzung wird gezaehlt");
  const p = g.fuerPrompt("m1", AG, "Node-App mit Tests");
  assert.match(p, /DEIN GEHIRN/); assert.match(p, /Bewaehrte Vorgehensweisen/);
  const s = g.merken("m1", AG, { art: "wissen", text: "Zugang: api_key=sk-abcdefghijklmnopqrstuvwxyz123456 und passwort: Geheim123!" });
  assert.ok(!/sk-abcdef|Geheim123/.test(s.eintrag.text), "Zugangsdaten geschwaerzt: " + s.eintrag.text);
  assert.match(schwaerzen("token=gsk_ABCDEFGHIJKLMNOP1234"), /geschwaerzt/);
  const e = g.liste("m1", AG, { art: "wissen", q: "Oeffnungszeiten" }).eintraege[0];
  g.aendern("m1", AG, e.id, { text: "Oeffnungszeiten Mo-Fr 7-18 Uhr", wichtigkeit: 9 }, "mensch");
  assert.strictEqual(g.liste("m1", AG, { q: "Oeffnungszeiten" }).eintraege[0].wichtigkeit, 9);
  g.loeschen("m1", AG, e.id, "mensch");
  assert.strictEqual(g.liste("m1", AG, { q: "Oeffnungszeiten" }).eintraege.length, 0);
  const x = g.exportieren("m1", AG); assert.ok(x.eintraege.length >= 3); assert.ok(x.statistik.proArt.strategie >= 1);
  g.loeschen("m1", AG, "alle", "mensch"); assert.strictEqual(g.liste("m1", AG).statistik.gesamt, 0);
  assert.throws(() => g.merken("m1", "../x", { text: "abc" }), /Ungueltiger Agent/);
});

test("TEST 05: Agent lernt aus echtem Lauf (geloester Fehler + Erfolgsweg), Neustart, naechster Auftrag bekommt die Erinnerungen", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gehirn-"));
  const systeme = [];
  let runde = 0, n = 0;
  const llm = async ({ system }) => {
    systeme.push(system); n++;
    if (runde === 1) {
      if (n === 1) return { text: JSON.stringify(plan("Konfig lesen")) };
      if (n === 2) return { text: JSON.stringify(tu("datei_lesen", { pfad: "konfig.json" })) };          // schlaegt fehl (fehlt)
      if (n === 3) return { text: JSON.stringify(tu("datei_schreiben", { pfad: "konfig.json", inhalt: "{\"port\":8080}" })) };
      if (n === 4) return { text: JSON.stringify(tu("datei_lesen", { pfad: "konfig.json" })) };           // klappt
      if (n === 5) return { text: JSON.stringify(tu("gedaechtnis_merken", { notiz: "Der Server-Port fuer Konfig-Dateien ist 8080", art: "wissen" })) };
      return { text: JSON.stringify({ fertig: true, ergebnis: "Konfig-Datei angelegt und gelesen (Port 8080)." }) };
    }
    if (n === 1) return { text: JSON.stringify(plan("Konfig pruefen")) };
    if (n === 2) return { text: JSON.stringify(tu("gehirn_fragen", { frage: "Konfig Port" })) };
    return { text: JSON.stringify({ fertig: true, ergebnis: "geprueft" }) };
  };
  const e1 = createEngine({ dir, sandbox: { modus: "aus" }, llm });
  const { mandant } = e1.mandantNeu({ name: "Gehirn AG", demoDaten: false });
  const a = e1.agentSpeichern(mandant.id, { name: "Greta", autonomie: 3, werkzeuge: { datei_lesen: "autonom", datei_schreiben: "autonom", gedaechtnis_merken: "autonom" } }, "t");
  runde = 1; n = 0;
  const l1 = e1.laufStarten(mandant.id, { agent: "Greta", ziel: "Lege eine Konfig-Datei mit Port an und lies sie", stunden: 0.1 }, "t");
  const r1 = await warteBis(e1, mandant.id, l1.id, ["fertig", "fehler"]);
  assert.strictEqual(r1.status, "fertig", r1.fehler);
  assert.ok(r1.log.some((x) => x.typ === "gedanke" && /Gehirn: \d+ Erinnerung/.test(x.x)), "Protokoll zeigt, was gelernt wurde");
  const st = e1.gehirnListe(mandant.id, a.id).statistik;
  assert.ok(st.proArt.fehler >= 1, "geloester Fehler gelernt");
  assert.ok(st.proArt.strategie >= 1, "Erfolgsweg gelernt");
  assert.ok(st.proArt.wissen >= 1, "vom Agenten gemerktes Wissen");
  // Feedback des Inhabers -> Vorliebe
  e1.feedback(mandant.id, l1.id, { bewertung: "gut", text: "Konfig-Dateien immer als JSON mit Kommentar-Datei daneben" }, "inhaber");
  assert.ok(e1.gehirnListe(mandant.id, a.id).statistik.proArt.praeferenz >= 1);

  // Neustart: neue Engine auf denselben Daten
  const e2 = createEngine({ dir, sandbox: { modus: "aus" }, llm });
  runde = 2; n = 0; systeme.length = 0;
  const l2 = e2.laufStarten(mandant.id, { agent: "Greta", ziel: "Pruefe die Konfig-Datei und den Port", stunden: 0.1 }, "t");
  const r2 = await warteBis(e2, mandant.id, l2.id, ["fertig", "fehler"]);
  assert.strictEqual(r2.status, "fertig", r2.fehler);
  const sys = systeme[0];
  assert.match(sys, /DEIN GEHIRN/, "Erinnerungen in der Systemanweisung");
  assert.match(sys, /8080/, "gemerktes Wissen ist nach dem Neustart da");
  assert.match(sys, /Fehler bei datei_lesen/, "geloester Fehler wird erinnert");
  assert.match(sys, /Kommentar-Datei/, "Vorliebe des Inhabers wird erinnert");
  assert.ok(r2.rechte.gehirn_fragen, "wer sich merken darf, darf im eigenen Gehirn nachsehen");
  const frage = r2.log.find((x) => x.typ === "ergebnis" && x.werkzeug === "gehirn_fragen");
  assert.ok(frage, "Werkzeug gehirn_fragen wurde ausgefuehrt");
  assert.match(JSON.stringify(frage), /8080/);
  // Mandantentrennung: anderer Mandant sieht nichts
  const { mandant: m2 } = e2.mandantNeu({ name: "Fremd AG", demoDaten: false });
  assert.throws(() => e2.gehirnListe(m2.id, a.id), /nicht gefunden/);
  // Agent loeschen -> Gehirn weg
  e2.agentLoeschen(mandant.id, a.id, "t");
  assert.ok(!fs.existsSync(path.join(dir, "mandanten", mandant.id, "gehirn", a.id + ".json")));
});

test("Infrastruktur-Fehler (Modell weg) werden nicht als Lektion des Agenten gespeichert", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gehirn2-"));
  let n = 0;
  const e = createEngine({ dir, sandbox: { modus: "aus" }, modellWarteMs: [1], llm: async () => { if (n++ === 0) return { text: JSON.stringify(plan("a")) }; throw Object.assign(new Error("Kein Modell hat geantwortet"), { voruebergehend: true }); } });
  const { mandant } = e.mandantNeu({ name: "Infra AG", demoDaten: false });
  const a = e.agentSpeichern(mandant.id, { name: "Ina", autonomie: 3, werkzeuge: {} }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Ina", ziel: "Etwas tun", stunden: 0.1 }, "t");
  const l = await warteBis(e, mandant.id, l0.id, ["fertig", "fehler"], 30000);
  assert.strictEqual(l.status, "fehler");
  assert.strictEqual(e.gehirnListe(mandant.id, a.id).statistik.proArt.fehler, 0);
});
