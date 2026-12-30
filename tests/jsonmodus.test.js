// JSON-Modus: Bei Agenten-Aufrufen (anforderungen json) bekommt Groq response_format json_object (offiziell dokumentiert).
// Lehnt das Modell ab (400), wird einmal ohne wiederholt. Ohne "json"-Anforderung kein JSON-Modus. Lokaler Testserver statt echter API.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nx-jm-"));
process.env.NEMESIS_ZUGANG = "jsonmodustest-1234567890abcdef";
process.env.NEMESIS_AUTO_UPDATE = "0";
process.env.NEMESIS_SANDBOX = "aus";
process.env.GROQ_API_KEY = "gsk_test_groq_key_1234567890";
for (const k of ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "COHERE_API_KEY", "MISTRAL_API_KEY", "TOGETHER_API_KEY", "NVIDIA_API_KEY", "DEEPSEEK_API_KEY"]) delete process.env[k];
const app = require("../app/nemesis-app.js");
const koerper = []; let lehneAb = false;
let fake;
test.before(async () => {
  fake = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "llama-3.3-70b-versatile" }] }));
      const j = JSON.parse(b); koerper.push(j);
      if (lehneAb && j.response_format) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "response_format json_object not supported by this model" } })); }
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: '{"fertig":true,"ergebnis":"ok"}' } }] }));
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const A = app._intern.ANBIETER, base = "http://127.0.0.1:" + fake.address().port;
  A.groq.url = base + "/groq/chat"; A.groq.liste = base + "/groq/models";
});
test.after(() => { fake.close(); setTimeout(() => process.exit(0), 50).unref(); });

test("Agent-Aufruf an Groq: response_format json_object wird gesendet", async () => {
  koerper.length = 0;
  const r = await app.rotiere({ system: "Antworte nur mit JSON.", messages: [{ role: "user", content: "Naechste Aktion als JSON." }], max_tokens: 50, art: "denken", anforderungen: ["json"] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.ok(koerper.length >= 1);
  assert.deepStrictEqual(koerper[0].response_format, { type: "json_object" });
});

test("Modell lehnt JSON-Modus ab (400): einmal ohne wiederholt, Antwort kommt trotzdem", async () => {
  koerper.length = 0; lehneAb = true;
  const r = await app.rotiere({ system: "Antworte nur mit JSON.", messages: [{ role: "user", content: "JSON bitte" }], max_tokens: 50, art: "denken", anforderungen: ["json"] });
  lehneAb = false;
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.ok(koerper[0].response_format); assert.ok(!koerper[1].response_format, "zweiter Versuch ohne JSON-Modus");
});

test("Normaler Chat (ohne json-Anforderung): kein JSON-Modus", async () => {
  koerper.length = 0;
  const r = await app.rotiere({ messages: [{ role: "user", content: "Hallo, was ist JSON?" }], max_tokens: 50, art: "normal" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.ok(koerper.every((k) => !k.response_format));
});

test("Programmier-Agenten: Code-Kette zuerst, Denken-Kette vollstaendig als Reserve", () => {
  const W = app._intern.WAHL;
  assert.ok(W.codeagent, "Kette vorhanden");
  assert.deepStrictEqual(W.codeagent.slice(0, W.code.length - 2), W.code.slice(0, -2));
  assert.deepStrictEqual(W.codeagent.slice(-W.denken.length), W.denken, "keine Gratis-Reserve verloren");
});
