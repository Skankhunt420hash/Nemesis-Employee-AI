// DeepSeek (offizielle API, kostenpflichtig): nie automatisch, nur mit PREMIUM + Freigabe + Tagesbudget
// und ausdruecklicher Wahl ("deepseek"/"deepseekpro"). Guthaben leer (402) oder Budget erreicht -> weiter gratis.
// Anbieter = lokaler OpenAI-kompatibler Testserver (echte HTTP-Aufrufe). Ein Aufruf bei der echten DeepSeek-API
// ist hier nicht getestet (kein Schluessel in dieser Umgebung).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nx-deepseek-"));
process.env.NEMESIS_ZUGANG = "deepseektest-1234567890abcdef";
process.env.NEMESIS_AUTO_UPDATE = "0";
process.env.NEMESIS_SANDBOX = "aus";
process.env.NEMESIS_DEEPSEEK_STANDARD = "0";   // hier wird das Kosten-Gate ohne die Standard-Einrichtung geprueft (siehe deepseek-standard.test.js)
process.env.GROQ_API_KEY = "gsk_test_groq_key_1234567890";
const TESTKEY = "sk-" + "0123456789abcdef".repeat(2);   // erfunden, zur Laufzeit gebaut (kein echter Schluessel)
process.env.DEEPSEEK_API_KEY = TESTKEY;
for (const k of ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "COHERE_API_KEY", "MISTRAL_API_KEY", "TOGETHER_API_KEY", "NVIDIA_API_KEY"]) delete process.env[k];

const app = require("../app/nemesis-app.js");
const treffer = { groq: 0, deepseek: 0 }, verhalten = { groq: "ok", deepseek: "ok" }, modelle = { groq: [], deepseek: [] };
const MODELLE = { groq: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"], deepseek: ["deepseek-flash", "deepseek-v4-pro"] };
let fake;
test.before(async () => {
  fake = http.createServer((req, res) => {
    const anb = req.url.split("/")[1]; let b = "";
    req.on("data", (c) => (b += c)); req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: MODELLE[anb].map((id) => ({ id })) }));
      treffer[anb]++; const j = JSON.parse(b); modelle[anb].push(j.model);
      if (verhalten[anb] === "402") { res.statusCode = 402; return res.end(JSON.stringify({ error: { message: "Insufficient Balance" } })); }
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: '{"antwort":"von ' + anb + '"}' } }] }));
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + fake.address().port, A = app._intern.ANBIETER;
  for (const a of ["groq", "deepseek"]) { A[a].url = base + "/" + a + "/chat"; A[a].liste = base + "/" + a + "/models"; }
});
test.after(() => { fake.close(); setTimeout(() => process.exit(0), 50).unref(); });
const nullen = () => { for (const k of Object.keys(treffer)) { treffer[k] = 0; modelle[k] = []; } };
const frage = (x) => app.rotiere(Object.assign({ messages: [{ role: "user", content: "Hallo, antworte als JSON" }], max_tokens: 50, art: "denken", anforderungen: ["json"] }, x || {}));

test("DeepSeek ist als kostenpflichtiger Anbieter eingetragen, nicht in der Gratis-Rotation", () => {
  const { ANBIETER, WAHL, HAND } = app._intern;
  assert.strictEqual(ANBIETER.deepseek.frei, false);
  assert.strictEqual(ANBIETER.deepseek.url.endsWith("/chat") || ANBIETER.deepseek.url === "https://api.deepseek.com/chat/completions", true);
  for (const k of Object.keys(WAHL)) assert.ok(!WAHL[k].some(([n]) => n === "deepseek"), "nicht in WAHL." + k);
  assert.ok(HAND.deepseek && HAND.deepseekpro);
  const R = global.__nxApp.modellRouter || require("../app/agenten/modelle/router.js").createRouter({});
  assert.strictEqual(R.klasse("deepseek", "deepseek-flash"), "kostenpflichtig");
});

