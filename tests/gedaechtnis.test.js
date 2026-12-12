// Fusion F2: Gedaechtnis 2.0 (Regeln aus OmniBrain src/memory.ts, neu in CommonJS ohne Datenbank).
// Modell = Skript; Engine, Werkzeuge, Speicher, Audit und HTTP-Server laufen echt.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const G = require("../app/agenten/gedaechtnis.js");
const { createEngine } = require("../app/agenten/engine.js");

test("istSensibel: Schluessel, Passwoerter, IBAN, Karten ja; Alltagstext nein", () => {
  for (const t of ["Passwort: geheim123", "Das Passwort ist Sommer2026", "IBAN CH93 0076 2011 6238 5295 7", "Karte 4111 1111 1111 1111",
    "api_key=abcd1234efgh", "sk-abcdefghijklmnop", "Authorization: Bearer abcdefghijklmnopqrstu", "-----BEGIN RSA PRIVATE KEY-----", "ghp_abcdefghijklmnopqrstuvwxyz12"])
    assert.ok(G.istSensibel(t), t);
  for (const t of ["Passwort vergessen? Link senden", "Kunde bevorzugt Du-Form", "Token authentication im Login", "Tel 044 123 45 67", "Bestellung 2026-12-01 Nr 4711", "", null])
    assert.ok(!G.istSensibel(t), String(t));
});

test("suche: seltene Woerter und Titel zaehlen mehr, Umlaute und Wortanfaenge werden gefunden", () => {
  const e = [{ titel: "Oeffnungszeiten", text: "Mo-Fr 8-18" }, { titel: "Preise", text: "Haarschnitt 45 CHF, Öffnungszeiten siehe oben" }, { titel: "Team", text: "Anna und Ben" }];
  const r = G.suche(e, "Wann sind die Öffnungszeiten?", (x) => x, 5);
  assert.deepStrictEqual(r.map((x) => x.e.titel), ["Oeffnungszeiten", "Preise"]);
  assert.ok(r[0].punkte > r[1].punkte, "Titeltreffer zaehlt mehr");
  assert.deepStrictEqual(G.suche(e, "oeffnung", (x) => x, 5).map((x) => x.e.titel)[0], "Oeffnungszeiten", "Wortanfang");
  assert.deepStrictEqual(G.suche(e, "xyz", (x) => x, 5), []);
  assert.deepStrictEqual(G.suche([], "Preise", (x) => x, 5), []);
});

test("kontext: nur bestaetigt und nicht sensibel, passende zuerst, dann neueste; alte Eintraege gelten als bestaetigt", () => {
  const id = ((n) => (p) => p + String(++n).padStart(12, "0"))(0);
  const g = [
    G.eintragNormal({ t: "1", text: "Alt: Kunde Meier zahlt immer spaet" }, id),
    { id: "g2", text: "Vorschlag: Rabatt fuer Meier", bestaetigt: false },
    { id: "g3", text: "Passwort: Meier2026!", bestaetigt: true },
    { id: "g4", text: "Logo liegt in assets/logo.svg", bestaetigt: true },
    { id: "g5", text: "Neueste Notiz zum Wetter", bestaetigt: true },
  ];
  assert.strictEqual(g[0].bestaetigt, true); assert.strictEqual(g[0].quelle, "alt"); assert.match(g[0].id, /^g/);
  const k = G.kontext(g, "Mahnung an Kunde Meier", 3).map((x) => x.text);
  assert.strictEqual(k[0], "Alt: Kunde Meier zahlt immer spaet", "passend zuerst");
  assert.ok(!k.some((t) => t.includes("Vorschlag")), "Vorschlag nie");
  assert.ok(!k.some((t) => t.includes("Passwort")), "sensibel nie");
  assert.deepStrictEqual(k.slice(1), ["Neueste Notiz zum Wetter", "Logo liegt in assets/logo.svg"], "dann neueste");
});

/* ---------- Engine ---------- */
function skriptLlm(skripte, protokoll) {
  const pos = {};
  return async ({ system, messages }) => {
    const name = (system.match(/^Du bist ([^,]+),/) || [])[1];
    pos[name] = pos[name] || 0;
    let r = (skripte[name] || [])[pos[name]++];
    protokoll.push({ name, system, alle: messages });
    if (r === undefined) r = { fertig: true, ergebnis: "Skript zu Ende" };
    return { text: JSON.stringify(r), modell: "skript" };
  };
}
const plan = () => ({ analyse: "Test", plan: ["Arbeiten"] });
const tu = (werkzeug, args) => ({ gedanke: "Test", aktion: { werkzeug, args: args || {} } });
const fertig = { fertig: true, ergebnis: "ok" };
function neueEngine(skripte) {
  const protokoll = [];
  return { e: createEngine({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "nx-ged-")), llm: skriptLlm(skripte, protokoll), sandbox: { modus: "aus" } }), protokoll };
}
async function lauf(e, tid, agent, ziel) {
  const l0 = e.laufStarten(tid, { agent, ziel, stunden: 0.1 }, "t");
  const bis = Date.now() + 30000;
  for (;;) {
    const l = e.laufLaden(tid, l0.id);
    if (["fertig", "fehler"].includes(l.status)) { assert.strictEqual(l.status, "fertig", l.fehler); return l; }
    if (Date.now() > bis) throw new Error("Timeout " + l.status);
    await new Promise((r) => setTimeout(r, 30));
  }
}
const W = { gedaechtnis_merken: "autonom", wissen_suchen: "autonom" };
const letzterPrompt = (p, name) => p.filter((x) => x.name === name).pop().system;
const ergebnis = (p, name, wz) => p.filter((x) => x.name === name).pop().alle.filter((x) => x.content.startsWith("ERGEBNIS " + wz)).pop().content;

