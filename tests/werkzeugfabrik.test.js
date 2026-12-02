// Werkzeug-Fabrik (Masterplan Phase 6): fehlende Faehigkeit -> Werkzeug gebaut -> getestet -> nach Freigabe registriert -> genutzt.
// Modell ist ein Skript; Werkzeug-Code laeuft wirklich im isolierten Kindprozess.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const { createEngine } = require("../app/agenten/engine.js");
const H = require("../app/agenten/http.js");

function skript(s) {
  const pos = {};
  return async ({ system }) => {
    const name = (system.match(/^Du bist ([^,]+),/) || [])[1];
    pos[name] = pos[name] || 0; let r = (s[name] || [])[pos[name]++];
    if (r === undefined) r = { fertig: true, ergebnis: "Skript zu Ende" };
    return { text: JSON.stringify(r) };
  };
}
const plan = () => ({ analyse: "Test", plan: ["Arbeiten"] });
const tu = (werkzeug, args) => ({ gedanke: werkzeug, aktion: { werkzeug, args } });
async function warte(e, tid, id, stati) {
  const bis = Date.now() + 30000;
  for (;;) { const l = e.laufLaden(tid, id); if (stati.includes(l.status)) return l; if (Date.now() > bis) throw new Error("Timeout " + l.status + JSON.stringify(l.log.slice(-4))); await new Promise((r) => setTimeout(r, 30)); }
}
const FALSCH = "module.exports = function (e) { return { brutto: e.netto * e.satz }; }";
const RICHTIG = "module.exports = function (e) { return { brutto: Math.round(e.netto * (1 + e.satz / 100) * 100) / 100 }; }";
const BAU = (code) => ({ name: "preis_mwst", titel: "Preis mit MWST", beschreibung: "Rechnet einen Netto-Preis in Brutto um (Schweizer MWST)", args: '{"netto":100,"satz":8.1}', code,
  tests: [{ eingabe: { netto: 100, satz: 8.1 }, erwartet: { brutto: 108.1 } }, { eingabe: { netto: 19.9, satz: 2.6 }, erwartet: { brutto: 20.42 } }] });

