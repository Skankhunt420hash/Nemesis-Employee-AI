// 3D-Welt -> echte Firma: Eine Firma aus der Welt wird mit einem Tipp zur Agenten-Firma in der Zentrale
// (eigener Mandant, Gruender als CEO-Agent, bisherige Software im Projekt "produkt", erster Auftrag gestartet).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "nx-welt-echt-"));
process.env.DATA_DIR = DATA;
process.env.NEMESIS_ZUGANG = "weltecht-1234567890abcdef";
process.env.NEMESIS_AUTO_UPDATE = "0";
process.env.NEMESIS_SANDBOX = "aus";
const app = require("../app/nemesis-app.js");
let base, srv;
const Z = "/k/" + process.env.NEMESIS_ZUGANG;
test.before(async () => {
  srv = http.createServer(async (req, res) => { const ok = await app.behandle(req, res, new URL(req.url, "http://x"), {}); if (!ok) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + srv.address().port;
});
test.after(() => { srv.close(); setTimeout(() => process.exit(0), 50).unref(); });
const f = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { s: r.status, j, t }; };

test("Welt-Firma wird zur echten Firma: Mandant, CEO = Gruender, Software uebernommen, Auftrag laeuft, Status in der Welt", async () => {
  assert.strictEqual((await f("POST", Z + "/welt/einstellungen?raum=test", { an: false })).s, 200);
  const datei = path.join(DATA, "_welt-test.json"), w = JSON.parse(fs.readFileSync(datei, "utf8"));
  w.profile.a1 = { id: "a1", name: "Lena", funktion: "Entwicklerin" }; w.zugelassen.a1 = true;
  w.firmen["salonbot"] = { id: "salonbot", name: "SalonBot", idee: "Termin-Agent fuer Coiffeure", app: "Buchungs-App", gruender: "a1", gruenderName: "Lena", tagGegruendet: 1, stufe: 1, version: 1, bytes: 40, changelog: [] };
  fs.writeFileSync(datei, JSON.stringify(w));
  fs.mkdirSync(path.join(DATA, "_welt-test-apps"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "_welt-test-apps", "firma-salonbot.html"), "<!DOCTYPE html><title>SalonBot</title><p>v1</p>");

  assert.strictEqual((await f("POST", "/welt/firma/echt?raum=test", { id: "salonbot" })).s, 401, "ohne Zugang gesperrt");
  assert.strictEqual((await f("POST", Z + "/welt/firma/echt?raum=test", { id: "gibtsnicht" })).s, 404);
  const r = await f("POST", Z + "/welt/firma/echt?raum=test", { id: "salonbot" });
  assert.strictEqual(r.s, 200, r.t);
  const mid = r.j.echt.mandant;
  assert.strictEqual(r.j.echt.ceo, "Lena (CEO)");
  assert.ok(r.j.echt.lauf, "erster Auftrag gestartet");
  // In der Zentrale: eigener Mandant mit Gruender-CEO, Herkunft Welt, Software im Projekt "produkt"
  const ag = (await f("GET", Z + "/zentrale/api/m/" + mid + "/agenten")).j.agenten;
  assert.strictEqual(ag.length, 1); assert.strictEqual(ag[0].name, "Lena (CEO)"); assert.strictEqual(ag[0].werkzeuge.firma_gruenden, "bestaetigung");
  assert.strictEqual(ag[0].werkzeuge.mitarbeiter_einstellen, "bestaetigung");
  const mj = JSON.parse(fs.readFileSync(path.join(DATA, "_agenten", "mandanten", mid, "mandant.json"), "utf8"));
  assert.deepStrictEqual([mj.gegruendet.welt, mj.gegruendet.weltFirma], ["test", "salonbot"]);
  assert.strictEqual(mj.limits.kostenProTagChf, 1);
  const pf = path.join(DATA, "_agenten", "mandanten", mid, "projekte", "produkt", "index.html");
  assert.match(fs.readFileSync(pf, "utf8"), /SalonBot/);
  // Welt zeigt den Status der echten Firma
  const v = (await f("GET", Z + "/welt?raum=test")).j;
  assert.ok(v.firmen.salonbot.echt, "Status in der Welt"); assert.strictEqual(v.firmen.salonbot.echt.team[0].name, "Lena (CEO)");
  assert.ok(v.firmen.salonbot.echt.auftraege >= 1);
  // Kein zweites Mal
  assert.strictEqual((await f("POST", Z + "/welt/firma/echt?raum=test", { id: "salonbot" })).s, 409);
});
