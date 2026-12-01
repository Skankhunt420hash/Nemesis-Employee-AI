// Worker-Verbindung (z.B. Oracle-Server): Relay, Schluessel, Freigabeliste, oeffentliche Routen /worker/*
// und Ende-zu-Ende: echter NEMESIS-Prozess (wie der Installer ihn aufbaut) + echtes Worker-Programm.
// Mit NX_ECHT_OPENHANDS_URL/KEY zusaetzlich gegen einen echten OpenHands Agent Server (ueber den Worker).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), net = require("net"), http = require("http");
const W = require("../app/agenten/integrationen/worker.js");
const OHA = require("../app/agenten/integrationen/openhands.js");

const ROOT = path.join(__dirname, "..");
const ZUGANG = "workertest-1234567890abcdef";
const freierPort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Bausteine ---------- */
test("Freigabeliste: nur dokumentierte OpenHands-Pfade", () => {
  for (const p of ["/alive", "/ready", "/server_info", "/api/conversations/count", "/api/conversations", "/api/conversations/abc-123/events/search?limit=5"]) assert.ok(W.pfadErlaubt(p), p);
  for (const p of ["/", "/api/bash/execute_bash_command", "/api/file/upload", "/api/conversations/../bash", "/alive/x", "http://x/alive", "/api/conversations?x=<s>", null]) assert.ok(!W.pfadErlaubt(p), String(p));
  // Das Worker-Programm prueft dieselbe Liste
  const prog = fs.readFileSync(path.join(ROOT, "app/agenten/worker-dateien/nemesis-worker.js"), "utf8");
  assert.ok(prog.includes(W.ERLAUBT.map(String).join(", ")), "gleiche Freigabeliste im Worker-Programm");
});
test("Freigabeliste OpenClaw: nur dokumentierte Gateway-Pfade, getrennt von OpenHands", () => {
  for (const p of ["/healthz", "/readyz", "/tools/invoke", "/v1/chat/completions", "/v1/models"]) assert.ok(W.pfadErlaubt(p, "openclaw"), p);
  for (const p of ["/", "/api/v1/admin/rpc", "/alive", "/api/conversations", "/tools/invoke/../x"]) assert.ok(!W.pfadErlaubt(p, "openclaw"), p);
  assert.ok(!W.pfadErlaubt("/tools/invoke", "openhands"), "OpenClaw-Pfad nicht an OpenHands");
  assert.ok(!W.pfadErlaubt("/alive", "unbekannt"), "unbekanntes Ziel gesperrt");
  const prog = fs.readFileSync(path.join(ROOT, "app/agenten/worker-dateien/nemesis-worker.js"), "utf8");
  assert.ok(prog.includes(W.ERLAUBT_OPENCLAW.map(String).join(", ")), "gleiche OpenClaw-Liste im Worker-Programm");
});
test("Worker-Schluessel: nur Hash gespeichert, falsche Schluessel abgelehnt", () => {
  const { schluessel, hash } = W.neuerSchluessel();
  assert.match(schluessel, /^nxw_[A-Za-z0-9_-]{30,}$/); assert.ok(!hash.includes(schluessel));
  assert.ok(W.schluesselPasst(schluessel, hash));
  assert.ok(!W.schluesselPasst(schluessel + "x", hash)); assert.ok(!W.schluesselPasst("", hash)); assert.ok(!W.schluesselPasst(schluessel, "")); assert.ok(!W.schluesselPasst("nxw_kurz", hash));
});
test("Relay: ohne Worker sofort Fehler; mit Worker Weiterleitung inkl. ohneSchluessel; Zeitlimit", async () => {
  const R = W.createRelay({ pollMs: 200 });
  await assert.rejects(R.anfrage("GET", "/alive"), /nicht verbunden/);
  assert.deepStrictEqual(await R.abholen({ version: "1", system: "linux arm64" }), [], "leerer Long-Poll nach Zeitlimit");
  assert.ok(R.verbunden()); assert.strictEqual(R.status().info.system, "linux arm64");
  await assert.rejects(R.anfrage("GET", "/api/bash/execute_bash_command"), /nicht freigegeben/);
  const p = R.anfrage("GET", "/api/conversations/count", { ohneSchluessel: true, ms: 2000 });
  const [a] = await R.abholen({});
  assert.strictEqual(a.pfad, "/api/conversations/count"); assert.strictEqual(a.ohneSchluessel, true);
  assert.ok(R.antwort({ id: a.id, status: 401, text: '{"detail":"x"}', kopf: { "content-type": "application/json" } }));
  const r = await p; assert.strictEqual(r.status, 401); assert.strictEqual(r.j.detail, "x"); assert.strictEqual(r.kopf("Content-Type"), "application/json");
  assert.ok(!R.antwort({ id: a.id, status: 200 }), "doppelte Antwort ignoriert");
  await assert.rejects(R.anfrage("GET", "/alive", { ms: 100 }), /Zeitlimit/);
  assert.strictEqual(R.status().wartend, 0, "abgelaufene Anfrage aus der Warteschlange entfernt");
});
test("OpenHands-Adapter ueber Relay: Schutzpruefung ohne, Anmeldung mit Schluessel (simulierter Agent Server)", async () => {
  const R = W.createRelay({ pollMs: 200 });
  await R.abholen({});
  const KEY = "geheim-oh";
  const fake = (a) => {   // verhaelt sich wie der Worker vor einem OH-Server mit Schluessel
    const mitKey = !a.ohneSchluessel;
    if (a.pfad === "/api/conversations/count") return mitKey ? { status: 200, text: "0" } : { status: 401, text: "{}" };
    if (a.pfad === "/server_info") return { status: 200, text: JSON.stringify({ version: "1.64.0", usable_tools: [1, 2], conversation_runtime: "local" }) };
    return { status: 200, text: "{}" };
  };
  let laeuft = true;
  (async () => { while (laeuft) { for (const a of await R.abholen({})) R.antwort(Object.assign({ id: a.id }, fake(a))); } })();
  const r = await OHA.adapter({ url: "worker", relay: R, token: KEY }).test();
  laeuft = false;
  assert.strictEqual(r.status, "ok", JSON.stringify(r)); assert.match(r.meldung, /ueber Worker/);
  assert.ok(r.schritte.find((s) => s.name === "Schutz ohne Schluessel").ok);
});

