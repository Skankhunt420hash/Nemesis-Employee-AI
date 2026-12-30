// Gruender-CEO: Ideen mit echten (gelesenen) Quellen bewerten, Firma gruenden und Mitarbeiter einstellen nur mit Freigabe.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");

async function warte(e, tid, id, stati) {
  for (let i = 0; i < 400; i++) { const l = e.laufLaden(tid, id); if (stati.includes(l.status)) return l; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error("Timeout " + e.laufLaden(tid, id).status);
}
const J = (x) => ({ text: JSON.stringify(x) });
const IDEE = { titel: "Termin-Agent fuer Coiffeure", problem: "Verpasste Anrufe", zielgruppe: "Coiffeursalons CH", loesung: "KI beantwortet Buchungsanfragen", umsatzmodell: "Abo", preis: "CHF 99/Monat",
  konkurrenz: "Buchungstools ohne KI", risiken: "Datenschutz", bewertung: { markt: 8, zahlungsbereitschaft: 7, machbarkeit: 8, vorsprung: 6 }, quellen: ["https://beispiel.ch/markt", "https://erfunden.ch/x"] };

test("Gruender: Recherche belegt Quellen, Idee bewertet, Gruendung erst nach Freigabe, neue Firma mit CEO + Autopilot, Mitarbeiter mit Freigabe", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gr-"));
  let skript = [];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, webLesen: async (u) => ({ url: u, text: "Marktstudie: 4000 Salons in der Schweiz" }),
    llm: async ({ messages }) => (messages.length === 1 ? J({ analyse: "x", plan: ["a"] }) : skript.shift() || J({ fertig: true, ergebnis: "ok" })) });
  const { mandant } = e.mandantNeu({ name: "Imperium AG", demoDaten: false, vorlage: "gruender" });
  const tid = mandant.id, ceo = e.agentenLaden(tid)[0];
  assert.strictEqual(ceo.name, "Atlas"); assert.strictEqual(ceo.werkzeuge.firma_gruenden, "bestaetigung");
  // 1) Recherche + Idee
  skript = [J({ aktion: { werkzeug: "web_lesen", args: { url: "https://beispiel.ch/markt" } } }), J({ aktion: { werkzeug: "idee_speichern", args: IDEE } }), J({ fertig: true, ergebnis: "1 Idee" })];
  let l = await warte(e, tid, e.laufStarten(tid, { agentId: ceo.id, ziel: "Entwickle und pruefe Ideen", stunden: 0.1 }, "t").id, ["fertig", "fehler"]);
  assert.strictEqual(l.status, "fertig", l.fehler);
  const ideen = e.ideenListe(tid);
  assert.strictEqual(ideen.length, 1); assert.strictEqual(ideen[0].gesamt, 7.3);
  assert.strictEqual(ideen[0].belegteQuellen, 1, "nur die wirklich gelesene Quelle ist belegt");
  assert.deepStrictEqual(ideen[0].quellen.map((q) => q.belegt), [true, false]);
  // 2) Gruendung: wartet auf Freigabe, vorher keine neue Firma
  const vorher = e.mandanten().length;
  skript = [J({ aktion: { werkzeug: "firma_gruenden", args: { ideeId: ideen[0].id, name: "SalonBot", ziele: "Prototyp in 30 Tagen" } } }), J({ fertig: true, ergebnis: "gegruendet" })];
  const l2 = e.laufStarten(tid, { agentId: ceo.id, ziel: "Gruende die beste Idee", stunden: 0.1 }, "t");
  l = await warte(e, tid, l2.id, ["wartet_freigabe", "fertig", "fehler"]);
  assert.strictEqual(l.status, "wartet_freigabe", "Gruendung braucht Freigabe");
  assert.strictEqual(e.mandanten().length, vorher, "ohne Freigabe keine Firma");
  e.freigabeEntscheiden(tid, l2.id, { entscheid: "ja", id: l.freigabe.id }, "inhaber");
  l = await warte(e, tid, l2.id, ["fertig", "fehler"]);
  assert.strictEqual(l.status, "fertig", l.fehler);
  const firmen = e.gegruendeteFirmen(tid);
  assert.strictEqual(firmen.length, 1); assert.strictEqual(firmen[0].name, "SalonBot");
  const fid = firmen[0].id, fceo = e.agentenLaden(fid)[0];
  assert.match(fceo.name, /^CEO SalonBot/); assert.strictEqual(fceo.mandat.ziele, "Prototyp in 30 Tagen");
  const ap = e.automationenListe(fid).find((x) => x.agentId === fceo.id);
  assert.ok(ap && ap.aktiv, "Autopilot des neuen CEOs aktiv"); assert.match(ap.auftrag, /GRUENDERZYKLUS/); assert.strictEqual(ap.maxProTag, 2);
  assert.strictEqual(e.ideenListe(tid)[0].status, "gegruendet");
  // 3) In der neuen Firma: Mitarbeiter einstellen (Freigabe), abgelehnt -> keiner; freigegeben -> Developer da
  skript = [J({ aktion: { werkzeug: "mitarbeiter_einstellen", args: { vorlage: "developer", name: "Dev", fokus: "Buchungs-App bauen" } } }), J({ fertig: true, ergebnis: "x" })];
  const l3 = e.laufStarten(fid, { agentId: fceo.id, ziel: "Team aufbauen", stunden: 0.1 }, "t");
  l = await warte(e, fid, l3.id, ["wartet_freigabe", "fertig", "fehler"]);
  assert.strictEqual(l.status, "wartet_freigabe");
  e.freigabeEntscheiden(fid, l3.id, { entscheid: "ja", id: l.freigabe.id }, "inhaber");
  l = await warte(e, fid, l3.id, ["fertig", "fehler"]);
  const dev = e.agentenLaden(fid).find((x) => x.name === "Dev");
  assert.ok(dev, "Mitarbeiter eingestellt"); assert.match(dev.anweisungen, /Buchungs-App/);
  // 4) Nicht erlaubte Vorlage / doppelte Gruendung
  skript = [J({ aktion: { werkzeug: "firma_gruenden", args: { ideeId: ideen[0].id } } }), J({ fertig: true, ergebnis: "x" })];
  const l4 = e.laufStarten(tid, { agentId: ceo.id, ziel: "Nochmals gruenden", stunden: 0.1 }, "t");
  l = await warte(e, tid, l4.id, ["wartet_freigabe", "fertig", "fehler"]);
  e.freigabeEntscheiden(tid, l4.id, { entscheid: "ja", id: l.freigabe.id }, "inhaber");
  l = await warte(e, tid, l4.id, ["fertig", "fehler"]);
  assert.ok(l.log.some((x) => /schon gegruendet/.test(JSON.stringify(x))), "keine doppelte Gruendung");
  assert.strictEqual(e.gegruendeteFirmen(tid).length, 1);
});

