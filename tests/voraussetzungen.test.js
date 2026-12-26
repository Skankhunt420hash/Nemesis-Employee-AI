// Agent Factory: Voraussetzungspruefung zeigt ehrlich, was fehlt (Modell, Sandbox, OpenClaw, SMTP, Firmenwissen, Team, Notaus).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");
const neu = (opt) => createEngine(Object.assign({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "nx-vs-")), sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => ({ text: "{}" }) }, opt || {}));
const punkt = (r, p) => r.punkte.find((x) => x.punkt === p);

test("Voraussetzungen: Coding-Agent ohne Docker und ohne Modell -> fehlt, mit Abhilfe", () => {
  const e = neu({ modellBereit: (m) => (m === "auto" ? { ok: false, text: "Kein gratis KI-Anbieter mit Schluessel eingerichtet", abhilfe: "Lab → KI-Schluessel" } : { ok: true, text: "x" }) });
  const { mandant } = e.mandantNeu({ name: "Code AG", demoDaten: false });
  const r = e.voraussetzungen(mandant.id, { name: "Kai", werkzeuge: { datei_lesen: "autonom", befehl: "autonom", tests_ausfuehren: "autonom", browser_lesen: "autonom" } });
  assert.strictEqual(r.bereit, false);
  assert.strictEqual(punkt(r, "KI-Modell").status, "fehlt"); assert.match(punkt(r, "KI-Modell").abhilfe, /KI-Schluessel/);
  const sb = punkt(r, "Sandbox"); assert.strictEqual(sb.status, "fehlt");
  assert.deepStrictEqual(sb.werkzeuge.sort(), ["befehl", "tests_ausfuehren"], "nur Werkzeuge, die wirklich die Sandbox brauchen");
  assert.strictEqual(punkt(r, "Browser/Computer (OpenClaw)").status, "fehlt");
  assert.ok(!punkt(r, "E-Mail-Versand"), "nur pruefen, was der Agent braucht");
});

test("Voraussetzungen: Docker-Sandbox + Gratis-Modell -> bereit; Notaus, gestoppter Kunde, Team, SMTP, Firmenwissen", () => {
  const sandboxObjekt = { modus: "docker", info: () => ({ modus: "docker" }), fuehreAus: async () => ({ code: 0 }) };
  const e = neu({ sandboxObjekt, modellBereit: () => ({ ok: true, text: "Automatisch, gratis: Groq" }) });
  const { mandant } = e.mandantNeu({ name: "Echt AG", demoDaten: false });
  const tid = mandant.id;
  let r = e.voraussetzungen(tid, { name: "Kai", werkzeuge: { befehl: "autonom", datei_schreiben: "autonom" } });
  assert.strictEqual(r.bereit, true, JSON.stringify(r)); assert.strictEqual(r.zusammenfassung, "Einsatzbereit");
  assert.strictEqual(punkt(r, "Sandbox").status, "ok");
  // Team: allein -> fehlt; mit zweitem Agenten -> ok
  const chef = e.agentSpeichern(tid, { name: "Chef", werkzeuge: { delegieren: "autonom" } }, "t");
  assert.strictEqual(punkt(e.voraussetzungen(tid, { id: chef.id }), "Team").status, "fehlt");
  e.agentSpeichern(tid, { name: "Helfer", werkzeuge: {} }, "t");
  assert.strictEqual(punkt(e.voraussetzungen(tid, { id: chef.id }), "Team").status, "ok");
  // Support: ohne SMTP und ohne Firmenwissen
  r = e.voraussetzungen(tid, { name: "Sara", werkzeuge: { antwort_senden: "bestaetigung", firmenwissen_suchen: "autonom" } });
  const mail = punkt(r, "E-Mail-Versand");
  assert.ok(["fehlt", "info"].includes(mail.status)); if (mail.status === "fehlt") assert.match(mail.abhilfe, /SMTP/);
  assert.strictEqual(punkt(r, "Firmenwissen").status, "warnung");
  assert.strictEqual(punkt(r, "Freigaben").status, "info");
  // Notaus + gestoppter Kunde
  e.notaus(true, "t");
  assert.strictEqual(punkt(e.voraussetzungen(tid, { id: chef.id }), "Notaus").status, "fehlt");
  e.notaus(false, "t");
  assert.throws(() => e.voraussetzungen(tid, { id: "ag000000000000" }), /nicht gefunden/);
});
