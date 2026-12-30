// Robustheit gegen typische Antwortfehler schwacher Gratis-Modelle (Denkbloecke, kaputtes JSON, englische Werkzeugnamen).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine, jsonAus, antwortNormalisieren } = require("../app/agenten/engine.js");
const NL = String.fromCharCode(10);

test("jsonAus repariert: think-Block, Code-Zaun, Zeilenumbrueche in Strings, Komma am Ende, Kommentare, mehrere Objekte", () => {
  assert.deepStrictEqual(jsonAus('<think>Ich brauche {"x":1} vielleicht</think>{"fertig":true,"ergebnis":"ok"}'), { fertig: true, ergebnis: "ok" });
  assert.deepStrictEqual(jsonAus("```json" + NL + '{"a":1,}' + NL + "```"), { a: 1 });
  const j = jsonAus('{"aktion":{"werkzeug":"datei_schreiben","args":{"pfad":"a.js","inhalt":"const a = 1;' + NL + 'console.log(a);"}}}');
  assert.strictEqual(j.aktion.args.inhalt, "const a = 1;" + NL + "console.log(a);");
  assert.deepStrictEqual(jsonAus('Hier ist mein Plan: {"analyse":"x", // Kommentar' + NL + '"plan":["a","b",],} Danke!'), { analyse: "x", plan: ["a", "b"] });
  assert.strictEqual(jsonAus('Zuerst {"notiz":1} dann {"aktion":{"werkzeug":"dateien_liste","args":{}}}').aktion.werkzeug, "dateien_liste");
  assert.strictEqual(jsonAus('{"a":"Text mit } Klammer"}').a, "Text mit } Klammer");
  assert.strictEqual(jsonAus("Ich weiss es nicht."), null, "nichts erfinden");
});

test("antwortNormalisieren: englische Werkzeugnamen, OpenAI-Stil, aktion als String, Argument-Namen", () => {
  const bek = (n) => ["datei_schreiben", "befehl", "datei_lesen", "tests_ausfuehren"].includes(n);
  let j = antwortNormalisieren({ thought: "x", action: "write_file", arguments: '{"path":"a.txt","content":"hi"}' }, bek);
  assert.deepStrictEqual(j.aktion, { werkzeug: "datei_schreiben", args: { pfad: "a.txt", inhalt: "hi" } }); assert.strictEqual(j.gedanke, "x");
  j = antwortNormalisieren({ tool_call: { name: "Read File", arguments: { file_path: "b.js" } } }, bek);
  assert.deepStrictEqual(j.aktion, { werkzeug: "datei_lesen", args: { pfad: "b.js" } });
  j = antwortNormalisieren({ aktion: { werkzeug: "run_tests", args: {} } }, bek); assert.strictEqual(j.aktion.werkzeug, "tests_ausfuehren");
  j = antwortNormalisieren({ aktion: { werkzeug: "Datei-Schreiben", args: { pfad: "c", inhalt: "d" } } }, bek); assert.strictEqual(j.aktion.werkzeug, "datei_schreiben");
  j = antwortNormalisieren({ done: true, result: "Fertig gebaut" }, bek); assert.deepStrictEqual([j.fertig, j.ergebnis], [true, "Fertig gebaut"]);
  j = antwortNormalisieren({ fertig: "true", answer: "A" }, bek); assert.deepStrictEqual([j.fertig, j.ergebnis], [true, "A"]);
  j = antwortNormalisieren({ aktion: { werkzeug: "hack_server", args: {} } }, bek); assert.strictEqual(j.aktion.werkzeug, "hack_server", "Unbekanntes bleibt unbekannt (wird abgelehnt)");
});