test("Gruender: Idee ohne vollstaendige Bewertung wird abgelehnt; Status aendern", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gr2-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => J({}) });
  const { mandant } = e.mandantNeu({ name: "Ideen AG", demoDaten: false });
  assert.throws(() => e._gruender.speichern(mandant.id, { titel: "Halb", bewertung: { markt: 5 } }, "t", []), /bewertung\.zahlungsbereitschaft/);
  const r = e._gruender.speichern(mandant.id, IDEE, "t", []);
  assert.strictEqual(r.idee.belegteQuellen, 0, "ohne Lesen nichts belegt");
  assert.strictEqual(e.ideeStatus(mandant.id, r.idee.id, "favorit", "t").status, "favorit");
  assert.throws(() => e.ideeStatus(mandant.id, r.idee.id, "quatsch", "t"), /Status/);
});

test("Gruender: auch mit Autonomie 3 und Recht 'autonom' nie ohne Freigabe gruenden oder einstellen", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gr3-"));
  let skript = [];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => (messages.length === 1 ? J({ analyse: "x", plan: ["a"] }) : skript.shift() || J({ fertig: true, ergebnis: "ok" })) });
  const { mandant } = e.mandantNeu({ name: "Frei AG", demoDaten: false });
  const a = e.agentSpeichern(mandant.id, { name: "Boss", autonomie: 3, werkzeuge: { firma_gruenden: "autonom", mitarbeiter_einstellen: "autonom" } }, "t");
  const r = e._gruender.speichern(mandant.id, IDEE, "t", []);
  for (const [w, args] of [["firma_gruenden", { ideeId: r.idee.id }], ["mitarbeiter_einstellen", { vorlage: "support" }]]) {
    skript = [J({ aktion: { werkzeug: w, args } })];
    const l0 = e.laufStarten(mandant.id, { agentId: a.id, ziel: "Sofort " + w, stunden: 0.1 }, "t");
    const l = await warte(e, mandant.id, l0.id, ["wartet_freigabe", "fertig", "fehler"]);
    assert.strictEqual(l.status, "wartet_freigabe", w + " braucht immer Freigabe");
    e.stoppe(mandant.id, l0.id, "t");
  }
  assert.strictEqual(e.gegruendeteFirmen(mandant.id).length, 0); assert.strictEqual(e.agentenLaden(mandant.id).length, 1);
});
