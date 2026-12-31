// Agenten mitnehmen: Paket (Agent + Team + Gehirn), Import in einen anderen Bereich, und das eigenstaendige
// Programm (node agent.js "Auftrag") gegen einen lokalen OpenAI-kompatiblen Testserver (echte HTTP-Aufrufe, echter Node-Prozess).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), cp = require("child_process");
const { createEngine } = require("../app/agenten/engine.js");

function lauf(datei, args, env, cwd) {
  return new Promise((ok) => { const k = cp.spawn(process.execPath, [datei].concat(args), { cwd, env: Object.assign({ PATH: process.env.PATH }, env), stdio: ["pipe", "pipe", "pipe"] });
    let out = ""; k.stdout.on("data", (c) => (out += c)); k.stderr.on("data", (c) => (out += c)); k.stdin.end(); k.on("close", (code) => ok({ code, out })); });
}

test("Paket + Import + eigenstaendiges Programm: Dateien, Terminal (nur mit Erlaubnis), Pfadschutz, Team-Delegation, Gehirn", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ea-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => ({ text: "{}" }) });
  const { mandant } = e.mandantNeu({ name: "Paket AG", demoDaten: false });
  const tid = mandant.id;
  const dev = e.agentSpeichern(tid, { name: "Dev", rolle: "Entwickler", werkzeuge: { datei_schreiben: "autonom", datei_lesen: "autonom", befehl: "bestaetigung" } }, "t");
  const ceo = e.agentSpeichern(tid, { name: "Boss", rolle: "CEO", team: [dev.id], anweisungen: "Fuehre das Team.", werkzeuge: { delegieren: "autonom", datei_schreiben: "autonom", befehl: "autonom", dateien_liste: "autonom", gedaechtnis_merken: "autonom" } }, "t");
  e._gehirn.merken(tid, ceo.id, { art: "praeferenz", text: "Der Inhaber mag kurze Berichte" }, "t");
  // 1) Paket
  const p = e.agentPaket(tid, ceo.id);
  assert.strictEqual(p.format, "nemesis-agent-1"); assert.strictEqual(p.agent.name, "Boss"); assert.deepStrictEqual(p.agent.team, ["Dev"]);
  assert.strictEqual(p.team.length, 1); assert.strictEqual(p.team[0].name, "Dev");
  assert.ok(p.gehirn.some((g) => /kurze Berichte/.test(g.text)));
  assert.ok(!JSON.stringify(p).includes("tokenHash"), "keine internen Daten");
  // 2) Import in einen anderen Bereich
  const { mandant: m2 } = e.mandantNeu({ name: "Ziel AG", demoDaten: false });
  const r = e.agentImportieren(m2.id, JSON.parse(JSON.stringify(p)), "t");
  const ag2 = e.agentenLaden(m2.id);
  assert.deepStrictEqual(ag2.map((a) => a.name).sort(), ["Boss", "Dev"]);
  assert.deepStrictEqual(r.agent.team, [ag2.find((a) => a.name === "Dev").id], "Team neu verknuepft");
  assert.strictEqual(r.gehirn, 1);
  assert.strictEqual(e.agentImportieren(m2.id, p, "t").agent.name, "Boss 2", "zweiter Import: eindeutiger Name");
  assert.throws(() => e.agentImportieren(m2.id, { format: "x" }, "t"), /Kein NEMESIS-Agenten-Paket/);
  // 3) Programm
  const prog = e.agentProgramm(tid, ceo.id);
  const pdir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ea-prog-")), pf = path.join(pdir, "agent-boss.js");
  fs.writeFileSync(pf, prog.skript);
  assert.strictEqual(cp.spawnSync(process.execPath, ["--check", pf]).status, 0, "gueltiges JavaScript");
  // ohne Schluessel: Hilfe, Exit 1
  let x = await lauf(pf, ["Test"], {}, pdir);
  assert.strictEqual(x.code, 1); assert.match(x.out, /Kein KI-Schluessel/);
  x = await lauf(pf, ["--info"], {}, pdir);
  assert.match(x.out, /Boss \(CEO\): .*delegieren/); assert.match(x.out, /Dev \(Entwickler\): .*befehl/); assert.match(x.out, /Gehirn: 1/);
  // Testserver: Boss schreibt Datei, versucht Pfad-Ausbruch, fuehrt Befehl aus, merkt sich etwas, delegiert an Dev; Dev schreibt Datei und will einen Befehl
  const J = (o) => JSON.stringify(o);
  const plan = { Boss: [J({ gedanke: "Datei", aktion: { werkzeug: "datei_schreiben", args: { pfad: "plan.md", inhalt: "# Plan" } } }),
                       J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "../ausbruch.txt", inhalt: "x" } } }),
                       J({ aktion: { werkzeug: "befehl", args: { befehl: "node -e \"require('fs').writeFileSync('cmd.txt','ok')\"" } } }),
                       J({ aktion: { werkzeug: "merken", args: { text: "Plan liegt in plan.md", art: "erfahrung" } } }),
                       J({ aktion: { werkzeug: "delegieren", args: { agent: "Dev", auftrag: "Baue app.js" } } }),
                       J({ fertig: true, ergebnis: "Plan und App erstellt" })],
                 Dev: ["```json\n" + J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "app.js", inhalt: "console.log(1)" } } }) + "\n```",
                       J({ aktion: { werkzeug: "befehl", args: { befehl: "node -e \"require('fs').writeFileSync('dev.txt','x')\"" } } }),
                       J({ fertig: true, ergebnis: "app.js gebaut" })] };
  let anfragen = [];
  const srv = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const j = JSON.parse(b); anfragen.push({ auth: req.headers.authorization, model: j.model, sys: j.messages[0].content.slice(0, 40), msgs: j.messages });
    const wer = /^Du bist Dev/.test(j.messages[0].content) ? "Dev" : "Boss";
    res.setHeader("Content-Type", "application/json"); res.end(J({ choices: [{ message: { role: "assistant", content: plan[wer].shift() || J({ fertig: true, ergebnis: "x" }) } }] })); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  t.after(() => srv.close());
  const env = { NEMESIS_KI_URL: "http://127.0.0.1:" + srv.address().port + "/v1/chat/completions", NEMESIS_KI_KEY: "test-key", NEMESIS_KI_MODELL: "testmodell" };
  x = await lauf(pf, ["--autonom", "Erstelle einen Plan und lass die App bauen"], env, pdir);
  const ord = path.join(pdir, "arbeit-boss");
  assert.strictEqual(x.code, 0, x.out);
  assert.match(x.out, /✔ Boss: Plan und App erstellt/);
  assert.strictEqual(fs.readFileSync(path.join(ord, "plan.md"), "utf8"), "# Plan");
  assert.ok(!fs.existsSync(path.join(pdir, "ausbruch.txt")), "kein Schreiben ausserhalb des Arbeitsordners");
  assert.ok(anfragen.some((a) => a.msgs.some((m) => /ausserhalb des Arbeitsordners/.test(m.content))), "Pfadschutz meldet Fehler an die KI");
  assert.strictEqual(fs.readFileSync(path.join(ord, "cmd.txt"), "utf8"), "ok", "Terminal mit --autonom");
  assert.strictEqual(fs.readFileSync(path.join(ord, "app.js"), "utf8"), "console.log(1)", "Team-Mitglied hat gebaut");
  assert.ok(fs.existsSync(path.join(ord, "dev.txt")));
  assert.strictEqual(anfragen[0].auth, "Bearer test-key"); assert.strictEqual(anfragen[0].model, "testmodell");
  const gh = JSON.parse(fs.readFileSync(path.join(ord, ".gehirn-boss.json"), "utf8"));
  assert.ok(gh.some((g) => /kurze Berichte/.test(g.text)) && gh.some((g) => /plan\.md/.test(g.text)), "Gehirn aus Paket + neu gelernt, gespeichert");
  // Ohne --autonom und ohne Eingabe: Terminal-Befehl wird NICHT ausgefuehrt
  plan.Boss = [J({ aktion: { werkzeug: "befehl", args: { befehl: "node -e \"require('fs').writeFileSync('verboten.txt','x')\"" } } }), J({ fertig: true, ergebnis: "ok" })];
  x = await lauf(pf, ["Befehl versuchen"], env, pdir);
  assert.ok(!fs.existsSync(path.join(ord, "verboten.txt")), "ohne Erlaubnis kein Befehl");
  assert.ok(anfragen.some((a) => a.msgs.some((m) => /abgelehnt vom Nutzer/.test(m.content))));
});

