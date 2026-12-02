/* =====================================================================
   AGENTEN-GENERATOR  ·  app/agenten/generator.js
   Aus einer Beschreibung ("Mach mir einen Coding-Agenten wie Cursor") entwirft das Modell einen
   kompletten Agenten: Rolle, Fachgebiet, Persoenlichkeit, Arbeitsanweisungen, Werkzeuge mit Rechten.
   Der Entwurf wird NICHT gespeichert: Der Mensch prueft ihn im Avatar Studio und speichert selbst.
   Rechte-Grenzen gelten im Code, nicht im Prompt:
     - nur bekannte Werkzeuge; Werkzeuge, die einen fehlenden Dienst brauchen, werden weggelassen
     - "extern" und "destruktiv" hoechstens "Nur mit Bestaetigung"
     - Autonomie hoechstens 2 (Stufe 3 nur von Hand)
   ===================================================================== */
"use strict";

const MODI = ["aus", "lesen", "bestaetigung", "begrenzt", "autonom"];
const STRENG = ["extern", "destruktiv"];
const FARBEN = [["#22E0FF", "#FF2D78"], ["#FFD23F", "#22E0FF"], ["#A78BFA", "#FFD23F"], ["#3DDC97", "#A78BFA"], ["#FF2D78", "#3DDC97"]];
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);

function jsonAus(text) {
  const t = String(text || ""); const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Keine JSON-Antwort des Modells");
  return JSON.parse(t.slice(a, b + 1));
}

/** System-Prompt mit dem echten Werkzeugkatalog (nur verfuegbare Werkzeuge) */
function prompt(katalog) {
  return "Du bist der Agenten-Architekt von NEMESIS. Du entwirfst aus einer Beschreibung einen spezialisierten, moeglichst faehigen KI-Mitarbeiter. " +
    "Waehle nur Werkzeuge aus dieser Liste (Name [Art, Kategorie]: Zweck):\n" +
    katalog.map((w) => "- " + w.name + " [" + w.art + ", " + w.kategorie + "]: " + kurz(w.text, 140)).join("\n") +
    "\nRechte-Stufen: " + MODI.join(", ") + ". Werkzeuge der Art extern oder destruktiv hoechstens 'bestaetigung'. Autonomie 0-2. " +
    "Schreibe in 'anweisungen' eine konkrete Arbeitsweise (Schritte, Qualitaetsregeln, wann er testet oder nachfragt), auf Deutsch. " +
    'Antworte NUR mit JSON: {"name":"Vorname","rolle":"...","fachgebiet":"...","persoenlichkeit":{"ton":"...","stil":"...","eigenschaften":["..."],"antrieb":"..."},' +
    '"anweisungen":"...","werkzeuge":{"<werkzeug>":"<stufe>"},"autonomie":2,"begruendung":"warum diese Werkzeuge"}';
}

/** Entwurf pruefen und auf sichere Grenzen bringen. Liefert { entwurf, hinweise } */
function entwurfPruefen(roh, katalog) {
  if (!roh || typeof roh !== "object") throw new Error("Entwurf leer");
  const hinweise = [];
  const name = kurz(String(roh.name || "").trim(), 40);
  if (name.length < 2) throw new Error("Entwurf ohne Namen");
  const nachName = new Map(katalog.map((w) => [w.name, w]));
  const werkzeuge = {};
  for (const [k, v0] of Object.entries(roh.werkzeuge && typeof roh.werkzeuge === "object" ? roh.werkzeuge : {})) {
    const w = nachName.get(k);
    if (!w) { hinweise.push("Unbekanntes oder nicht verfuegbares Werkzeug weggelassen: " + kurz(k, 40)); continue; }
    let v = MODI.includes(v0) ? v0 : "aus";
    if (v !== v0) hinweise.push(k + ": unbekannte Stufe, auf 'aus' gesetzt");
    if (STRENG.includes(w.art) && MODI.indexOf(v) > MODI.indexOf("bestaetigung")) { v = "bestaetigung"; hinweise.push(k + " (" + w.art + "): auf 'Nur mit Bestaetigung' begrenzt"); }
    if (v !== "aus") werkzeuge[k] = v;
  }
  if (!Object.keys(werkzeuge).length) throw new Error("Entwurf ohne nutzbare Werkzeuge");
  let autonomie = Math.round(Number(roh.autonomie)); if (!isFinite(autonomie)) autonomie = 1;
  if (autonomie > 2) { hinweise.push("Autonomie auf 2 begrenzt (Stufe 3 nur von Hand)"); autonomie = 2; }
  autonomie = Math.max(0, autonomie);
  const p = roh.persoenlichkeit && typeof roh.persoenlichkeit === "object" ? roh.persoenlichkeit : {};
  const f = FARBEN[Math.abs([...name].reduce((s, c) => s + c.charCodeAt(0), 0)) % FARBEN.length];
  return {
    entwurf: {
      name, rolle: kurz(roh.rolle || "Mitarbeiter", 80), fachgebiet: kurz(roh.fachgebiet, 200),
      persoenlichkeit: { ton: kurz(p.ton, 80), stil: kurz(p.stil, 120), antrieb: kurz(p.antrieb, 200), eigenschaften: (Array.isArray(p.eigenschaften) ? p.eigenschaften : []).slice(0, 8).map((x) => kurz(x, 30)) },
      anweisungen: kurz(roh.anweisungen, 4000), werkzeuge, autonomie, modell: "auto", wissen: [],
      avatar: { form: ["rund", "eckig", "schild", "hex"][name.length % 4], farbe: f[0], akzent: f[1], frisur: name.length % 5, accessoire: "", haut: name.charCodeAt(0) % 5 },
    },
    begruendung: kurz(roh.begruendung, 1500),
    hinweise,
  };
}

module.exports = { prompt, entwurfPruefen, jsonAus, MODI };