test("Echter Lauf mit 'unsauberem' Modell (wie Gratis-Modelle): Datei wird geschrieben, Auftrag fertig", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob-"));
  const antworten = [
    '<think>Ok, Plan machen.</think>```json' + NL + '{"analyse":"Notiz-App","plan":["index.html schreiben","pruefen",],}' + NL + '```',
    'Ich schreibe jetzt die Datei: {"thought":"HTML anlegen","action":"write_file","arguments":{"path":"index.html","content":"<!DOCTYPE html>' + NL + '<h1>Notizen</h1>"}}',
    '{"tool_call":{"name":"read_file","arguments":"{\\"path\\":\\"index.html\\"}"}}',
    '{"done":true,"result":"Notiz-App angelegt (index.html)."}',
  ];
  let n = 0;
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => ({ text: antworten[Math.min(n++, antworten.length - 1)] }) });
  const { mandant } = e.mandantNeu({ name: "Robust AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Kai", autonomie: 3, werkzeuge: { datei_schreiben: "autonom", datei_lesen: "autonom" } }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Kai", ziel: "Baue eine einfache Notiz-App", stunden: 0.1, projekt: "notiz" }, "t");
  let l; for (let i = 0; i < 400; i++) { l = e.laufLaden(mandant.id, l0.id); if (["fertig", "fehler"].includes(l.status)) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.strictEqual(l.status, "fertig", l.fehler + " " + JSON.stringify(l.log.slice(-4)));
  assert.deepStrictEqual(l.plan, ["index.html schreiben", "pruefen"]);
  assert.ok(!l.log.some((x) => x.typ === "warnung" && /kein JSON/.test(x.x)), "keine verworfene Antwort");
  assert.ok(!l.log.some((x) => x.typ === "gesperrt"), "kein abgelehntes Werkzeug");
  const f = path.join(dir, "mandanten", mandant.id, "projekte", "notiz", "index.html");
  assert.ok(fs.existsSync(f), "Datei wirklich geschrieben");
  assert.match(fs.readFileSync(f, "utf8"), /<h1>Notizen<\/h1>/);
  assert.strictEqual(l.ergebnis, "Notiz-App angelegt (index.html).");
});

test("Schleifen-Erkennung: Modell wiederholt dieselbe Aktion -> umgelenkt statt Schritte verschwenden; macht danach weiter", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob2-"));
  let n = 0; const gesehen = [];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => {
    n++; gesehen.push(JSON.stringify(messages.slice(-3)));
    if (n === 1) return { text: '{"analyse":"x","plan":["a"]}' };
    if (n <= 4) return { text: '{"aktion":{"werkzeug":"dateien_liste","args":{}}}' };
    return { text: '{"fertig":true,"ergebnis":"fertig nach Hinweis"}' };
  } });
  const { mandant } = e.mandantNeu({ name: "Loop AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Lou", autonomie: 3, werkzeuge: { dateien_liste: "autonom" } }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Lou", ziel: "Liste die Dateien", stunden: 0.1 }, "t");
  let l; for (let i = 0; i < 400; i++) { l = e.laufLaden(mandant.id, l0.id); if (["fertig", "fehler"].includes(l.status)) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.strictEqual(l.status, "fertig", l.fehler);
  assert.strictEqual(l.log.filter((x) => x.typ === "ergebnis" && x.werkzeug === "dateien_liste").length, 2, "dritte Wiederholung nicht ausgefuehrt");
  assert.ok(l.log.some((x) => x.typ === "warnung" && /Wiederholte Aktion/.test(x.x)));
  assert.ok(gesehen.some((g) => /WIEDERHOLUNG/.test(g)), "Modell bekommt den Hinweis");
});

test("Schleifen-Erkennung: Modell hoert nie auf -> Abbruch mit klarer Meldung statt Schrittlimit", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob3-"));
  let n = 0;
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => ({ text: n++ === 0 ? '{"analyse":"x","plan":["a"]}' : '{"aktion":{"werkzeug":"dateien_liste","args":{}}}' }) });
  const { mandant } = e.mandantNeu({ name: "Loop2 AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Lou", autonomie: 3, werkzeuge: { dateien_liste: "autonom" } }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Lou", ziel: "Liste die Dateien", stunden: 0.1 }, "t");
  let l; for (let i = 0; i < 400; i++) { l = e.laufLaden(mandant.id, l0.id); if (["fertig", "fehler"].includes(l.status)) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.strictEqual(l.status, "fehler"); assert.match(l.fehler, /dreht sich im Kreis/);
  assert.ok(l.zaehler.schritte < 10, "frueh gestoppt: " + l.zaehler.schritte);
});

