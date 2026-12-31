// Zentrale per Telegram: /team, /an (Auftrag an Zentrale-Agenten), Freigabe-Nachricht mit Knoepfen, Entscheiden per Knopf und /ja, Rueckfrage per /antwort.
// Telegram = lokaler Testserver (echte HTTP-Aufrufe ueber NEMESIS_TG_BASIS), KI = lokaler Testserver.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nx-tgz-"));
process.env.NEMESIS_ZUGANG = "tgzentrale-1234567890abcdef";
process.env.NEMESIS_AUTO_UPDATE = "0"; process.env.NEMESIS_SANDBOX = "aus"; process.env.NEMESIS_DEEPSEEK_STANDARD = "0";
process.env.GROQ_API_KEY = "gsk_test_groq_key_1234567890";
for (const k of ["OPENROUTER_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "COHERE_API_KEY", "MISTRAL_API_KEY", "TOGETHER_API_KEY", "NVIDIA_API_KEY", "DEEPSEEK_API_KEY"]) delete process.env[k];
const app = require("../app/nemesis-app.js");
const gesendet = []; let skript = [];
let tg, ki;
test.before(async () => {
  tg = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { gesendet.push({ m: req.url.split("/").pop(), b: JSON.parse(b || "{}") }); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ ok: true, result: { message_id: 1 } })); }); });
  ki = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "llama-3.3-70b-versatile" }] }));
    const j = JSON.parse(b); const plan = j.messages.length <= 2 ? JSON.stringify({ analyse: "x", plan: ["a"] }) : skript.shift() || JSON.stringify({ fertig: true, ergebnis: "erledigt" });
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: plan } }] })); }); });
  await new Promise((r) => tg.listen(0, "127.0.0.1", r)); await new Promise((r) => ki.listen(0, "127.0.0.1", r));
  process.env.NEMESIS_TG_BASIS = "http://127.0.0.1:" + tg.address().port;
  const A = app._intern.ANBIETER; A.groq.url = "http://127.0.0.1:" + ki.address().port + "/groq/chat"; A.groq.liste = "http://127.0.0.1:" + ki.address().port + "/groq/models";
});
test.after(() => { tg.close(); ki.close(); setTimeout(() => process.exit(0), 50).unref(); });
const warte = async (f, ms) => { for (let i = 0; i < (ms || 8000) / 50; i++) { const x = f(); if (x) return x; await new Promise((r) => setTimeout(r, 50)); } return null; };

test("Telegram steuert Zentrale-Agenten: /team, /an, Freigabe per Knopf, /ja, /antwort, ungekoppelter Chat ignoriert", async () => {
  const s = app._intern.tg.zustand(); const bot = { id: "b1", token: "123:abc", username: "nxbot" };
  s.bots.push(bot); s.erlaubt.push(4711);
  const Z = app._intern.agentenZentrale(), E = Z.engine;
  const { mandant } = E.mandantNeu({ name: "Telegram AG", demo: false, demoDaten: false });
  const ag = E.agentSpeichern(mandant.id, { name: "Atlas", rolle: "CEO", werkzeuge: { aufgabe_anlegen: "bestaetigung", dokument_erstellen: "autonom" } }, "t");
  const sag = async (text, chat) => { gesendet.length = 0; await app._intern.tg.eingang(bot, { update_id: 1, message: { chat: { id: chat || 4711, type: "private" }, from: { id: 1 }, text } }); await new Promise((r) => setTimeout(r, 100)); return gesendet.filter((g) => g.m === "sendMessage").map((g) => g.b); };
  // ungekoppelt: nichts startet
  let r = await sag("/an Atlas Mach was", 999);
  assert.ok(!E.laeufeListe(mandant.id).length, "fremder Chat startet nichts");
  r = await sag("/team"); assert.match(r[0].text, /Telegram AG[\s\S]*Atlas – CEO/);
  // Auftrag mit Freigabe-Werkzeug
  skript = [JSON.stringify({ aktion: { werkzeug: "aufgabe_anlegen", args: { titel: "Logo bestellen" } } }), JSON.stringify({ fertig: true, ergebnis: "Aufgabe angelegt" })];
  gesendet.length = 0;
  await app._intern.tg.eingang(bot, { update_id: 2, message: { chat: { id: 4711, type: "private" }, from: { id: 1 }, text: "/an Atlas Leg eine Aufgabe an" } });
  const knopf = await warte(() => gesendet.find((g) => g.b.reply_markup && /aufgabe_anlegen/.test(g.b.text)));
  assert.ok(knopf, "Freigabe-Nachricht mit Knoepfen: " + JSON.stringify(gesendet.map((g) => g.b.text)));
  assert.ok(gesendet.some((g) => /legt los/.test(g.b.text || "")));
  const cb = knopf.b.reply_markup.inline_keyboard[0][0].callback_data; assert.match(cb, /^f:j:[0-9a-z]{6}$/);
  // Knopf "Erlauben" druecken
  gesendet.length = 0;
  await app._intern.tg.eingang(bot, { update_id: 3, callback_query: { id: "cq1", data: cb, message: { chat: { id: 4711 } } } });
  assert.ok(await warte(() => gesendet.some((g) => /Erlaubt: Atlas/.test(g.b.text || ""))));
  const fertig = await warte(() => E.laeufeListe(mandant.id).find((k) => k.status === "fertig"));
  assert.ok(fertig, "Lauf nach Freigabe fertig");
  assert.ok(E._office(mandant.id).aufgaben.some((a) => /Logo/.test(a.titel)), "Werkzeug wirklich ausgefuehrt");
  // Ablehnen per /nein
  skript = [JSON.stringify({ aktion: { werkzeug: "aufgabe_anlegen", args: { titel: "Verboten" } } }), JSON.stringify({ fertig: true, ergebnis: "ok" })];
  await sag("/an Atlas Nochmal");
  const f2 = await warte(() => app._intern.tg.zustand() && E.freigabenListe(mandant.id)[0]);
  r = await sag("/nein " + f2.lauf.slice(-6)); assert.match(r[0].text, /Abgelehnt/);
  await warte(() => E.laeufeListe(mandant.id).filter((k) => ["fertig", "fehler"].includes(k.status)).length === 2);
  assert.ok(!E._office(mandant.id).aufgaben.some((a) => /Verboten/.test(a.titel)), "abgelehnt -> nicht ausgefuehrt");
  // Rueckfrage beantworten
  skript = [JSON.stringify({ frage: "Welche Farbe?" }), JSON.stringify({ fertig: true, ergebnis: "Blau gewaehlt" })];
  gesendet.length = 0; await sag("/an Atlas Waehle eine Farbe");
  const fr = await warte(() => gesendet.find((g) => /fragt:\nWelche Farbe/.test(g.b.text || "")));
  assert.ok(fr, "Rueckfrage kommt in Telegram");
  const code = fr.b.text.match(/\/antwort (\w{6})/)[1];
  r = await sag("/antwort " + code + " Blau bitte"); assert.match(r[0].text, /Antwort an Atlas/);
  r = await sag("/ja zzzzzz"); assert.match(r[0].text, /Keine offene Entscheidung/);
  r = await sag("/laeufe"); assert.match(r[0].text, /Atlas \(Telegram AG\)/);
});