/* ---------- Ende zu Ende: echter Server-Prozess + echtes Worker-Programm ---------- */
let kind, base, ausgabe = "", workerProz = null, workerLog = "", fakeOh = null, fakeOc = null;
const Z = () => "/k/" + ZUGANG;
const aussen = { "X-Forwarded-For": "203.0.113.9" };
async function api(p, b) {
  const r = await fetch(base + Z() + "/zentrale/api" + p, b === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
  return { s: r.status, j: await r.json() };
}
test.before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-worker-"));
  for (const f of ["nemesis-sync.js", "nemesis-serve.js", "nemesis-import.js"]) fs.copyFileSync(path.join(ROOT, "build", f), path.join(dir, f));
  for (const f of ["nemesis-app.js", "nemesis-app.html"]) fs.copyFileSync(path.join(ROOT, "app", f), path.join(dir, f));
  for (const [skript, ziel] of [["patch-app.js", "nemesis-sync.js"], ["patch-serve.js", "nemesis-serve.js"]]) {
    const o = cp.spawnSync(process.execPath, [path.join(ROOT, "build", skript), path.join(dir, ziel)]).stdout.toString().trim();
    assert.strictEqual(o, "OK", skript); fs.renameSync(path.join(dir, ziel + ".neu"), path.join(dir, ziel));
  }
  const port = await freierPort();
  kind = cp.spawn(process.execPath, ["nemesis-sync.js"], { cwd: dir, env: { PATH: process.env.PATH, PORT: String(port), NEMESIS_ZUGANG: ZUGANG, NEMESIS_AUTO_UPDATE: "0", NEMESIS_SANDBOX: "aus", DATA_DIR: path.join(dir, "sync-data") }, stdio: ["ignore", "pipe", "pipe"] });
  kind.stdout.on("data", (c) => (ausgabe += c)); kind.stderr.on("data", (c) => (ausgabe += c));
  base = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/health")).ok) return; } catch (e) {} await warte(100); }
  throw new Error("Server startet nicht:\n" + ausgabe);
});
test.after(() => { for (const p of [workerProz, kind]) if (p) p.kill("SIGTERM"); if (fakeOh) fakeOh.close(); if (fakeOc) fakeOc.close(); });