test("Standard aus: Merken wirkt wie bisher sofort", async () => {
  const { e, protokoll } = neueEngine({ Ada: [plan(), tu("gedaechtnis_merken", { notiz: "Kunde will Du-Form" }), fertig, plan(), fertig] });
  const { mandant } = e.mandantNeu({ name: "Ged Aus AG", demo: true });
  assert.strictEqual(mandant.politik.gedaechtnis2, false);
  const a = e.agentSpeichern(mandant.id, { name: "Ada", autonomie: 3, werkzeuge: W }, "t");
  await lauf(e, mandant.id, "Ada", "Merke dir die Anrede");
  await lauf(e, mandant.id, "Ada", "Schreibe dem Kunden");
  assert.match(letzterPrompt(protokoll, "Ada"), /Dein Gedaechtnis \(fruehere Erkenntnisse\):\n- Kunde will Du-Form/);
  const g = e.agentHolen(mandant.id, a.id).gedaechtnis[0];
  assert.strictEqual(g.bestaetigt, undefined, "altes Format");
});

test("An: Gelerntes ist Vorschlag, erst nach Bestaetigung im Prompt; sensible Notiz wird abgelehnt", async () => {
  const { e, protokoll } = neueEngine({ Bea: [plan(),
    tu("gedaechtnis_merken", { notiz: "Kunde Meier will Rechnungen per Post" }),
    tu("gedaechtnis_merken", { notiz: "Das Passwort ist Meier2026! fuer das Portal" }), fertig,
    plan(), fertig, plan(), fertig] });
  const { mandant } = e.mandantNeu({ name: "Ged An AG", demo: true });
  e.mandantEinstellungen(mandant.id, { politik: { gedaechtnis2: true } }, "admin");
  const a = e.agentSpeichern(mandant.id, { name: "Bea", autonomie: 3, werkzeuge: W }, "t");
  await lauf(e, mandant.id, "Bea", "Notiere Kundenwuensche");
  assert.match(ergebnis(protokoll, "Bea", "gedaechtnis_merken"), /sensible Daten/);
  let liste = e.gedaechtnisListe(mandant.id, a.id);
  assert.strictEqual(liste.eintraege.length, 1, "sensible Notiz nicht gespeichert");
  assert.ok(!JSON.stringify(e.agentHolen(mandant.id, a.id)).includes("Meier2026"), "nirgends gespeichert");
  assert.ok(e.auditLesen(mandant.id).some((x) => x.aktion === "gedaechtnis.sensibel_abgelehnt"));
  const g = liste.eintraege[0]; assert.strictEqual(g.bestaetigt, false);

  await lauf(e, mandant.id, "Bea", "Rechnung an Kunde Meier");
  assert.ok(!letzterPrompt(protokoll, "Bea").includes("Rechnungen per Post"), "Vorschlag nicht im Prompt");

  e.gedaechtnisAendern(mandant.id, a.id, g.id, { bestaetigt: true }, "admin");
  await lauf(e, mandant.id, "Bea", "Rechnung an Kunde Meier");
  assert.match(letzterPrompt(protokoll, "Bea"), /bestaetigte fruehere Erkenntnisse[\s\S]*Kunde Meier will Rechnungen per Post/);
  assert.ok(e.auditLesen(mandant.id).some((x) => x.aktion === "gedaechtnis.geaendert" && x.akteur === "admin"));

  // Bearbeiten zu sensiblem Text: bleibt bestaetigt, kommt aber nie in den Prompt
  const g2 = e.gedaechtnisAendern(mandant.id, a.id, g.id, { text: "PIN: 4711-9988" }, "admin");
  assert.strictEqual(g2.sensibel, true);
  const ex = e.gedaechtnisExport(mandant.id, a.id, "admin");
  assert.strictEqual(ex.format, "nemesis-gedaechtnis-1"); assert.strictEqual(ex.gedaechtnis.length, 1);
  e.gedaechtnisLoeschen(mandant.id, a.id, g.id, "admin");
  assert.strictEqual(e.gedaechtnisListe(mandant.id, a.id).eintraege.length, 0);
  assert.throws(() => e.gedaechtnisLoeschen(mandant.id, a.id, g.id, "admin"), /nicht gefunden/);
});

