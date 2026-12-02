// Agenten-Generator: Beschreibung -> Entwurf. Rechte-Grenzen gelten im Code, Entwurf wird nicht gespeichert.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine, W } = require("../app/agenten/engine.js");
const G = require("../app/agenten/generator.js");

const KATALOG = Object.values(W).filter((w) => !w.braucht).map((w) => ({ name: w.name, art: w.art, kategorie: w.kategorie, text: w.text }));

test("Pruefung: unbekannte Werkzeuge weg, extern/destruktiv hoechstens Bestaetigung, Autonomie hoechstens 2", () => {
  const { entwurf: e, hinweise } = G.entwurfPruefen({
    name: "Cody", rolle: "Coding-Agent", autonomie: 3,
    werkzeuge: { datei_schreiben: "autonom", datei_loeschen: "autonom", antwort_senden: "autonom", rechte_setzen: "autonom", browser_handeln: "autonom", befehl: "superuser", tests_ausfuehren: "autonom" },
  }, KATALOG);
  assert.strictEqual(e.werkzeuge.datei_schreiben, "autonom");
  assert.strictEqual(e.werkzeuge.datei_loeschen, "bestaetigung", "destruktiv begrenzt");
  assert.strictEqual(e.werkzeuge.antwort_senden, "bestaetigung", "extern begrenzt");
  assert.ok(!("rechte_setzen" in e.werkzeuge), "erfundenes Werkzeug weg");
  assert.ok(!("browser_handeln" in e.werkzeuge), "Werkzeug ohne verbundenen Dienst weg");
  assert.ok(!("befehl" in e.werkzeuge), "unbekannte Stufe -> aus");
  assert.strictEqual(e.autonomie, 2);
  assert.ok(hinweise.length >= 5, hinweise.join(" | "));
  assert.throws(() => G.entwurfPruefen({ name: "X" }, KATALOG), /Namen/);
  assert.throws(() => G.entwurfPruefen({ name: "Leer", werkzeuge: { gibtsnicht: "autonom" } }, KATALOG), /keine|ohne nutzbare/i);
  assert.match(G.prompt(KATALOG), /tests_ausfuehren/, "Prompt nennt echte Werkzeuge");
  assert.doesNotMatch(G.prompt(KATALOG), /browser_handeln/, "nicht verfuegbare Werkzeuge nicht angeboten");
});

test("Engine: ungueltiger Entwurf wird einmal korrigiert, Ergebnis nicht gespeichert, Audit-Eintrag; Kontingent -> verstaendlicher Fehler", async () => {
  const antworten = [
    "Ich denke nach ... kein JSON",
    { name: "Cody", rolle: "Coding-Agent wie Cursor", fachgebiet: "Web-Apps", persoenlichkeit: { ton: "sachlich", eigenschaften: ["gruendlich"] },
      anweisungen: "Erst lesen, dann aendern, immer testen.", werkzeuge: { datei_lesen: "autonom", datei_schreiben: "autonom", tests_ausfuehren: "autonom", datei_loeschen: "autonom" }, autonomie: 2, begruendung: "Coder braucht Dateien und Tests" },
  ];
  const gesehen = [];
  let kontingent = false;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-gen-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, llm: async ({ system, messages }) => {
    if (kontingent) throw Object.assign(new Error("leer"), { code: "KONTINGENT" });
    gesehen.push({ system, letzte: messages[messages.length - 1].content });
    const r = antworten.shift(); return { text: typeof r === "string" ? r : JSON.stringify(r) };
  } });
  const { mandant } = e.mandantNeu({ name: "Gen AG", demoDaten: false });
  const vorher = e.agentenLaden(mandant.id).length;
  const out = await e.agentEntwerfen(mandant.id, { beschreibung: "Ein Coding-Agent wie Cursor, der Web-Apps baut und testet" }, "test");
  assert.strictEqual(out.entwurf.name, "Cody");
  assert.strictEqual(out.entwurf.werkzeuge.datei_loeschen, "bestaetigung");
  assert.match(gesehen[1].letzte, /ungueltig/, "Fehler ans Modell zurueckgemeldet");
  assert.strictEqual(e.agentenLaden(mandant.id).length, vorher, "nichts gespeichert");
  assert.ok(e.auditLesen(mandant.id).some((x) => x.aktion === "agent.entworfen"));
  // gespeichert wird erst durch den Menschen, Rechte laufen dann durch die normale Pruefung
  const a = e.agentSpeichern(mandant.id, out.entwurf, "test");
  assert.strictEqual(e.agentHolen(mandant.id, a.id).werkzeuge.tests_ausfuehren, "autonom");
  kontingent = true;
  await assert.rejects(e.agentEntwerfen(mandant.id, { beschreibung: "Noch ein Agent fuer Recherche" }, "test"), (x) => x.code === 429 && /Kontingent/.test(x.message));
  await assert.rejects(e.agentEntwerfen(mandant.id, { beschreibung: "kurz" }, "test"), /mindestens/);
});