test("E2E: Installationsdateien oeffentlich abrufbar (ohne Geheimnisse), Abholen nur mit Worker-Schluessel", async () => {
  const sh = await fetch(base + "/worker/installieren", { headers: aussen });
  assert.strictEqual(sh.status, 200); const t = await sh.text();
  assert.match(t, /OH_VERSION="1\.64\.0"/); assert.match(t, /OC_VERSION="2026\.11\.6"/); assert.match(t, /--port 18789/); assert.match(t, /openhands-agent-server==\$OH_VERSION/); assert.match(t, /--host 127\.0\.0\.1/); assert.ok(!/nxw_[A-Za-z0-9_-]{20}/.test(t), "kein Schluessel im Skript");
  const pr = await fetch(base + "/worker/programm", { headers: aussen });
  assert.strictEqual(pr.status, 200); assert.match(await pr.text(), /NEMESIS Worker/);
  assert.strictEqual((await fetch(base + "/worker/abholen", { method: "POST", headers: aussen })).status, 401);
  assert.strictEqual((await fetch(base + "/worker/abholen", { method: "POST", headers: Object.assign({ Authorization: "Bearer nxw_falsch_falsch_falsch_falsch" }, aussen) })).status, 401);
  assert.strictEqual((await fetch(base + "/worker/x", { headers: aussen })).status, 404);
  assert.strictEqual((await api("/integrationen/openhands/worker", {})).s, 200, "nur mit Betreiber-Zugang");
  assert.strictEqual((await fetch(base + "/zentrale/api/integrationen/openhands/worker", { method: "POST", headers: aussen, body: "{}" })).status, 401, "Verbinden ohne Zugang gesperrt");
});

