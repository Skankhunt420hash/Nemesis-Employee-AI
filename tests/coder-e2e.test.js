// Schritt E: Coding-Agent Ende zu Ende in der echten Docker-Sandbox.
// Echt: Dateien, Terminal, npm install aus dem Registry (Netz nur dafuer), Build, Tests, Start der App, Git, Vorschau, ZIP-Export.
// Das Modell ist hier ein Skript (kein KI-Schluessel in der Entwicklungsumgebung). Mit NX_ECHT_LLM_* liefe dieselbe Engine mit echtem Modell.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const { createEngine } = require("../app/agenten/engine.js");

const DOCKER = (() => { try { return cp.spawnSync("docker", ["info"], { timeout: 8000 }).status === 0; } catch (e) { return false; } })();
const CA = process.env.NX_TEST_CA || "";
const plan = (...p) => ({ analyse: "Notiz-App: Frontend, REST-API, Build, Tests", plan: p });
const tu = (werkzeug, args) => ({ gedanke: werkzeug, aktion: { werkzeug, args: args || {} } });

const PKG = JSON.stringify({ name: "notiz-app", version: "1.0.0", private: true, scripts: { build: "node build.js", test: "node test.js", start: "node server.js" }, dependencies: { marked: "12.0.2" } }, null, 1);
const BUILD = `const fs=require('fs');const {marked}=require('marked');fs.mkdirSync('dist',{recursive:true});
const intro=marked.parse(fs.readFileSync('src/intro.md','utf8'));
fs.writeFileSync('dist/index.html','<!doctype html><html lang=de><head><meta charset=utf-8><title>Notizen</title></head><body>'+intro+'<ul id=liste></ul><input id=t><button onclick=neu()>Speichern</button><script src=app.js></script></body></html>');
fs.copyFileSync('src/app.js','dist/app.js');console.log('build ok');`;
const SERVER = `const http=require('http'),fs=require('fs'),path=require('path');const notizen=[];
function app(q,r){ if(q.url==='/api/notizen'&&q.method==='GET'){r.writeHead(200,{'Content-Type':'application/json'});return r.end(JSON.stringify(notizen));}
 if(q.url==='/api/notizen'&&q.method==='POST'){let b='';q.on('data',c=>b+=c);q.on('end',()=>{const t=String((JSON.parse(b||'{}').text)||'').trim();if(!t){r.writeHead(400);return r.end('{"fehler":"text fehlt"}');}const n={id:notizen.length+1,text:t};notizen.push(n);r.writeHead(201,{'Content-Type':'application/json'});r.end(JSON.stringify(n));});return;}
 const f=path.join(__dirname,'dist',q.url==='/'?'index.html':path.basename(q.url));if(fs.existsSync(f)){r.writeHead(200);return r.end(fs.readFileSync(f));}r.writeHead(404);r.end();}
module.exports=app;if(require.main===module)http.createServer(app).listen(process.env.PORT||3000,()=>console.log('laeuft'));`;
const APPJS = "async function lade(){const l=await (await fetch('/api/notizen')).json();document.getElementById('liste').innerHTML=l.map(n=>'<li>'+n.text+'</li>').join('');}async function neu(){await fetch('/api/notizen',{method:'POST',body:JSON.stringify({text:document.getElementById('t').value})});lade();}lade();";
// Erster Test ist absichtlich streng: verlangt Fehlermeldung bei leerem Text (Version 1 des Servers liefert 400 ohne JSON-Typ -> Test findet das)
const TEST = `const http=require('http'),assert=require('assert'),fs=require('fs');const app=require('./server.js');
const s=http.createServer(app).listen(0,async()=>{const u='http://127.0.0.1:'+s.address().port;let fehler=0;
 const t=async(n,f)=>{try{await f();console.log('ok - '+n);}catch(e){fehler++;console.log('FEHLER - '+n+': '+e.message);}};
 await t('Startseite gebaut',async()=>{const h=await (await fetch(u+'/')).text();assert.match(h,/Meine Notizen/);});
 await t('Notiz anlegen',async()=>{const r=await fetch(u+'/api/notizen',{method:'POST',body:JSON.stringify({text:'Milch kaufen'})});assert.strictEqual(r.status,201);});
 await t('Notizen lesen',async()=>{const l=await (await fetch(u+'/api/notizen')).json();assert.strictEqual(l[0].text,'Milch kaufen');});
 await t('Leerer Text -> JSON-Fehler',async()=>{const r=await fetch(u+'/api/notizen',{method:'POST',body:'{}'});assert.strictEqual(r.status,400);assert.match(r.headers.get('content-type')||'',/json/);});
 s.close();if(fehler){console.log(fehler+' Test(s) fehlgeschlagen');process.exit(1);}console.log('alle Tests bestanden');});`;

