// Zugangssperre (nemesis-serve.js schutz()), Erweiterung vom 28.11.2026 (vom Betreiber freigegeben).
// Prueft genau so, wie Caddy anfragt: mit X-Forwarded-For (= Besucher aus dem Internet).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");

const ROOT = path.join(__dirname, "..");
const ZUGANG = "schutztest-1234567890abcdef";
const OEFFENTLICH = ["/", "/health", "/embed.js", "/api/chat", "/a/agent1", "/pay/stripe", "/b/mein-betrieb", "/b/mein-betrieb/chat", "/x/meine-app/", "/p/raum1/firma-x", "/zentrale", "/zentrale/api/ich", "/zentrale/oeffentlich/kunde/anfrage", "/worker/abholen"];
const GESPERRT = ["/app", "/llm", "/llm/status", "/state", "/fetch", "/bg/status", "/schluessel/status", "/telegram/status", "/apps/liste", "/betrieb/liste", "/welt", "/update", "/k/falscherzugang/app", "/worker/../app", "/workerx", "/zentrale-admin"];

function lade(datei) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "nx-schutz-"));
  const f = path.join(d, "nemesis-serve.js"); fs.copyFileSync(datei, f);
  process.env.NEMESIS_ZUGANG = ZUGANG; process.env.DATA_DIR = path.join(d, "data");
  return require(f);
}
function frage(S, pfad) {
  const url = new URL("http://x" + pfad);
  const req = { headers: { "x-forwarded-for": "203.0.113.9", host: "nemesis.example" }, socket: { remoteAddress: "127.0.0.1" } };
  let code = 0; const res = { writeHead: (c) => { code = c; }, end: () => {} };
  const r = S.schutz(req, res, url, {});
  return { r, code, pfadDanach: url.pathname };
}

test("patch-schutz: alte Datei wird erweitert, neue erkannt, fremde abgelehnt", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ps-"));
  const alt = path.join(d, "a.js"); fs.copyFileSync(path.join(__dirname, "fixtures/nemesis-serve-vor-2026-11-28.js"), alt);
  const lauf = (f) => cp.spawnSync(process.execPath, [path.join(ROOT, "build/patch-schutz.js"), f]).stdout.toString().trim();
  assert.strictEqual(lauf(alt), "OK");
  fs.copyFileSync(alt + ".neu", path.join(d, "schutz-probe.js"));   // wie der Installer: Pruefung als .js-Datei
  assert.strictEqual(cp.spawnSync(process.execPath, ["--check", path.join(d, "schutz-probe.js")]).status, 0, "Syntax nach dem Einbau");
  fs.renameSync(alt + ".neu", alt);
  assert.strictEqual(lauf(alt), "SCHON", "idempotent");
  const fremd = path.join(d, "f.js"); fs.writeFileSync(fremd, "module.exports = {};");
  assert.strictEqual(lauf(fremd), "ANKER");
  assert.strictEqual(lauf(path.join(ROOT, "build/nemesis-serve.js")), "SCHON", "Quelle im Repo ist bereits erweitert");
});

test("Vorher (alte Sperre): oeffentliche Seiten waren von aussen blockiert (belegter Fehler)", () => {
  const S = lade(path.join(__dirname, "fixtures/nemesis-serve-vor-2026-11-28.js"));
  for (const p of ["/pay/stripe", "/b/mein-betrieb/chat", "/x/meine-app/", "/zentrale"]) assert.strictEqual(frage(S, p).r, "blockiert", p);
});

test("Nachher: oeffentliche Pfade frei, alles Interne weiterhin gesperrt, Betreiber-Pfad funktioniert", () => {
  const f = path.join(ROOT, "build/nemesis-serve.js");
  delete require.cache[require.resolve(f)];
  const S = lade(f);
  for (const p of OEFFENTLICH) assert.strictEqual(frage(S, p).r, "frei", "sollte frei sein: " + p);
  for (const p of GESPERRT) { const x = frage(S, p); assert.strictEqual(x.r, "blockiert", "sollte gesperrt sein: " + p); assert.strictEqual(x.code, 401); }
  const k = frage(S, "/k/" + ZUGANG + "/app");
  assert.strictEqual(k.r, "frei"); assert.strictEqual(k.pfadDanach, "/app", "Betreiber-Pfad wird wie bisher entfernt");
});
