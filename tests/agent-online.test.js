// Agent online (eigener Link auf dem Server) und Laden (Agenten verkaufen): echte HTTP-Aufrufe gegen createHttp + Engine.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const { createEngine } = require("../app/agenten/engine.js");
const { createHttp } = require("../app/agenten/http.js");
const J = (o) => JSON.stringify(o);

test("Agent-Link: aus per Standard, Auftrag, eigener Ordner, Freigabe per Link, Vorschau-Sandbox, Pfadschutz, fremder Lauf gesperrt, Link neu/aus", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-aon-"));
  let skript = [];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => ({ text: messages.length === 1 ? J({ analyse: "x", plan: ["a"] }) : skript.shift() || J({ fertig: true, ergebnis: "ok" }) }) });
  const H = createHttp(e, { html: () => "<h1>z</h1>" });
  const srv = http.createServer(async (req, res) => { const p = new URL(req.url, "http://x").pathname; if (!(await H.handle(req, res, p, req.headers["x-admin"] === "1"))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); t.after(() => srv.close());
  const B = "http://127.0.0.1:" + srv.address().port;
  const f = async (m, p, b, admin) => { const r = await fetch(B + p, { method: m, headers: Object.assign({ "Content-Type": "application/json" }, admin ? { "x-admin": "1" } : {}), body: b ? J(b) : undefined, redirect: "manual" }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (x) {} return { s: r.status, j, t: tx, h: r.headers }; };
  const { mandant } = e.mandantNeu({ name: "Link AG", demoDaten: false }); const tid = mandant.id;
  const ag = e.agentSpeichern(tid, { name: "Nova", rolle: "App-Bauerin", autonomie: 3, werkzeuge: { datei_schreiben: "autonom", datei_lesen: "autonom", aufgabe_anlegen: "bestaetigung" } }, "t");
  const anderer = e.agentSpeichern(tid, { name: "Max", rolle: "Office", werkzeuge: { dokument_erstellen: "autonom" } }, "t");
  // Standard: aus
  let r = await f("GET", "/zentrale/api/m/" + tid + "/agenten/" + ag.id + "/online", null, true); assert.strictEqual(r.j.an, false);
  r = await f("GET", "/zentrale/a/" + "0".repeat(32) + "/"); assert.strictEqual(r.s, 404);
  r = await f("POST", "/zentrale/api/m/" + tid + "/agenten/" + ag.id + "/online", { an: true }); assert.strictEqual(r.s, 401, "ohne Anmeldung kein Einschalten");
  r = await f("POST", "/zentrale/api/m/" + tid + "/agenten/" + ag.id + "/online", { an: true }, true); assert.ok(r.j.an); const tok = r.j.token; assert.match(tok, /^[0-9a-f]{32}$/);
  const L = "/zentrale/a/" + tok + "/";
  r = await f("GET", L); assert.strictEqual(r.s, 200); assert.match(r.t, /Was soll dein Agent tun/); assert.match(r.h.get("content-security-policy"), /default-src 'self'/); assert.strictEqual(r.h.get("x-frame-options"), "DENY");
  r = await f("GET", L + "api/zustand"); assert.strictEqual(r.j.agent.name, "Nova"); assert.deepStrictEqual(r.j.laeufe, []);
  // Auftrag: baut eine App im eigenen Ordner, dann Freigabe-Werkzeug
  skript = [J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "index.html", inhalt: "<h1>Rezepte</h1><script>1</script>" } } }), J({ aktion: { werkzeug: "aufgabe_anlegen", args: { titel: "Logo bestellen" } } }), J({ fertig: true, ergebnis: "App gebaut" })];
  r = await f("POST", L + "api/auftrag", { ziel: "Baue eine Rezepte-App" }); assert.strictEqual(r.s, 200, r.t); const lauf = r.j.lauf;
  let z; for (let i = 0; i < 100; i++) { z = (await f("GET", L + "api/zustand")).j; if (z.freigaben.length) break; await new Promise((x) => setTimeout(x, 50)); }
  assert.strictEqual(z.freigaben[0].werkzeug, "aufgabe_anlegen"); assert.strictEqual(z.freigaben[0].lauf, lauf);
  assert.ok(!e._office(tid).aufgaben.some((a) => /Logo/.test(a.titel)), "vor Freigabe nichts ausgefuehrt");
  assert.strictEqual(e.laufLaden(tid, lauf).projekt, e.agentOnline(tid, ag.id).projekt, "eigener Projektordner");
  r = await f("POST", L + "api/freigabe", { lauf, ja: true }); assert.strictEqual(r.s, 200, r.t);
  for (let i = 0; i < 100; i++) { if (e.laufLaden(tid, lauf).status === "fertig") break; await new Promise((x) => setTimeout(x, 50)); }
  assert.strictEqual(e.laufLaden(tid, lauf).status, "fertig"); assert.ok(e._office(tid).aufgaben.some((a) => /Logo/.test(a.titel)));
  r = await f("GET", L + "api/lauf/" + lauf); assert.ok(r.j.log.some((x) => x.werkzeug === "datei_schreiben")); assert.match(r.j.ergebnis, /App gebaut/);
  r = await f("GET", L + "api/dateien"); assert.deepStrictEqual(r.j.dateien.map((x) => x.pfad), ["index.html"]);
  r = await f("GET", L + "api/datei?pfad=index.html"); assert.match(r.j.inhalt, /Rezepte/);
  r = await f("GET", L + "v/index.html"); assert.match(r.t, /Rezepte/); assert.match(r.h.get("content-security-policy"), /^sandbox/);
  r = await f("GET", L + "api/datei?pfad=" + encodeURIComponent("../../mandant.json")); assert.notStrictEqual(r.s, 200, "Pfadschutz");
  r = await f("GET", L + "v/..%2F..%2Fmandant.json"); assert.strictEqual(r.s, 404, "Pfadschutz Vorschau");
  // Lauf eines anderen Agenten ist ueber diesen Link nicht sichtbar/steuerbar
  const fremd = e.laufStarten(tid, { agentId: anderer.id, ziel: "Etwas anderes tun" }, "t");
  r = await f("GET", L + "api/lauf/" + fremd.id); assert.strictEqual(r.s, 403);
  r = await f("POST", L + "api/freigabe", { lauf: fremd.id, ja: true }); assert.strictEqual(r.s, 403);
  // Neuer Link: alter ungueltig; aus: weg
  r = await f("POST", "/zentrale/api/m/" + tid + "/agenten/" + ag.id + "/online", { an: true, neu: true }, true); assert.notStrictEqual(r.j.token, tok);
  assert.strictEqual((await f("GET", L + "api/zustand")).s, 404);
  r = await f("POST", "/zentrale/api/m/" + tid + "/agenten/" + ag.id + "/online", { an: false }, true); assert.strictEqual(r.j.an, false);
  assert.strictEqual((await f("GET", "/zentrale/a/" + r.j.token + "/")).s, 404);
});