test("Engine meldet die Art: Programmier-Agent -> code, Office-Agent -> denken", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob4-"));
  const arten = [];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages, art }) => { arten.push(art); return { text: messages.length === 1 ? '{"analyse":"x","plan":["a"]}' : '{"fertig":true,"ergebnis":"ok"}' }; } });
  const { mandant } = e.mandantNeu({ name: "Art AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Kai", autonomie: 3, werkzeuge: { datei_schreiben: "autonom", tests_ausfuehren: "autonom" } }, "t");
  e.agentSpeichern(mandant.id, { name: "Nora", autonomie: 3, werkzeuge: { aufgaben_liste: "autonom" } }, "t");
  for (const ag of ["Kai", "Nora"]) {
    const l0 = e.laufStarten(mandant.id, { agent: ag, ziel: "Etwas erledigen", stunden: 0.1 }, "t");
    for (let i = 0; i < 200 && !["fertig", "fehler"].includes(e.laufLaden(mandant.id, l0.id).status); i++) await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(arten.includes("code") && arten.includes("denken"), JSON.stringify(arten));
});

test("Abgeschnittene lange Antwort: Agent bekommt konkreten Hinweis zum Aufteilen und schafft es danach", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob5-"));
  let n = 0; const msgs = [];
  const lang = '{"gedanke":"alles","aktion":{"werkzeug":"datei_schreiben","args":{"pfad":"index.html","inhalt":"' + "<div>x</div>".repeat(400);
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages, max_tokens }) => {
    n++; msgs.push({ t: JSON.stringify(messages.slice(-3)), max: max_tokens });
    if (n === 1) return { text: '{"analyse":"x","plan":["a"]}' };
    if (n === 2) return { text: lang };
    if (n === 3) return { text: '{"aktion":{"werkzeug":"datei_schreiben","args":{"pfad":"index.html","inhalt":"<h1>Teil 1</h1>"}}}' };
    return { text: '{"fertig":true,"ergebnis":"in Teilen geschrieben"}' };
  } });
  const { mandant } = e.mandantNeu({ name: "Lang AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Kai", autonomie: 3, werkzeuge: { datei_schreiben: "autonom" } }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Kai", ziel: "Baue eine grosse Seite", stunden: 0.1 }, "t");
  let l; for (let i = 0; i < 300; i++) { l = e.laufLaden(mandant.id, l0.id); if (["fertig", "fehler"].includes(l.status)) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.strictEqual(l.status, "fertig", l.fehler);
  assert.ok(msgs[2].t.includes("ABGESCHNITTEN"), "konkreter Hinweis");
  assert.strictEqual(msgs[1].max, 2500, "normal sparsam"); assert.ok(msgs[2].max >= 6000, "nach Abschneiden mehr Platz: " + msgs[2].max);
  assert.ok(l.log.some((x) => /abgeschnitten/.test(x.x || "")));
});

test("Protokoll zaehlt, welches Modell wie oft geantwortet hat", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-rob6-"));
  let n = 0;
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => { n++; return { anbieter: n === 1 ? "groq" : "gemini", modell: n === 1 ? "gpt-oss-120b" : "gemini-2.5-flash", text: messages.length === 1 ? '{"analyse":"x","plan":["a"]}' : '{"fertig":true,"ergebnis":"ok"}' }; } });
  const { mandant } = e.mandantNeu({ name: "Modell AG", demoDaten: false });
  e.agentSpeichern(mandant.id, { name: "Mo", autonomie: 3, werkzeuge: {} }, "t");
  const l0 = e.laufStarten(mandant.id, { agent: "Mo", ziel: "Etwas erledigen", stunden: 0.1 }, "t");
  let l; for (let i = 0; i < 200; i++) { l = e.laufLaden(mandant.id, l0.id); if (["fertig", "fehler"].includes(l.status)) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.deepStrictEqual(l.modelle, { "groq/gpt-oss-120b": 1, "gemini/gemini-2.5-flash": 1 });
});
