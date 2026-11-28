// Zugangssperre (nemesis-serve.js schutz()): Liste der oeffentlichen Pfade erweitern.
// Vom Betreiber freigegeben am 28.11.2026. Diese Pfade pruefen ihre Berechtigung selbst (nemesis-app.js behandle()):
//   /pay/stripe (Signatur), /b/<betrieb> (Besitzer-Token/Gast-Rechte), /x/<app> (oeffentliche Apps), /p/<raum>/<firma> (Produktseite),
//   /zentrale (Kunden-Token bzw. Betreiber-Pfad), /worker/<aktion> (eigener Worker-Schluessel, nie der Hauptzugang).
// Alles andere bleibt ohne Zugangs-Pfad gesperrt. Ausgabe: SCHON | OK | ANKER
"use strict";
const fs = require("fs");
const datei = process.argv[2];
let s = fs.readFileSync(datei, "utf8");
const MARKE = "/* NEMESIS-OEFFENTLICH-V2 */";
if (s.includes(MARKE)) { console.log("SCHON"); process.exit(0); }
const re = /const OEFFENTLICH = \[[\s\S]*?\];/;
const m = s.match(re);
if (!m || !s.includes("function schutz(")) { console.log("ANKER"); process.exit(3); }
const NEU = MARKE + "\nconst OEFFENTLICH = [/^\\/$/, /^\\/health$/, /^\\/embed\\.js$/, /^\\/api\\/chat$/,\n" +
  "                     /^\\/api\\/agent\\/[^/]+$/, /^\\/a\\/[^/]+\\/?$/, /^\\/favicon\\.ico$/, /^\\/robots\\.txt$/,\n" +
  "                     /^\\/pay\\/stripe$/, /^\\/b\\/[a-z0-9][a-z0-9-]{2,40}(\\/.*)?$/, /^\\/x\\/[a-z0-9][a-z0-9-]{2,40}(\\/.*)?$/,\n" +
  "                     /^\\/p\\/[a-z0-9_-]+\\/[a-z0-9-]+\\/?$/, /^\\/zentrale(\\/.*)?$/, /^\\/worker\\/[a-z]+$/];";
s = s.replace(re, () => NEU);
fs.writeFileSync(datei + ".neu", s);
console.log("OK");