test("E2E: Worker-Programm verbindet sich, NEMESIS testet OpenHands ueber den Worker", async () => {
  // Ziel: echter OpenHands Agent Server (NX_ECHT_OPENHANDS_URL/KEY) oder ein minimaler Ersatz, der sich wie dokumentiert verhaelt
  let ohUrl = process.env.NX_ECHT_OPENHANDS_URL, ohKey = process.env.NX_ECHT_OPENHANDS_KEY || "";
  const echt = !!ohUrl;
  if (!echt) {
    ohKey = "ersatz-schluessel";
    fakeOh = http.createServer((q, s) => {
      const mit = q.headers["x-session-api-key"] === ohKey;
      if (q.url === "/api/conversations/count") { s.writeHead(mit ? 200 : 401, { "Content-Type": "application/json" }); return s.end(mit ? "0" : '{"detail":"Unauthorized"}'); }
      if (q.url === "/server_info") { s.writeHead(200, { "Content-Type": "application/json" }); return s.end(JSON.stringify({ version: "ersatz", usable_tools: [], conversation_runtime: "-" })); }
      if (q.url === "/alive" || q.url === "/ready") { s.writeHead(200); return s.end("{}"); }
      s.writeHead(404); s.end();
    });
    await new Promise((ok) => fakeOh.listen(0, "127.0.0.1", ok));
    ohUrl = "http://127.0.0.1:" + fakeOh.address().port;
  }
  const v = await api("/integrationen/openhands/worker", {});
  assert.strictEqual(v.s, 200); assert.match(v.j.schluessel, /^nxw_/); assert.strictEqual(v.j.integration.modus, "worker");
  const liste = (await api("/integrationen")).j.integrationen;
  assert.ok(!JSON.stringify(liste).includes(v.j.schluessel), "Schluessel wird nie wieder angezeigt");
  assert.ok(!JSON.stringify(liste).includes("workerHash"), "Hash wird nicht ausgegeben");

  // Worker-Programm genau so, wie das Installationsskript es laedt
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-wprog-"));
  fs.writeFileSync(path.join(dir, "nemesis-worker.js"), await (await fetch(base + "/worker/programm")).text());
  const OC_TOKEN = "ersatz-gateway-token";
  fakeOc = http.createServer((q, s) => {
    if (q.url === "/healthz" || q.url === "/readyz") { s.writeHead(200, { "Content-Type": "application/json" }); return s.end('{"ok":true}'); }
    if (q.url === "/tools/invoke" && q.method === "POST") {
      const mit = q.headers.authorization === "Bearer " + OC_TOKEN;
      s.writeHead(mit ? 200 : 401, { "Content-Type": "application/json" }); return s.end(mit ? '{"ok":true,"result":[]}' : '{"error":{"type":"unauthorized"}}');
    }
    s.writeHead(404); s.end();
  });
  await new Promise((ok) => fakeOc.listen(0, "127.0.0.1", ok));
  workerProz = cp.spawn(process.execPath, [path.join(dir, "nemesis-worker.js")], { env: { PATH: process.env.PATH, NEMESIS_URL: base, NEMESIS_WORKER_SCHLUESSEL: v.j.schluessel, OH_URL: ohUrl, OH_SESSION_KEY: ohKey, OC_URL: "http://127.0.0.1:" + fakeOc.address().port, OC_GATEWAY_TOKEN: OC_TOKEN }, stdio: ["ignore", "pipe", "pipe"] });
  workerProz.stdout.on("data", (c) => (workerLog += c)); workerProz.stderr.on("data", (c) => (workerLog += c));
  let oh;
  for (let i = 0; i < 50; i++) { oh = (await api("/integrationen")).j.integrationen.find((x) => x.id === "openhands"); if (oh.worker.verbunden) break; await warte(100); }
  assert.ok(oh.worker.verbunden, "Worker verbunden:\n" + workerLog); assert.match(oh.worker.info.system, /GB$/);

  const t = await api("/integrationen/openhands/test", {});
  const lt = t.j.integration.letzterTest;
  assert.strictEqual(lt.status, "ok", JSON.stringify(lt) + "\n" + workerLog);
  assert.ok(lt.schritte.find((s) => s.name === "Schutz ohne Schluessel").ok, "Schutzpruefung wirklich ohne Schluessel");
  if (echt) assert.match(lt.meldung, /v1\.\d+/);

  // OpenClaw ueber denselben Worker (ein Schluessel): Ersatz-Gateway nach Doku (healthz/readyz, /tools/invoke mit Bearer)
  const ocListe = (await api("/integrationen")).j.integrationen.find((x) => x.id === "openclaw");
  assert.strictEqual(ocListe.modus, "worker", "OpenClaw automatisch ueber denselben Worker"); assert.ok(ocListe.aktiv);
  const tc = await api("/integrationen/openclaw/test", {});
  const lc = tc.j.integration.letzterTest;
  assert.strictEqual(lc.status, "ok", JSON.stringify(lc) + "\n" + workerLog);
  assert.ok(lc.schritte.find((x) => x.name === "Schutz ohne Token").ok, "Schutzpruefung wirklich ohne Token");
  assert.match(lc.meldung, /ueber Worker/);

  // Trennen: Worker wird sofort abgewiesen
  const tr = await api("/integrationen/openhands/worker", { trennen: true });
  assert.strictEqual(tr.j.integration.modus, "direkt"); assert.strictEqual(tr.j.integration.aktiv, false);
  const ocNach = (await api("/integrationen")).j.integrationen.find((x) => x.id === "openclaw");
  assert.strictEqual(ocNach.modus, "direkt", "Trennen gilt auch fuer OpenClaw");
  const r = await fetch(base + "/worker/abholen", { method: "POST", headers: { Authorization: "Bearer " + v.j.schluessel }, body: "{}" });
  assert.strictEqual(r.status, 401, "getrennter Worker abgewiesen");
});
