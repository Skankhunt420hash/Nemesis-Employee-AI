// Premium-Builder: Auftrag -> Plan (CEO) -> Team -> Mission bis objektiv geprueft (inkl. Reparatur) -> live nur durch Menschen -> Weiterbauen.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const { createEngine } = require("../app/agenten/engine.js");
const { createHttp } = require("../app/agenten/http.js");
const J = (o) => JSON.stringify(o);
const warte = async (f, ms) => { for (let i = 0; i < (ms || 10000) / 40; i++) { const x = await f(); if (x) return x; await new Promise((r) => setTimeout(r, 40)); } return null; };

test("Premium-Builder: Plan, Team, Reparatur bis geprueft, Live erst nach Freigabe, Live-Seite isoliert, Weiterbauen, Stopp", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-bau-"));
  const Q = { ceo: [], dev: [] };
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ system, messages }) => {
    if (messages.length === 1) return { text: J({ analyse: "x", plan: ["a"] }) };
    const k = /Builder-CEO/.test(system) ? "ceo" : "dev";
    return { text: Q[k].shift() || J({ fertig: true, ergebnis: "ok" }) };
  } });
  const H = createHttp(e, { html: () => "" });
  const srv = http.createServer(async (req, res) => { const p = new URL(req.url, "http://x").pathname; if (!(await H.handle(req, res, p, req.headers["x-admin"] === "1"))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); t.after(() => srv.close());
  const B = "http://127.0.0.1:" + srv.address().port;
  const f = async (m, p, b, admin) => { const r = await fetch(B + p, { method: m, headers: Object.assign({ "Content-Type": "application/json" }, admin === false ? {} : { "x-admin": "1" }), body: b ? J(b) : undefined, redirect: "manual" }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (x) {} return { s: r.status, j, t: tx, h: r.headers }; };
  const { mandant } = e.mandantNeu({ name: "Bau AG", demoDaten: false }); const tid = mandant.id, M = "/zentrale/api/m/" + tid;

  // Plan des CEO: PLAN.md + pruefbare Kriterien; ein ungueltiges Kriterium wird verworfen
  Q.ceo = [J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "PLAN.md", inhalt: "# Plan\n- Rezepte speichern" } } }),
    J({ fertig: true, ergebnis: J({ titel: "RezeptBox", zusammenfassung: "Rezepte sammeln.", anforderungen: ["Rezepte hinzufuegen", "Liste anzeigen"],
      kriterien: [{ art: "enthaelt", pfad: "index.html", muster: "RezeptBox", text: "Name sichtbar" }, { art: "datei", pfad: "app.js", text: "Logik" }, { art: "kaputt" }] }) })];
  // Entwickler: 1. Versuch ohne viewport und ohne app.js -> Guardian durchgefallen -> Reparatur
  Q.dev = [J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "index.html", inhalt: "<html><head><title>RezeptBox</title></head><body>RezeptBox</body></html>" } } }), J({ fertig: true, ergebnis: "fertig (behauptet)" }),
    J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "index.html", inhalt: "<html><head><meta name=\"viewport\" content=\"width=device-width\"><title>RezeptBox</title></head><body><h1>RezeptBox</h1><script src=\"app.js\"></script><script>localStorage.setItem('x','1');document.body.dataset.ok=localStorage.getItem('x')</script></body></html>" } } }),
    J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "app.js", inhalt: "window.rezepte=[];" } } }), J({ fertig: true, ergebnis: "repariert" })];

  let r = await f("POST", M + "/bauten", { auftrag: "kurz" }); assert.strictEqual(r.s, 400);
  r = await f("POST", M + "/bauten", { auftrag: "Baue mir eine App, in der ich meine Rezepte sammle" }, false); assert.strictEqual(r.s, 401, "ohne Anmeldung kein Bau");
  const bau0 = e.bauNeu(tid, { auftrag: "Baue mir eine App, in der ich meine Rezepte sammle" }, "admin");
  const id = bau0.id; assert.strictEqual(bau0.status, "planung"); assert.strictEqual(bau0.fortschritt, 10);
  // Live vor Fertigstellung: verboten (gleicher Takt, der Bau kann noch nicht fertig sein)
  assert.throws(() => e.bauLive(tid, id, true, "admin"), /fertig und geprueft/);
  const namen = e.agentenLaden(tid).map((a) => a.name).sort(); assert.deepStrictEqual(namen, ["Builder-CEO", "Builder-Entwickler", "Builder-Tester"]);
  const dev = e.agentenLaden(tid).find((a) => a.name === "Builder-Entwickler"); assert.ok(dev.team.length === 1 && dev.werkzeuge.delegieren === "autonom");


  const fertig = await warte(async () => { const x = (await f("GET", M + "/bauten/" + id)).j.bau; return ["bereit", "blockiert", "gestoppt"].includes(x.status) ? x : null; }, 15000);
  assert.ok(fertig, "Bau endet"); assert.strictEqual(fertig.status, "bereit", J(fertig.log));
  assert.strictEqual(fertig.titel, "RezeptBox"); assert.strictEqual(fertig.fortschritt, 100);
  assert.deepStrictEqual(fertig.kriterien.map((k) => k.ok), [true, true, true, true], "alle Kriterien objektiv bestanden");
  assert.strictEqual(fertig.kriterien.length, 4, "ungueltiges Kriterium verworfen, Grundkriterien dabei");
  assert.strictEqual(fertig.iteration, 2, "Reparatur-Durchgang nach durchgefallener Pruefung");
  assert.ok(fs.existsSync(path.join(dir, "mandanten", tid, "projekte", fertig.projekt, "PLAN.md")) || e.agentLinkDateien(tid, fertig.projekt).some((x) => x.pfad === "PLAN.md"), "PLAN.md geschrieben");
  assert.ok(fertig.live === null);

  // Live stellen (Mensch) -> eigene Seite, isoliert, mit Speicher-Ersatz
  r = await f("POST", M + "/bauten/" + id + "/live", { an: true }); assert.strictEqual(r.j.bau.status, "live"); const tok = r.j.bau.live.token;
  r = await f("GET", "/zentrale/live/" + tok + "/", null, false); assert.strictEqual(r.s, 200);
  assert.match(r.t, /RezeptBox/); assert.match(r.h.get("content-security-policy"), /^sandbox allow-scripts/); assert.ok(!/allow-same-origin/.test(r.h.get("content-security-policy")));
  assert.ok(r.t.indexOf("defineProperty(window,\"localStorage\"") < r.t.indexOf("<title>"), "Speicher-Ersatz vor App-Code");
  r = await f("GET", "/zentrale/live/" + tok + "/app.js", null, false); assert.match(r.t, /rezepte/);
  r = await f("GET", "/zentrale/live/" + tok + "/..%2F..%2Fmandant.json", null, false); assert.strictEqual(r.s, 404, "Pfadschutz");
  r = await f("GET", "/zentrale/live/" + "f".repeat(32) + "/", null, false); assert.strictEqual(r.s, 404);

  // Weiterbauen: neue Mission im selben Projekt
  Q.dev = [J({ aktion: { werkzeug: "datei_ersetzen", args: { pfad: "index.html", alt: "<h1>RezeptBox</h1>", neu: "<h1>RezeptBox</h1><input placeholder=\"Suche\">" } } }), J({ fertig: true, ergebnis: "Suche eingebaut" })];
  r = await f("POST", M + "/bauten/" + id + "/weiter", { wunsch: "Fuege eine Suche hinzu" }); assert.strictEqual(r.j.bau.status, "bauen");
  const w = await warte(async () => { const x = (await f("GET", M + "/bauten/" + id)).j.bau; return ["live", "bereit", "blockiert"].includes(x.status) ? x : null; }, 15000);
  assert.strictEqual(w.status, "live", "bleibt live nach geprueftem Weiterbau");
  r = await f("GET", "/zentrale/live/" + tok + "/", null, false); assert.match(r.t, /Suche/);
  // Offline
  r = await f("POST", M + "/bauten/" + id + "/live", { an: false }); assert.strictEqual(r.j.bau.status, "bereit");
  assert.strictEqual((await f("GET", "/zentrale/live/" + tok + "/", null, false)).s, 404);
  r = await f("GET", M + "/bauten"); assert.strictEqual(r.j.bauten.length, 1); assert.strictEqual(r.j.bauten[0].titel, "RezeptBox");

  // Stopp waehrend der Planung; Team wird wiederverwendet (keine Duplikate)
  Q.ceo = [];
  r = await f("POST", M + "/bauten", { auftrag: "Baue eine Todo-App fuer mein Team mit Faelligkeiten" }); const id2 = r.j.bau.id;
  r = await f("POST", M + "/bauten/" + id2 + "/stopp"); assert.strictEqual(r.j.bau.status, "gestoppt");
  assert.strictEqual(e.agentenLaden(tid).length, 3, "Team wiederverwendet");
});
