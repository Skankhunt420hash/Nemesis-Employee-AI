// DeepSeek als Standard fuer Agenten (Freigabe des Betreibers 30.12.2026, CHF 1/Tag):
// - ohne DeepSeek-Schluessel: nichts passiert (FREE bleibt), Agenten gratis
// - mit Schluessel: einmalig PREMIUM + Freigabe deepseek-flash CHF 1/Tag + Standard; Agenten-Aufrufe gehen zuerst an DeepSeek
// - DeepSeek leer (402) oder Budget erreicht: Agent arbeitet gratis weiter; Abschalten in der Zentrale wirkt und wird nicht ueberschrieben
// Anbieter = lokaler Testserver (echte HTTP-Aufrufe), nicht die echte DeepSeek-API.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nx-dsstd-"));
process.env.NEMESIS_ZUGANG = "dsstandard-1234567890abcdef";
process.env.NEMESIS_AUTO_UPDATE = "0";
process.env.NEMESIS_SANDBOX = "aus";
process.env.GROQ_API_KEY = "gsk_test_groq_key_1234567890";
for (const k of ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "COHERE_API_KEY", "MISTRAL_API_KEY", "TOGETHER_API_KEY", "NVIDIA_API_KEY", "DEEPSEEK_API_KEY", "NEMESIS_DEEPSEEK_STANDARD"]) delete process.env[k];
const app = require("../app/nemesis-app.js");
const treffer = { groq: 0, deepseek: 0 }; let dsVerhalten = "ok";
let fake;
test.before(async () => {
  fake = http.createServer((req, res) => {
    const anb = req.url.split("/")[1]; let b = "";
    req.on("data", (c) => (b += c)); req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: (anb === "groq" ? ["llama-3.3-70b-versatile"] : ["deepseek-flash", "deepseek-v4-pro"]).map((id) => ({ id })) }));
      treffer[anb]++;
      if (anb === "deepseek" && dsVerhalten === "402") { res.statusCode = 402; return res.end(JSON.stringify({ error: { message: "Insufficient Balance" } })); }
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: '{"fertig":true,"ergebnis":"von ' + anb + '"}' } }] }));
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + fake.address().port, A = app._intern.ANBIETER;
  for (const a of ["groq", "deepseek"]) { A[a].url = base + "/" + a + "/chat"; A[a].liste = base + "/" + a + "/models"; }
});
test.after(() => { fake.close(); setTimeout(() => process.exit(0), 50).unref(); });
const R = () => app._intern.modellRouter();
const agentAufruf = async () => { const m = app._intern.agentModell("auto"); return app.rotiere({ system: "Antworte nur mit JSON.", messages: [{ role: "user", content: "Naechste Aktion als JSON." }], max_tokens: 50, art: "denken", modell: m, anforderungen: ["json"] }); };

test("Ohne DeepSeek-Schluessel: FREE bleibt, kein Standard, Agent arbeitet gratis", async () => {
  assert.strictEqual(app._intern.agentModell("auto"), "auto");
  assert.strictEqual(R().modus, "free");
  assert.strictEqual(R().konfig.agentStandard || null, null);
  const r = await agentAufruf(); assert.strictEqual(r.status, 200); assert.strictEqual(treffer.deepseek, 0);
});

test("Schluessel eingetragen: einmalige Einrichtung (PREMIUM, Freigabe deepseek-flash CHF 1/Tag), Agent nutzt DeepSeek", async () => {
  process.env.DEEPSEEK_API_KEY = "sk-" + "0123456789abcdef".repeat(2);   // erfunden, zur Laufzeit gebaut
  assert.strictEqual(app._intern.agentModell("auto"), "deepseek");
  const k = R().konfig;
  assert.strictEqual(k.modus, "premium");
  const f = k.freigaben.find((x) => x.anbieter === "deepseek");
  assert.deepStrictEqual([f.muster, f.budgetChfTag], ["deepseek-flash", 1]);
  assert.match(f.von, /Freigabe im Chat 30\.12\.2026/);
  assert.strictEqual(k.agentStandard.modell, "deepseek");
  treffer.deepseek = 0; treffer.groq = 0;
  const r = await agentAufruf();
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.anbieter, "deepseek"); assert.strictEqual(treffer.deepseek, 1);
  assert.strictEqual(app._intern.agentModell("groq"), "groq", "ausdrueckliche Agenten-Wahl bleibt");
});

test("DeepSeek-Guthaben leer (402): Agent bekommt trotzdem eine Antwort (gratis)", async () => {
  dsVerhalten = "402"; treffer.groq = 0;
  const r = await agentAufruf(); dsVerhalten = "ok";
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.anbieter, "groq");
});

test("Abschalten in der Zentrale wirkt und wird nicht wieder eingeschaltet; normale Chats nie DeepSeek", async () => {
  R().setze({ agentStandard: null }, "admin");
  assert.strictEqual(app._intern.agentModell("auto"), "auto");
  assert.strictEqual(R().konfig.agentStandard, null, "Einrichtung laeuft nur einmal");
  treffer.deepseek = 0;
  const r = await app.rotiere({ messages: [{ role: "user", content: "Hallo" }], max_tokens: 50, art: "normal" });
  assert.strictEqual(r.status, 200); assert.strictEqual(treffer.deepseek, 0, "kein automatischer Bezahl-Fallback");
});
