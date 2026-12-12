/* =====================================================================
   NEMESIS Gedaechtnis 2.0 (Fusion F2)
   Idee und Regeln aus OmniBrain src/memory.ts, neu geschrieben fuer Nemesis (CommonJS, JSON statt SQLite):
   - Sensible Inhalte (Schluessel, Passwoerter, IBAN, Kartennummern ...) werden erkannt und NIE an ein Modell gegeben.
   - Was ein Agent selbst lernt, ist zuerst nur ein VORSCHLAG und wird erst nach Bestaetigung durch einen Menschen genutzt.
   - Suche mit Wortgewichtung (seltene Woerter zaehlen mehr, Titel zaehlt mehr), ohne Datenbank.
   Reine Funktionen, keine Dateizugriffe: die Engine speichert.
   ===================================================================== */
"use strict";

const SENSIBEL = [
  /(sk-[\w-]{10,}|sk-ant-[\w-]{10,}|ghp_\w{20,}|github_pat_\w{20,}|gsk_\w{20,}|AIza[\w-]{20,}|xox[bp]-[\w-]{10,}|nxm_[\w-]{20,})/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(passwor[dt]|kennwort|passphrase|pin|tan)\b\s*(:|=|\bist\b|\blautet\b)\s*["']?[^\s"']{4,}/i,
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/, // IBAN (auch CH mit Restblock)
  /\b(?:\d[ -]?){13,19}\b/, // Kartennummern
  /\b(api[_-]?key|secret|token)\b\s*(:|=|\bist\b|\blautet\b)\s*["']?[\w.\-/+]{8,}/i,
  /\bbearer\s+[\w.\-/+]{16,}/i,
];
function istSensibel(text) { const s = String(text || ""); return SENSIBEL.some((r) => r.test(s)); }

function woerter(text) {
  return (String(text || "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .match(/[a-z0-9]{3,}/g) || []).slice(0, 4000);
}

/**
 * Sucht in Eintraegen. textVon(e) -> { titel, text }. Rueckgabe: [{ e, punkte }] absteigend.
 * Gewicht pro Suchwort = log(1 + N / df): seltene Woerter zaehlen mehr. Titeltreffer zaehlen doppelt.
 * Praefixtreffer (Suchwort >= 4 Zeichen am Wortanfang) zaehlen halb, z.B. "oeffnung" -> "oeffnungszeiten".
 */
function suche(eintraege, frage, textVon, n) {
  const q = [...new Set(woerter(frage))].slice(0, 16);
  if (!q.length || !eintraege.length) return [];
  const docs = eintraege.map((e) => { const t = textVon(e); return { e, titel: new Set(woerter(t.titel)), text: new Set(woerter(t.text)) }; });
  const trifft = (set, w) => { if (set.has(w)) return 1; if (w.length >= 4) for (const x of set) if (x.startsWith(w)) return 0.5; return 0; };
  const N = docs.length;
  const gewicht = {};
  for (const w of q) { const df = docs.filter((d) => trifft(d.titel, w) || trifft(d.text, w)).length; gewicht[w] = df ? Math.log(1 + N / df) : 0; }
  return docs.map((d) => ({ e: d.e, punkte: q.reduce((s, w) => s + gewicht[w] * Math.max(2 * trifft(d.titel, w), trifft(d.text, w)), 0) }))
    .filter((x) => x.punkte > 0).sort((a, b) => b.punkte - a.punkte).slice(0, n || 5);
}

/** Bringt einen (auch alten) Gedaechtnis-Eintrag in die neue Form. Alte Eintraege wurden schon genutzt -> gelten als bestaetigt. */
function eintragNormal(g, neueId) {
  const x = Object.assign({}, g);
  if (!x.id) x.id = neueId("g");
  if (!x.quelle) x.quelle = "alt";
  if (typeof x.bestaetigt !== "boolean") x.bestaetigt = true;
  x.sensibel = istSensibel(x.text);
  return x;
}

/** Was ein Agent im Systemprompt sieht: nur bestaetigt und nicht sensibel; zuerst passend zum Ziel, dann die neuesten. */
function kontext(gedaechtnis, ziel, n) {
  n = n || 15;
  const ok = (gedaechtnis || []).filter((g) => g && g.bestaetigt === true && !istSensibel(g.text));
  const passend = suche(ok, ziel, (g) => ({ titel: "", text: g.text }), n).map((x) => x.e);
  const rest = ok.slice().reverse().filter((g) => !passend.includes(g));
  return passend.concat(rest).slice(0, n);
}

module.exports = { istSensibel, woerter, suche, eintragNormal, kontext, SENSIBEL };