test("Coding-Agent Ende zu Ende: Anforderung -> Dateien -> npm install -> Build -> Tests (rot, Korrektur, gruen) -> Start -> Git -> Vorschau -> ZIP", { skip: !DOCKER && "Docker nicht verfuegbar", timeout: 900000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-coder-"));
  const s = [plan("Projekt anlegen", "Abhaengigkeiten", "Build", "Tests", "Korrigieren", "Start pruefen", "Version + Vorschau"),
    tu("datei_schreiben", { pfad: "package.json", inhalt: PKG }),
    tu("datei_schreiben", { pfad: "src/intro.md", inhalt: "# Meine Notizen\n\nSchnell etwas **festhalten**." }),
    tu("datei_schreiben", { pfad: "src/app.js", inhalt: APPJS }),
    tu("datei_schreiben", { pfad: "server.js", inhalt: SERVER }),
    tu("datei_schreiben", { pfad: "build.js", inhalt: BUILD }),
    tu("datei_schreiben", { pfad: "test.js", inhalt: TEST }),
    tu("pakete_installieren", {}),
    (m) => { assert.match(m[m.length - 2].content, /added \d+ package/, "npm install wirklich ausgefuehrt"); return tu("build_ausfuehren", {}); },
    (m) => { assert.match(m[m.length - 2].content, /build ok/); return tu("tests_ausfuehren", {}); },
    (m) => { assert.match(m[m.length - 2].content, /FEHLER - Leerer Text -> JSON-Fehler/, "echter Testfehler kommt zurueck"); return tu("code_suchen", { suche: "r.writeHead(400)" }); },
    (m) => { const j = JSON.parse(m[m.length - 2].content.replace(/^ERGEBNIS code_suchen:\n/, "")); assert.strictEqual(j.treffer[0].datei, "server.js"); return tu("datei_ersetzen", { pfad: "server.js", alt: "r.writeHead(400);", neu: "r.writeHead(400,{'Content-Type':'application/json'});" }); },
    tu("tests_ausfuehren", {}),
    (m) => { assert.match(m[m.length - 2].content, /alle Tests bestanden/); return tu("befehl", { argv: ["node", "-e", "const app=require('./server.js');const s=require('http').createServer(app).listen(0,async()=>{const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/notizen');console.log('START OK',r.status);s.close();})"] }); },
    (m) => { assert.match(m[m.length - 2].content, /START OK 200/, "App startet wirklich"); return tu("befehl", { argv: ["python3", "-c", "import json;print('PYTHON', json.load(open('package.json'))['name'])"] }); },
    (m) => { assert.match(m[m.length - 2].content, /PYTHON notiz-app/, "Python laeuft in der Sandbox"); return tu("version_speichern", { nachricht: "Notiz-App v1" }); },
    tu("vorschau_bereitstellen", { ordner: "dist" }),
    { fertig: true, ergebnis: "Notiz-App mit REST-API gebaut, getestet (4/4), startet, Vorschau bereit." }];
  let i = 0;
  const e = createEngine({ dir, sandbox: { modus: "docker", bild: process.env.NX_TEST_BILD || "node:22", caDatei: CA }, llm: async ({ messages }) => {
    let r = s[i++]; if (typeof r === "function") r = r(messages); return { text: JSON.stringify(r || { fertig: true, ergebnis: "Ende" }) };
  } });
  const { mandant } = e.mandantNeu({ name: "Coder Test", demoDaten: false, vorlage: "developer" });
  const tid = mandant.id;
  const l0 = e.laufStarten(tid, { agent: "Kai", ziel: "Baue eine kleine Notiz-App: Startseite mit Titel 'Meine Notizen', Notizen anlegen und anzeigen ueber eine REST-API, mit Tests und Build.", stunden: 0.5, projekt: "notiz-app" }, "admin");
  const bis = Date.now() + 800000;
  let l; for (;;) { l = e.laufLaden(tid, l0.id); if (["fertig", "fehler", "wartet_freigabe"].includes(l.status)) break; if (Date.now() > bis) throw new Error("Timeout"); await new Promise((r) => setTimeout(r, 200)); }
  assert.strictEqual(l.status, "fertig", l.fehler + "\n" + JSON.stringify(l.log.slice(-6), null, 1));
  const pr = l.log.find((x) => x.typ === "pruefung"); assert.ok(pr && pr.ok, "Abschlusspruefung (echter Build + Tests) bestanden");
  const d = path.join(e._mandantDir(tid), "projekte", "notiz-app");
  assert.ok(fs.existsSync(path.join(d, "node_modules/marked/package.json")), "Abhaengigkeit installiert");
  assert.match(fs.readFileSync(path.join(d, "dist/index.html"), "utf8"), /<h1[^>]*>Meine Notizen<\/h1>/, "Build mit marked erzeugt");
  assert.ok(fs.existsSync(path.join(d, ".git")) && l.vorschau && e.vorschauDatei(tid, l.id, l.vorschau.token, "index.html"));
  // Werkstatt: derselbe Ordner fuer den Menschen
  assert.ok(e.werkstattProjekte(tid).some((p) => p.name === "notiz-app"));
  const t = await e.werkstattBefehl(tid, { projekt: "notiz-app", befehl: "npm test" }, "admin");
  assert.strictEqual(t.code, 0, t.stdout + t.stderr); assert.match(t.stdout, /alle Tests bestanden/);
  const verboten = await e.werkstattBefehl(tid, { projekt: "notiz-app", befehl: "rm -rf /" }, "admin").catch((x) => x);
  assert.match(String(verboten.message), /nicht erlaubt/);
  // ZIP-Export pruefen (mit echtem unzip, ohne node_modules)
  const zip = e.werkstattZip(tid, "notiz-app", "admin");
  const zf = path.join(dir, "export.zip"); fs.writeFileSync(zf, zip);
  const liste = cp.spawnSync("unzip", ["-l", zf]).stdout.toString();
  assert.strictEqual(cp.spawnSync("unzip", ["-tq", zf]).status, 0, "ZIP gueltig");
  assert.match(liste, /notiz-app\/server\.js/); assert.match(liste, /notiz-app\/dist\/index\.html/); assert.doesNotMatch(liste, /node_modules/);
  const au = e.auditLesen(tid).map((x) => x.aktion);
  for (const x of ["werkzeug.ausgefuehrt", "lauf.fertig", "werkstatt.befehl", "werkstatt.export"]) assert.ok(au.includes(x), x);
});

