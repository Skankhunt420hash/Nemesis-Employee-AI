// Performance-Reparaturen B1 (Audit) und B2 (Laufliste): Korrektheit mit bestehenden Daten und Zeitgrenzen.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const { createEngine } = require("../app/agenten/engine.js");

const neu = (dir) => createEngine({ dir, sandbox: { modus: "aus" }, llm: async () => ({ text: "{}" }), automationTickMs: 0 });
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

test("Audit: bestehendes Protokoll bleibt gueltig, Neustart setzt die Kette fort, grosse Eintraege ueber Blockgrenzen", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-perf-"));
  let e = neu(dir);
  const tid = e.mandantNeu({ name: "Perf Kette", demoDaten: false }).mandant.id;
  // Eintraege im bisherigen Format, wie sie vor der Reparatur geschrieben wurden (direkt in die Datei)
  const f = path.join(e._mandantDir(tid), "audit.jsonl");
  let v = JSON.parse(fs.readFileSync(f, "utf8").trimEnd().split("\n").pop()).h;
  for (let i = 0; i < 50; i++) {
    const x = { t: new Date().toISOString(), akteur: "alt", aktion: "alt.eintrag", d: { i, gross: "x".repeat(i === 25 ? 150000 : 100) }, v };
    x.h = sha(v + JSON.stringify({ t: x.t, akteur: x.akteur, aktion: x.aktion, d: x.d })); fs.appendFileSync(f, JSON.stringify(x) + "\n"); v = x.h;
  }
  e.audit(tid, "neu", "nach.reparatur", {});
  assert.ok(e.auditPruefen(tid).ok, "Kette ueber alte Eintraege hinweg intakt");
  // Fremder Schreiber (z.B. zweiter Prozess) haengt an: Groesse aendert sich -> Ende neu lesen, Kette bleibt gueltig
  const fremd = { t: new Date().toISOString(), akteur: "fremd", aktion: "fremd.eintrag", d: {}, v: e.auditLesen(tid, 1)[0].h };
  fremd.h = sha(fremd.v + JSON.stringify({ t: fremd.t, akteur: fremd.akteur, aktion: fremd.aktion, d: fremd.d })); fs.appendFileSync(f, JSON.stringify(fremd) + "\n");
  e.audit(tid, "neu", "nach.fremd", {});
  assert.ok(e.auditPruefen(tid).ok, "Kette nach fremdem Eintrag intakt");
  // Neustart (leerer Speicher)
  e = neu(dir); e.audit(tid, "neu", "nach.neustart", {});
  const p = e.auditPruefen(tid); assert.ok(p.ok);
  // Lesen der letzten Eintraege inkl. 150-KB-Eintrag ueber 64-KB-Blockgrenzen
  const l = e.auditLesen(tid, 30);
  assert.strictEqual(l.length, 30); assert.strictEqual(l[0].aktion, "nach.neustart");
  assert.strictEqual(e.auditLesen(tid, 100000).length, p.eintraege, "alles lesbar");
  assert.ok(e.auditLesen(tid, 100000).some((x) => x.d.gross && x.d.gross.length === 150000), "grosser Eintrag vollstaendig");
});

test("Audit-Anhaengen bleibt schnell bei 20000 Eintraegen; Laufliste zeigt Aenderungen sofort und ist im zweiten Aufruf schnell", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-perf2-"));
  const e = neu(dir);
  const tid = e.mandantNeu({ name: "Perf Tempo", demoDaten: false }).mandant.id;
  for (let i = 0; i < 20000; i++) e.audit(tid, "x", "fuellen", { i, t: "y".repeat(120) });
  const t0 = process.hrtime.bigint(); for (let i = 0; i < 200; i++) e.audit(tid, "x", "mess", { i });
  const proEintrag = Number(process.hrtime.bigint() - t0) / 1e6 / 200;
  assert.ok(proEintrag < 5, "Anhaengen bei 20000 Eintraegen: " + proEintrag.toFixed(3) + " ms");
  assert.ok(e.auditPruefen(tid).ok);
  // Laufliste
  e.agentSpeichern(tid, { name: "Lu", werkzeuge: { datei_lesen: "autonom" } }, "x");
  const ids = []; for (let i = 0; i < 30; i++) { const l = e.laufStarten(tid, { agent: "Lu", ziel: "Laufliste testen Nummer " + i, stunden: 0.1 }, "x"); ids.push(l.id); e.stoppe(tid, l.id, "x"); }
  assert.strictEqual(e.laeufeListe(tid).length, 30);
  assert.ok(e.laeufeListe(tid).every((k) => k.status === "gestoppt"), "Statusaenderung sofort sichtbar (Cache invalidiert)");
  const t1 = process.hrtime.bigint(); for (let i = 0; i < 20; i++) e.laeufeListe(tid); const ms = Number(process.hrtime.bigint() - t1) / 1e6 / 20;
  assert.ok(ms < 20, "Laufliste aus dem Cache: " + ms.toFixed(2) + " ms");
});