test("Ohne Freigabe: auto nutzt nie DeepSeek, ausdrueckliche Wahl wird mit Gratis-Ersatz beantwortet", async () => {
  nullen();
  const a = await frage();
  assert.strictEqual(a.status, 200, JSON.stringify(a.body)); assert.strictEqual(a.body.anbieter, "groq");
  const e = await frage({ modell: "deepseek" });
  assert.strictEqual(treffer.deepseek, 0, "DeepSeek nie aufgerufen ohne Freigabe");
  assert.ok(e.status === 403 || (e.status === 200 && e.body.anbieter === "groq"), JSON.stringify(e.body));
});

test("PREMIUM + Freigabe + ausdrueckliche Wahl: DeepSeek antwortet (flash bzw. v4-pro); auto bleibt gratis", async () => {
  const R = global.__nxApp.modellRouter;
  R.setze({ modus: "premium", bestaetigung: "PREMIUM" }, "admin");
  R.setze({ freigabe: { anbieter: "deepseek", muster: "deepseek-*", budgetChfTag: 1, chfPro1MTokens: 1.5, bestaetigung: "Ich erlaube Kosten" } }, "admin");
  nullen();
  const auto = await frage();
  assert.strictEqual(auto.body.anbieter, "groq"); assert.strictEqual(treffer.deepseek, 0, "nie als automatischer Ersatz");
  const r = await frage({ modell: "deepseek" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.anbieter, "deepseek"); assert.strictEqual(r.body.modell, "deepseek-flash"); assert.strictEqual(r.body.frei, false);
  const p = await frage({ modell: "deepseekpro" });
  assert.strictEqual(p.body.modell, "deepseek-v4-pro");
  assert.deepStrictEqual(modelle.deepseek, ["deepseek-flash", "deepseek-v4-pro"]);
});

test("Guthaben leer (402): weiter mit Gratis-Modell, DeepSeek pausiert", async () => {
  verhalten.deepseek = "402"; nullen();
  const r = await frage({ modell: "deepseek" });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.anbieter, "groq");
  assert.strictEqual(treffer.deepseek, 1);
  nullen(); await frage({ modell: "deepseek" });
  assert.strictEqual(treffer.deepseek, 0, "pausiert nach 402");
  verhalten.deepseek = "ok"; delete app._intern.pause.deepseek;
});

test("Tagesbudget erreicht: kein weiterer DeepSeek-Aufruf, weiter gratis", async () => {
  const R = global.__nxApp.modellRouter;
  R.nachAufruf("deepseek", "deepseek-flash", { ok: true, tokens: 2000000 });   // 2 Mio. Tokens * 1.5 CHF = 3 CHF > 1 CHF Budget
  nullen();
  const r = await frage({ modell: "deepseek" });
  assert.strictEqual(treffer.deepseek, 0, "Budget-Gate");
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.anbieter, "groq");
  R.setze({ modus: "free" }, "admin");
  nullen(); await frage({ modell: "deepseek" });
  assert.strictEqual(treffer.deepseek, 0, "FREE MODE sperrt wieder");
});

test("Schluessel-Erkennung: DeepSeek-Format und Etikett", () => {
  const sk = app._intern.skErkennen;
  assert.deepStrictEqual(sk(TESTKEY)[0].kand, ["deepseek", "openai"]);
  assert.deepStrictEqual(sk("DEEPSEEK_API_KEY=" + TESTKEY)[0].kand, ["deepseek"]);
  assert.deepStrictEqual(sk("DeepSeek: " + TESTKEY)[0].kand, ["deepseek"]);
  assert.deepStrictEqual(sk("sk-proj-abcdefghijklmnopqrstuvwxyz123456")[0].kand, ["openai", "deepseek"]);
});

test("Kostenschaetzung nutzt den Preis aus der Freigabe", () => {
  const R = require("../app/agenten/modelle/router.js").createRouter({});
  assert.strictEqual(R.preisFuer("deepseek", "deepseek-flash"), null);
  R.setze({ freigabe: { anbieter: "deepseek", muster: "deepseek-*", budgetChfTag: 1, chfPro1MTokens: 1.5, bestaetigung: "Ich erlaube Kosten" } }, "admin");
  assert.strictEqual(R.preisFuer("deepseek", "deepseek-flash"), 1.5);
  assert.strictEqual(R.preisFuer("openai", "gpt-5.5"), null);
});