test("An: alte Eintraege werden uebernommen; wissen_suchen gewichtet und blendet sensibles Wissen aus", async () => {
  const { e, protokoll } = neueEngine({ Cem: [plan(), tu("gedaechtnis_merken", { notiz: "Alte Erkenntnis zu Lieferanten" }), fertig,
    plan(), tu("wissen_suchen", { frage: "Wann sind die Öffnungszeiten?" }), fertig] });
  const { mandant } = e.mandantNeu({ name: "Ged Wissen AG", demo: true });
  const a = e.agentSpeichern(mandant.id, { name: "Cem", autonomie: 3, werkzeuge: W, wissen: [
    { titel: "Preise", text: "Haarschnitt 45 CHF. Oeffnungszeiten siehe unten." },
    { titel: "Oeffnungszeiten", text: "Mo-Fr 8-18, Sa 9-14" },
    { titel: "Zugang Kasse", text: "Kennwort: Kasse!2026 (Oeffnungszeiten-Konto)" }] }, "t");
  await lauf(e, mandant.id, "Cem", "Lerne etwas");           // vor dem Einschalten: altes Format
  e.mandantEinstellungen(mandant.id, { politik: { gedaechtnis2: true } }, "admin");
  const liste = e.gedaechtnisListe(mandant.id, a.id);
  assert.strictEqual(liste.eintraege[0].bestaetigt, true, "alter Eintrag gilt als bestaetigt");
  assert.strictEqual(liste.wissenSensibel.length, 1);
  await lauf(e, mandant.id, "Cem", "Lieferanten-Oeffnungszeiten beantworten");
  const r = JSON.parse(ergebnis(protokoll, "Cem", "wissen_suchen").split("\n").slice(1).join("\n"));
  assert.deepStrictEqual(r.treffer.map((x) => x.titel), ["Oeffnungszeiten", "Preise"]);
  assert.match(r.ausgeblendet, /sensiblen Daten/);
  assert.ok(!JSON.stringify(protokoll).includes("Kasse!2026"), "sensibles Wissen nie beim Modell");
  assert.match(letzterPrompt(protokoll, "Cem"), /Alte Erkenntnis zu Lieferanten/);
});

/* ---------- echter Server: Rollen und Mandanten-Trennung ---------- */
test("HTTP: Kunde verwaltet nur das Gedaechtnis eigener Agenten; fremder Kunde 403", async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ged-http-"));
  process.env.NEMESIS_ZUGANG = "gedtest-1234567890abcdef"; process.env.NEMESIS_AUTO_UPDATE = "0"; process.env.NEMESIS_SANDBOX = "aus";
  const app = require("../app/nemesis-app.js");
  const srv = http.createServer(async (q, r) => { if (!(await app.behandle(q, r, new URL(q.url, "http://x"), {}))) { r.writeHead(404); r.end(); } });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port, Z = base + "/k/" + process.env.NEMESIS_ZUGANG + "/zentrale/api";
  const f = async (m, u, b, tok) => { const r = await fetch(u, { method: m, headers: Object.assign({ "Content-Type": "application/json" }, tok ? { Authorization: "Bearer " + tok } : {}), body: b ? JSON.stringify(b) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
  try {
    const A = (await f("POST", Z + "/mandanten", { name: "Ged Http A", demo: true, agenten: ["office"] })).j;
    const B = (await f("POST", Z + "/mandanten", { name: "Ged Http B", demo: true })).j;
    const K = base + "/zentrale/api/m/" + A.mandant.id;
    const ag = (await f("GET", K + "/agenten", null, A.token)).j.agenten[0];
    let r = await f("GET", K + "/agenten/" + ag.id + "/gedaechtnis", null, A.token);
    assert.strictEqual(r.s, 200); assert.strictEqual(r.j.aktiv, false); assert.deepStrictEqual(r.j.eintraege, []);
    assert.strictEqual((await f("GET", K + "/agenten/" + ag.id + "/gedaechtnis", null, B.token)).s, 403, "fremder Kunde");
    assert.strictEqual((await f("GET", K + "/agenten/" + ag.id + "/gedaechtnis")).s, 401, "ohne Token");
    r = await f("POST", K + "/agenten/" + ag.id + "/gedaechtnis/g000000000000", { bestaetigt: true }, A.token);
    assert.strictEqual(r.s, 404);
    r = await f("GET", K + "/agenten/" + ag.id + "/gedaechtnis/export", null, A.token);
    assert.strictEqual(r.s, 200); assert.strictEqual(r.j.format, "nemesis-gedaechtnis-1");
    // Kunde kann den Schalter nicht selbst umlegen (Politik nur Betreiber)
    await f("POST", K + "/einstellungen", { politik: { gedaechtnis2: true } }, A.token);
    assert.strictEqual((await f("GET", K + "/uebersicht", null, A.token)).j.mandant.politik.gedaechtnis2, false);
    await f("POST", Z + "/m/" + A.mandant.id + "/einstellungen", { politik: { gedaechtnis2: true } });
    assert.strictEqual((await f("GET", K + "/uebersicht", null, A.token)).j.mandant.politik.gedaechtnis2, true);
  } finally { srv.close(); }
});
test.after(() => setTimeout(() => process.exit(0), 50).unref());