test("Laden: geschlossen per Standard, Angebot, Validierung, oeffentliche Seite escaped, Download nur mit Geheimadresse und ohne Gehirn", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-laden-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => J({}) });
  const H = createHttp(e, { html: () => "" });
  const srv = http.createServer(async (req, res) => { const p = new URL(req.url, "http://x").pathname; if (!(await H.handle(req, res, p, req.headers["x-admin"] === "1"))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); t.after(() => srv.close());
  const B = "http://127.0.0.1:" + srv.address().port;
  const f = async (m, p, b, admin) => { const r = await fetch(B + p, { method: m, headers: Object.assign({ "Content-Type": "application/json" }, admin ? { "x-admin": "1" } : {}), body: b ? J(b) : undefined }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (x) {} return { s: r.status, j, t: tx, h: r.headers }; };
  const { mandant } = e.mandantNeu({ name: "Agenten Shop", demoDaten: false }); const tid = mandant.id;
  const ag = e.agentSpeichern(tid, { name: "Coiffeur <b>Pro</b>", rolle: "Termin-Agent", werkzeuge: { web_lesen: "autonom", dokument_erstellen: "autonom" } }, "t");
  e.gehirnMerken(tid, ag.id, { art: "fakt", text: "GEHEIMES Kundenwissen 4711" }, "t");
  let r = await f("GET", "/zentrale/laden/" + tid); assert.strictEqual(r.s, 404, "Laden zu per Standard");
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { agent: ag.id, preis: "abc" }, true); assert.strictEqual(r.s, 400);
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { agent: ag.id, preis: "49", kaufLink: "javascript:alert(1)" }, true); assert.strictEqual(r.s, 400);
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { agent: ag.id, preis: "49", waehrung: "CHF", beschreibung: "Bucht <script>x</script> Termine", kaufLink: "https://buy.stripe.com/test_123" }, true);
  assert.strictEqual(r.s, 200, r.t); const dl = r.j.produkte[0].dl; assert.match(dl, /^[0-9a-f]{32}$/);
  r = await f("GET", "/zentrale/laden/" + tid); assert.strictEqual(r.s, 404, "Angebot allein oeffnet den Laden nicht");
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { laden: { offen: true } }); assert.strictEqual(r.s, 401, "ohne Anmeldung nicht oeffnen");
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { laden: { offen: true } }, true); assert.ok(r.j.offen);
  r = await f("GET", "/zentrale/laden/" + tid); assert.strictEqual(r.s, 200);
  assert.match(r.t, /CHF 49/); assert.match(r.t, /href="https:\/\/buy\.stripe\.com\/test_123"/);
  assert.ok(!r.t.includes("<script>x") && r.t.includes("&lt;script&gt;") && r.t.includes("Coiffeur &lt;b&gt;Pro"), "escaped");
  assert.ok(!r.t.includes(dl), "Download-Adresse nicht oeffentlich"); assert.match(r.h.get("content-security-policy"), /default-src 'none'/);
  r = await f("GET", "/zentrale/laden/" + tid + "/" + ag.id + "/" + "a".repeat(32)); assert.strictEqual(r.s, 404, "falscher Download-Schluessel");
  r = await f("GET", "/zentrale/laden/" + tid + "/" + ag.id + "/" + dl); assert.strictEqual(r.s, 200);
  assert.match(r.h.get("content-disposition"), /agent-coiffeur-b-pro-b\.js/); assert.match(r.t, /^#!\/usr\/bin\/env node/);
  assert.ok(r.t.includes("Termin-Agent") && !r.t.includes("GEHEIMES Kundenwissen"), "ohne Gehirn verkauft");
  r = await f("POST", "/zentrale/api/m/" + tid + "/laden", { agent: ag.id, entfernen: true }, true); assert.strictEqual(r.j.produkte.length, 0);
  r = await f("GET", "/zentrale/laden/" + tid + "/" + ag.id + "/" + dl); assert.strictEqual(r.s, 404, "nach Entfernen kein Download");
});