test("Git-Import eines oeffentlichen Repositories in die Werkstatt (Netz nur fuer den Import)", { skip: !DOCKER && "Docker nicht verfuegbar", timeout: 300000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gitimp-"));
  const e = createEngine({ dir, sandbox: { modus: "docker", bild: process.env.NX_TEST_BILD || "node:22", caDatei: CA }, llm: async () => ({ text: "{}" }) });
  const { mandant } = e.mandantNeu({ name: "Import Test", demoDaten: false });
  await assert.rejects(e.werkstattImport(mandant.id, { projekt: "imp", url: "https://evil.example.com/a/b" }, "admin"), /Nur oeffentliche/);
  await assert.rejects(e.werkstattImport(mandant.id, { projekt: "imp", url: "https://user:pw@github.com/a/b" }, "admin"), /Nur oeffentliche/);
  const r = await e.werkstattImport(mandant.id, { projekt: "imp", url: "https://github.com/octocat/Hello-World" }, "admin");
  if (!r.ok && /Could not resolve|unable to access|403|Connection|proxy/i.test(r.stderr || "")) { t.skip("github.com aus der Sandbox nicht erreichbar: " + String(r.stderr).slice(0, 120)); return; }
  assert.ok(r.ok, JSON.stringify(r).slice(0, 400));
  assert.ok(fs.existsSync(path.join(e._mandantDir(mandant.id), "projekte/imp/Hello-World/README")));
});