test("Phase 6 Ende-zu-Ende: Agent baut Werkzeug, korrigiert nach roten Tests, Mensch gibt frei, Agent nutzt es", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-fabrik-"));
  const s = {
    Kai: [plan(), tu("werkzeug_bauen", BAU(FALSCH)), tu("werkzeug_bauen", BAU(RICHTIG)), { fertig: true, ergebnis: "Werkzeug x_preis_mwst gebaut, Tests gruen, wartet auf Freigabe" },
      // zweiter Lauf: vor der Freigabe nicht nutzbar
      plan(), tu("x_preis_mwst", { netto: 50, satz: 8.1 }), { fertig: true, ergebnis: "ging nicht" },
      // dritter Lauf: nach Freigabe und Rechtevergabe
      plan(), tu("x_preis_mwst", { netto: 250, satz: 8.1 }), { fertig: true, ergebnis: "Brutto 270.25" }],
  };
  const meld = [];
  const e = createEngine({ dir, llm: skript(s), sandbox: { modus: "aus" }, melde: (x) => meld.push(x) });
  const { mandant } = e.mandantNeu({ name: "Fabrik AG", demoDaten: false });
  const tid = mandant.id;
  e.agentSpeichern(tid, { name: "Kai", autonomie: 2, werkzeuge: { werkzeug_bauen: "autonom", datei_lesen: "autonom" } }, "admin");

  // 1) bauen: Version 1 rot, Version 2 gruen
  let l = await warte(e, tid, e.laufStarten(tid, { agent: "Kai", ziel: "Wir brauchen ein Werkzeug fuer MWST-Preise", stunden: 0.1 }, "admin").id, ["fertig", "fehler"]);
  assert.strictEqual(l.status, "fertig", l.fehler);
  const beob = l.verlauf.filter((v) => v.werkzeug === "werkzeug_bauen").map((v) => JSON.parse(v.beobachtung.replace(/^FEHLER: /, "")));
  assert.strictEqual(beob[0].testsBestanden, false, "Version 1 faellt durch");
  assert.ok(beob[0].faelle[0].erhalten.brutto === 810, "echtes falsches Ergebnis zurueckgemeldet");
  assert.strictEqual(beob[1].testsBestanden, true, "Version 2 besteht");
  let w = e._fabrik.holen(tid, "preis_mwst");
  assert.strictEqual(w.status, "getestet"); assert.strictEqual(w.aktiv, null, "nie automatisch freigegeben");
  assert.ok(meld.some((m) => /wartet auf deine Freigabe/.test(m.ergebnis)), "Handy-Meldung");

  // 2) vor Freigabe: Agent kann es nicht nutzen (auch mit Recht nicht)
  e.agentSpeichern(tid, Object.assign({}, e.agentHolen(tid, "Kai"), { werkzeuge: { werkzeug_bauen: "autonom", x_preis_mwst: "autonom" } }), "admin");
  l = await warte(e, tid, e.laufStarten(tid, { agent: "Kai", ziel: "Rechne 50 CHF netto mit MWST", stunden: 0.1 }, "admin").id, ["fertig", "fehler"]);
  assert.ok(l.log.some((x) => x.typ === "gesperrt" && x.werkzeug === "x_preis_mwst"), "vor Freigabe gesperrt");

  // 3) Freigabe: Agent darf nicht, Mensch darf nur gruene Version
  assert.throws(() => e._fabrik.freigeben(tid, "preis_mwst", 2, "agent:" + e.agentHolen(tid, "Kai").id), /Agenten koennen/);
  assert.throws(() => e._fabrik.freigeben(tid, "preis_mwst", 1, "admin"), /Tests bestanden/);
  w = e._fabrik.freigeben(tid, "preis_mwst", 2, "admin");
  assert.strictEqual(w.aktiv, 2);
  l = await warte(e, tid, e.laufStarten(tid, { agent: "Kai", ziel: "Rechne 250 CHF netto mit MWST", stunden: 0.1 }, "admin").id, ["fertig", "fehler"]);
  const nutz = l.verlauf.find((v) => v.werkzeug === "x_preis_mwst");
  assert.ok(nutz && nutz.ok, JSON.stringify(nutz));
  assert.deepStrictEqual(JSON.parse(nutz.beobachtung).ergebnis, { brutto: 270.25 }, "Werkzeug wirklich ausgefuehrt");
  const au = e.auditLesen(tid);
  const frei = au.find((x) => x.aktion === "werkzeug.freigegeben");
  assert.ok(frei && frei.d.hash === w.aktiveVersion.hash, "Freigabe mit Code-Hash im Audit");
  assert.ok(e.auditPruefen(tid).ok);
});