test("Agenten-App: startet ohne Auftrag als Web-App, Token-Schutz, KI-Schluessel in der App, Auftrag + Freigabe-Knopf, Vorschau gebauter App, Agent entwickeln und zurueck nach NEMESIS", async (t) => {
  const { skript } = require("../app/agenten/einzelagent.js");
  const paket = { format: "nemesis-agent-1", exportiert: "2026-12-31", agent: { name: "Nova", rolle: "App-Bauerin", team: ["Kai"], werkzeuge: { datei_schreiben: "autonom", datei_lesen: "autonom", dateien_liste: "autonom", befehl: "bestaetigung", delegieren: "autonom" } },
    team: [{ name: "Kai", rolle: "Tester", werkzeuge: { datei_lesen: "autonom" }, gehirn: [] }], gehirn: [{ art: "praeferenz", text: "Dunkles Design" }] };
  const pdir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-app-")), pf = path.join(pdir, "agent-nova.js");
  fs.writeFileSync(pf, skript(paket));
  const J = (o) => JSON.stringify(o);
  const plan = [J({ aktion: { werkzeug: "datei_schreiben", args: { pfad: "index.html", inhalt: "<!DOCTYPE html><h1>Rezepte</h1>" } } }),
                J({ aktion: { werkzeug: "befehl", args: { befehl: "node -e \"require('fs').writeFileSync('ok.txt','1')\"" } } }),
                J({ fertig: true, ergebnis: "Rezept-App gebaut" })];
  let sys = "";
  const ki = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { const j = JSON.parse(b); sys = j.messages[0].content; res.setHeader("Content-Type", "application/json"); res.end(J({ choices: [{ message: { content: plan.shift() || J({ fertig: true, ergebnis: "x" }) } }] })); }); });
  await new Promise((ok) => ki.listen(0, "127.0.0.1", ok));
  t.after(() => ki.close());
  const k = cp.spawn(process.execPath, [pf, "--kein-browser", "--port", "0"], { cwd: pdir, env: { PATH: process.env.PATH }, stdio: ["ignore", "pipe", "pipe"] });
  t.after(() => k.kill());
  let out = ""; k.stdout.on("data", (c) => (out += c)); k.stderr.on("data", (c) => (out += c));
  for (let i = 0; i < 100 && !/\?t=[0-9a-f]+/.test(out); i++) await new Promise((r) => setTimeout(r, 50));
  const m = out.match(/(http:\/\/127\.0\.0\.1:\d+)\/\?t=([0-9a-f]+)/); assert.ok(m, out);
  const base = m[1], tok = m[2], H = { "x-token": tok, "Content-Type": "application/json" };
  const g = async (p, b, h) => { const r = await fetch(base + p, b ? { method: "POST", headers: h || H, body: J(b) } : { headers: h || H }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (e) {} return { s: r.status, j, t: tx }; };
  assert.strictEqual((await fetch(base + "/")).status, 403, "Seite ohne Token gesperrt");
  assert.match(await (await fetch(base + "/?t=" + tok)).text(), /Agenten-App/);
  assert.strictEqual((await g("/api/zustand", null, {})).s, 403, "API ohne Token gesperrt");
  let z = (await g("/api/zustand")).j; assert.strictEqual(z.agent.name, "Nova"); assert.strictEqual(z.ki, null); assert.deepStrictEqual(z.team.map((x) => x.name), ["Kai"]);
  assert.strictEqual((await g("/api/auftrag", { text: "x" })).s, 400, "ohne KI kein Auftrag");
  // KI-Schluessel ueber die App (eigener Anbieter = lokaler Testserver)
  const r = await g("/api/ki", { anbieter: "eigen", key: "k-123", url: "http://127.0.0.1:" + ki.address().port + "/v1/chat/completions", modell: "m" });
  assert.strictEqual(r.s, 200, r.t);
  const kij = path.join(pdir, "arbeit-nova", ".ki.json");
  if (process.platform !== "win32") assert.strictEqual(fs.statSync(kij).mode & 0o077, 0, "Schluesseldatei nur fuer den Benutzer");
  // Agent entwickeln: Anweisungen aendern -> wirkt im naechsten Auftrag
  assert.strictEqual((await g("/api/agent", { wer: "Nova", anweisungen: "Baue immer mobile Apps.", ton: "frech" })).s, 200);
  // Auftrag: Datei schreiben, Befehl wartet auf Freigabe-Knopf
  assert.strictEqual((await g("/api/auftrag", { text: "Baue eine Rezept-App" })).s, 200);
  let offen = null; for (let i = 0; i < 100 && !offen; i++) { await new Promise((r2) => setTimeout(r2, 50)); offen = (await g("/api/log?ab=0")).j.offen; }
  assert.ok(offen && /node -e/.test(offen.was), "Freigabe-Frage in der App");
  assert.match(sys, /Baue immer mobile Apps/); assert.match(sys, /frech/); assert.match(sys, /Dunkles Design/);
  assert.strictEqual((await g("/api/freigabe", { ja: true })).s, 200);
  let fertig = false; for (let i = 0; i < 100 && !fertig; i++) { await new Promise((r2) => setTimeout(r2, 50)); fertig = (await g("/api/log?ab=0")).j.ev.some((e) => e.art === "fertig"); }
  assert.ok(fertig);
  assert.ok(fs.existsSync(path.join(pdir, "arbeit-nova", "ok.txt")), "Befehl nach Erlaubnis ausgefuehrt");
  // Dateien + Vorschau der gebauten App (sandboxed), Pfadschutz
  assert.ok((await g("/api/dateien")).j.dateien.some((d) => d.pfad === "index.html"));
  const v = await fetch(base + "/v/" + tok + "/index.html"); assert.strictEqual(v.status, 200); assert.match(await v.text(), /Rezepte/); assert.match(v.headers.get("content-security-policy"), /sandbox/);
  assert.strictEqual((await fetch(base + "/v/falsch/index.html")).status, 403);
  assert.strictEqual((await g("/api/datei?pfad=" + encodeURIComponent("../agent-nova.js"))).s, 400, "kein Lesen ausserhalb");
  // Zurueck nach NEMESIS: Export ist ein gueltiges Paket mit den Aenderungen, Import in eine Engine klappt
  const ex = (await g("/api/export")).j;
  assert.strictEqual(ex.format, "nemesis-agent-1"); assert.strictEqual(ex.agent.anweisungen, "Baue immer mobile Apps.");
  const e = createEngine({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "nx-app-e-")), sandbox: { modus: "aus" }, automationTickMs: 0, llm: async () => ({ text: "{}" }) });
  const { mandant } = e.mandantNeu({ name: "Rueck AG", demoDaten: false });
  const im = e.agentImportieren(mandant.id, ex, "t");
  assert.strictEqual(im.agent.anweisungen, "Baue immer mobile Apps."); assert.strictEqual(im.team[0].name, "Kai");
  // Aenderungen bleiben nach Neustart
  assert.match(fs.readFileSync(path.join(pdir, "arbeit-nova", ".agent-nova.json"), "utf8"), /mobile Apps/);
});
