// Oberflaechen-Regression (echter Browser): Avatar Studio speichert Eingaben, Mandat & Training, Feedback im Auftrag.
// Laeuft nur mit Playwright (NODE_PATH auf die globale Installation), sonst uebersprungen.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
let playwright = null; try { playwright = require("playwright"); } catch (e) {}
const { createEngine } = require("../app/agenten/engine.js");
const H = require("../app/agenten/http.js");

test("Avatar Studio: Rolle, Mandat und Selbstpruefung werden gespeichert; Feedback wird zur Lektion", { skip: !playwright && "Playwright nicht installiert", timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-ui-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ messages }) => ({ text: messages.length === 1 ? '{"analyse":"x","plan":["a"]}' : '{"fertig":true,"ergebnis":"Bericht erstellt"}' }) });
  const { mandant } = e.mandantNeu({ name: "UI Test AG", demoDaten: false, vorlage: "ceo" });
  const tid = mandant.id, ceo = e.agentenLaden(tid)[0];
  const l0 = e.laufStarten(tid, { agentId: ceo.id, ziel: "Erstelle einen kurzen Wochenbericht", stunden: 0.1 }, "admin");
  for (let i = 0; i < 200 && e.laufLaden(tid, l0.id).status !== "fertig"; i++) await new Promise((r) => setTimeout(r, 25));
  const h = H.createHttp(e, { html: () => fs.readFileSync(path.join(__dirname, "../app/agenten/zentrale.html"), "utf8") });
  const srv = http.createServer(async (q, r) => { if (!(await h.handle(q, r, new URL(q.url, "http://x").pathname, true))) { r.writeHead(404); r.end(); } });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const browser = await playwright.chromium.launch();
  const fehler = [];
  try {
    const pg = await (await browser.newContext({ ...playwright.devices["iPhone 13"] })).newPage();
    pg.on("pageerror", (x) => fehler.push(x.message)); pg.on("dialog", (d) => d.accept());
    await pg.goto("http://127.0.0.1:" + srv.address().port + "/zentrale"); await pg.waitForSelector("main h1");
    await pg.tap('.unten [data-seite="agenten"]'); await pg.waitForSelector("[data-agent]"); await pg.tap("[data-agent]");
    await pg.waitForSelector('[data-feld="rolle"]');
    await pg.waitForSelector("[data-startklar]"); assert.match(await pg.textContent("[data-startklar]"), /Startklar\?/);
    assert.match(await pg.textContent("[data-startklar]"), /Team/, "Voraussetzungen sichtbar");
    await pg.fill('[data-feld="rolle"]', "Geschaeftsfuehrer Salon");
    await pg.tap('[data-tab="mandat"]'); await pg.waitForSelector('[data-md="ziele"]');
    await pg.fill('[data-md="ziele"]', "Mehr Terminbuchungen"); await pg.uncheck('[data-md="lernen"]');
    await pg.tap("[data-speichern]"); await pg.waitForTimeout(600);
    const a = e.agentHolen(tid, ceo.id);
    assert.strictEqual(a.rolle, "Geschaeftsfuehrer Salon", "Eingabe im Avatar Studio gespeichert (Regression)");
    assert.strictEqual(a.mandat.ziele, "Mehr Terminbuchungen"); assert.strictEqual(a.mandat.lernen, false); assert.strictEqual(a.mandat.selbstpruefung, true);
    // Feedback im Auftrag
    await pg.tap('.unten [data-seite="auftraege"]'); await pg.waitForSelector("[data-lauf]"); await pg.tap("[data-lauf]");
    await pg.waitForSelector('[data-fb="schlecht"]'); await pg.fill("#fbText", "Bitte immer mit Zahlen der Vorwoche vergleichen.");
    await pg.tap('[data-fb="schlecht"]'); await pg.waitForTimeout(500);
    const lek = e.agentHolen(tid, ceo.id).lektionen;
    assert.strictEqual(lek.length, 1); assert.match(lek[0].text, /Zahlen der Vorwoche/); assert.strictEqual(lek[0].bewertung, "schlecht");
    // Gehirn: Feedback ist als Vorliebe im Gehirn, Erfolg als Erfahrung; Beibringen ueber die Oberflaeche; kein horizontales Scrollen
    await pg.tap('.unten [data-seite="agenten"]'); await pg.waitForSelector("[data-agent]"); await pg.tap("[data-agent]");
    await pg.waitForSelector('[data-tab="gehirn"]'); await pg.tap('[data-tab="gehirn"]'); await pg.waitForSelector("#ghNeuText");
    const txt = await pg.textContent("main");
    assert.match(txt, /Erinnerungen/); assert.match(txt, /Vorliebe/);
    assert.ok(await pg.$('[data-ghtext]'), "Eintraege werden angezeigt");
    await pg.fill("#ghNeuText", "Berichte immer mit einer Kurzfassung oben beginnen");
    await pg.tap("[data-ghneu]"); await pg.waitForTimeout(500);
    const g = e.gehirnListe(tid, ceo.id, { q: "Kurzfassung" });
    assert.strictEqual(g.eintraege.length, 1, "ueber die Oberflaeche beigebracht");
    assert.strictEqual(g.eintraege[0].art, "praeferenz");
    const breit = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.strictEqual(breit, false, "kein horizontales Scrollen bei Handy-Breite");
    // Agent DNA: Versionen sichtbar, Vergleich, Rueckkehr ueber die Oberflaeche
    await pg.tap('[data-tab="dna"]'); await pg.waitForSelector("[data-dnazurueck]");
    assert.match(await pg.textContent("main"), /Aktuell: Version/);
    await pg.tap("[data-dnavgl]"); await pg.waitForSelector("[data-dnavglzu]");
    assert.match(await pg.textContent("main"), /Vergleich v1/);
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, "DNA-Vergleich ohne horizontales Scrollen");
    const vorher = e.dnaListe(tid, ceo.id).aktuell;
    await pg.tap("[data-dnazurueck]"); await pg.waitForTimeout(600);
    const nachher = e.dnaListe(tid, ceo.id);
    assert.strictEqual(nachher.aktuell, vorher + 1); assert.match(nachher.versionen[0].grund, /Rueckkehr zu Version 1/);
    assert.notStrictEqual(e.agentHolen(tid, ceo.id).rolle, "Geschaeftsfuehrer Salon", "Rolle wieder wie in Version 1");
  } finally { await browser.close(); srv.close(); }
  assert.deepStrictEqual(fehler, []);
});