test("Registry: Rechte, Deaktivieren, Zurueck auf Version, Export/Import, Mandanten getrennt, Namensschutz", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-fabrik2-"));
  const s = { Lea: [plan(), tu("x_zaehle", { text: "a b c" }), { fertig: true, ergebnis: "x" }, plan(), tu("x_zaehle", { text: "a" }), { fertig: true, ergebnis: "x" }] };
  const e = createEngine({ dir, llm: skript(s), sandbox: { modus: "aus" } });
  const A = e.mandantNeu({ name: "Mandant A", demoDaten: false }).mandant.id, B = e.mandantNeu({ name: "Mandant B", demoDaten: false }).mandant.id;
  const z1 = { name: "zaehle", titel: "Woerter zaehlen", beschreibung: "Zaehlt Woerter", code: "module.exports = function (e) { return e.text.split(/\\s+/).filter(Boolean).length; }", tests: [{ eingabe: { text: "a b c" }, erwartet: 3 }] };
  await e._fabrik.entwurf(A, z1, "admin"); e._fabrik.freigeben(A, "zaehle", 1, "admin");
  await e._fabrik.entwurf(A, Object.assign({}, z1, { code: "module.exports = function (e) { return e.text.length; }", tests: [{ eingabe: { text: "abc" }, erwartet: 3 }] }), "admin");
  e._fabrik.freigeben(A, "zaehle", 2, "admin");
  assert.strictEqual(e._fabrik.holen(A, "zaehle").aktiv, 2);
  e._fabrik.freigeben(A, "zaehle", 1, "admin");   // zurueck auf Version 1
  assert.strictEqual(e._fabrik.holen(A, "zaehle").aktiv, 1);
  // ohne Recht gesperrt
  e.agentSpeichern(A, { name: "Lea", autonomie: 2, werkzeuge: { datei_lesen: "autonom" } }, "admin");
  let l = await warte(e, A, e.laufStarten(A, { agent: "Lea", ziel: "Zaehle die Woerter", stunden: 0.1 }, "admin").id, ["fertig", "fehler"]);
  assert.ok(l.log.some((x) => x.typ === "gesperrt" && x.werkzeug === "x_zaehle"), "ohne Recht gesperrt");
  // Mandant B kennt das Werkzeug nicht
  assert.strictEqual(e._fabrik.alsWerkzeug(B, "x_zaehle"), null);
  assert.throws(() => e._fabrik.holen(B, "zaehle"), /nicht gefunden/);
  // Export -> Import in B: neuer Entwurf, nicht aktiv
  const ex = e._fabrik.exportieren(A, "zaehle");
  const imp = await e._fabrik.importieren(B, ex, "admin");
  assert.strictEqual(imp.aktiv, null); assert.strictEqual(imp.status, "getestet");
  // Deaktivieren
  e._fabrik.deaktivieren(A, "zaehle", "admin");
  assert.strictEqual(e._fabrik.alsWerkzeug(A, "x_zaehle"), null);
  // Namensschutz und Pflichtfelder
  await assert.rejects(e._fabrik.entwurf(A, Object.assign({}, z1, { name: "datei_lesen" }), "admin"), /eingebauten/);
  await assert.rejects(e._fabrik.entwurf(A, Object.assign({}, z1, { name: "../hack" }), "admin"), /Ungueltiger/);
  await assert.rejects(e._fabrik.entwurf(A, Object.assign({}, z1, { tests: [] }), "admin"), /Test/);
  // Rechte auf eigene Werkzeuge bleiben beim Speichern erhalten, erfundene eingebaute nicht
  const ag = e.agentSpeichern(A, Object.assign({}, e.agentHolen(A, "Lea"), { werkzeuge: { x_zaehle: "autonom", gibts_nicht: "autonom" } }), "admin");
  assert.strictEqual(e.agentHolen(A, ag.id).werkzeuge.x_zaehle, "autonom");
  assert.ok(!("gibts_nicht" in e.agentHolen(A, ag.id).werkzeuge));
});

test("HTTP: Liste, Anlegen, Freigeben ueber die Zentrale-API; Kunde nur im eigenen Mandanten", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-fabrik3-"));
  const e = createEngine({ dir, llm: async () => ({ text: "{}" }), sandbox: { modus: "aus" } });
  const { mandant, token } = e.mandantNeu({ name: "Kunde Http", demoDaten: false });
  const B = e.mandantNeu({ name: "Anderer Kunde", demoDaten: false }).mandant.id;
  const h = H.createHttp(e, { html: () => "x" });
  const srv = http.createServer(async (q, r) => { if (!(await h.handle(q, r, new URL(q.url, "http://x").pathname, false))) { r.writeHead(404); r.end(); } });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const f = async (m, p, b) => { const r = await fetch("http://127.0.0.1:" + srv.address().port + "/zentrale/api" + p, { method: m, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json() }; };
  try {
    const neu = await f("POST", "/m/" + mandant.id + "/werkzeuge", { name: "verdopple", code: "module.exports = function (e) { return e * 2; }", tests: [{ eingabe: 21, erwartet: 42 }] });
    assert.strictEqual(neu.s, 200, JSON.stringify(neu.j)); assert.strictEqual(neu.j.werkzeug.status, "getestet");
    const fr = await f("POST", "/m/" + mandant.id + "/werkzeuge/verdopple/freigeben", { version: 1 });
    assert.strictEqual(fr.j.werkzeug.aktiv, 1);
    const li = await f("GET", "/m/" + mandant.id + "/werkzeuge");
    assert.strictEqual(li.j.werkzeuge[0].werkzeug, "x_verdopple"); assert.match(li.j.isolation, /Kindprozess/);
    assert.strictEqual((await f("GET", "/m/" + B + "/werkzeuge")).s, 403, "fremder Mandant gesperrt");
  } finally { srv.close(); }
});
