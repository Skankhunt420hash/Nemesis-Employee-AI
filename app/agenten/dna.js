/* =====================================================================
   AGENT DNA (versionierte Agentenprofile)  ·  app/agenten/dna.js
   - Jede Aenderung am Agenten (menschliche API) erzeugt eine neue DNA-Version:
     Rolle, Persoenlichkeit, Anweisungen, Modell, Werkzeuge/Rechte, Autonomie,
     Team, Limits, Mandat, Wissensbasis, Aussehen. Identische Inhalte -> keine neue Version.
   - Jeder Auftrag merkt sich die DNA-Version, mit der er lief. Daraus ergibt sich eine
     messbare Bilanz pro Version (Auftraege, Erfolgsquote, Schritte) fuer den Vergleich.
   - Vergleich zweier Versionen (Feld fuer Feld) und Rueckkehr zu einer frueheren Version
     (erzeugt eine neue Version "Rueckkehr zu vN", nichts geht verloren).
   - Gehirn, Lektionen und Statistik gehoeren NICHT zur DNA: sie bleiben bei einer Rueckkehr erhalten.
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const FELDER = ["name", "rolle", "fachgebiet", "persoenlichkeit", "anweisungen", "modell", "werkzeuge", "autonomie", "team", "limits", "mandat", "wissen", "avatar"];
const FELD_TEXT = { name: "Name", rolle: "Rolle", fachgebiet: "Fachgebiet", persoenlichkeit: "Persoenlichkeit", anweisungen: "Anweisungen", modell: "Modell", werkzeuge: "Werkzeuge & Rechte", autonomie: "Autonomie", team: "Team", limits: "Limits", mandat: "Mandat", wissen: "Wissensbasis", avatar: "Aussehen" };
const MAX_VERSIONEN = 200;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();
const stabil = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, s) => ((o[s] = v[s]), o), {}) : v));

function auszug(a) { const d = {}; for (const f of FELDER) d[f] = a[f] === undefined ? null : JSON.parse(JSON.stringify(a[f])); return d; }
const hash = (d) => crypto.createHash("sha256").update(stabil(d)).digest("hex").slice(0, 16);

function createDna(d) {
  // d: { datei(tid, n), liesJson, schreibJson, audit, jetzt }
  const jetzt = d.jetzt || (() => Date.now());
  const datei = (tid, aid) => { if (!/^ag[0-9a-f]{12}$/.test(String(aid))) throw Object.assign(new Error("Ungueltiger Agent"), { code: 400 }); const o = d.datei(tid, "dna"); fs.mkdirSync(o, { recursive: true }); return path.join(o, aid + ".json"); };
  const laden = (tid, aid) => { const x = d.liesJson(datei(tid, aid), null); return x && Array.isArray(x.versionen) ? x : { versionen: [] }; };

  /** Nach jedem Speichern: neue Version, falls sich die DNA geaendert hat. Liefert die aktuelle Versionsnummer. */
  function festhalten(tid, a, akteur, grund) {
    const x = laden(tid, a.id), dna = auszug(a), h = hash(dna);
    const letzte = x.versionen[x.versionen.length - 1];
    if (letzte && letzte.hash === h) return letzte.v;
    const v = (letzte ? letzte.v : 0) + 1;
    const geaendert = letzte ? FELDER.filter((f) => stabil(letzte.dna[f]) !== stabil(dna[f])) : FELDER.slice();
    x.versionen.push({ v, t: iso(jetzt()), von: kurz(akteur, 80), grund: kurz(grund || (letzte ? "Geaendert: " + geaendert.map((f) => FELD_TEXT[f]).join(", ") : "Erstellt"), 300), geaendert, hash: h, dna });
    if (x.versionen.length > MAX_VERSIONEN) x.versionen = [x.versionen[0]].concat(x.versionen.slice(-(MAX_VERSIONEN - 1)));   // erste Version bleibt immer
    d.schreibJson(datei(tid, a.id), x);
    return v;
  }
  function aktuelle(tid, aid) { const x = laden(tid, aid); const l = x.versionen[x.versionen.length - 1]; return l ? l.v : 0; }
  function version(tid, aid, v) { const e = laden(tid, aid).versionen.find((y) => y.v === Number(v)); if (!e) throw Object.assign(new Error("DNA-Version " + v + " nicht gefunden"), { code: 404 }); return e; }

  /** Bilanz pro Version aus den echten Auftraegen (laufKurz mit Feld dna) */
  function bilanz(laeufe, aid) {
    const b = {};
    for (const l of laeufe) {
      if (l.agentId !== aid || !l.dna || !["fertig", "fehler"].includes(l.status)) continue;
      const x = b[l.dna] = b[l.dna] || { auftraege: 0, erfolgreich: 0, fehler: 0, schritte: 0 };
      x.auftraege++; if (l.status === "fertig") x.erfolgreich++; else x.fehler++; x.schritte += l.schritte || 0;
    }
    for (const x of Object.values(b)) { x.erfolgsquote = x.auftraege ? Math.round((x.erfolgreich / x.auftraege) * 100) : null; x.schritteSchnitt = x.auftraege ? Math.round((x.schritte / x.auftraege) * 10) / 10 : null; delete x.schritte; }
    return b;
  }
  function liste(tid, aid, laeufe) {
    const x = laden(tid, aid), b = bilanz(laeufe || [], aid);
    return { aktuell: x.versionen.length ? x.versionen[x.versionen.length - 1].v : 0,
      versionen: x.versionen.slice().reverse().map((e) => ({ v: e.v, t: e.t, von: e.von, grund: e.grund, geaendert: e.geaendert, hash: e.hash, bilanz: b[e.v] || { auftraege: 0, erfolgreich: 0, fehler: 0, erfolgsquote: null, schritteSchnitt: null },
        faehigkeiten: Object.entries(e.dna.werkzeuge || {}).filter(([, m]) => m !== "aus").map(([k]) => k), autonomie: e.dna.autonomie, modell: e.dna.modell })) };
  }
  /** Feld-fuer-Feld-Vergleich + messbare Bilanz beider Versionen */
  function vergleich(tid, aid, va, vb, laeufe) {
    const A = version(tid, aid, va), B = version(tid, aid, vb), b = bilanz(laeufe || [], aid);
    const unterschiede = [];
    for (const f of FELDER) {
      if (stabil(A.dna[f]) === stabil(B.dna[f])) continue;
      if (f === "werkzeuge") {
        const alle = new Set(Object.keys(A.dna.werkzeuge || {}).concat(Object.keys(B.dna.werkzeuge || {})));
        const det = [...alle].filter((k) => ((A.dna.werkzeuge || {})[k] || "aus") !== ((B.dna.werkzeuge || {})[k] || "aus")).map((k) => ({ werkzeug: k, a: (A.dna.werkzeuge || {})[k] || "aus", b: (B.dna.werkzeuge || {})[k] || "aus" }));
        unterschiede.push({ feld: f, text: FELD_TEXT[f], werkzeuge: det });
      } else unterschiede.push({ feld: f, text: FELD_TEXT[f], a: kurz(typeof A.dna[f] === "string" ? A.dna[f] : JSON.stringify(A.dna[f]), 1500), b: kurz(typeof B.dna[f] === "string" ? B.dna[f] : JSON.stringify(B.dna[f]), 1500) });
    }
    const ba = b[A.v] || null, bb = b[B.v] || null;
    let urteil = "Noch zu wenige abgeschlossene Auftraege fuer einen messbaren Vergleich (mindestens 3 je Version).";
    if (ba && bb && ba.auftraege >= 3 && bb.auftraege >= 3) {
      const diff = bb.erfolgsquote - ba.erfolgsquote;
      urteil = diff > 0 ? "Version " + B.v + " ist messbar besser (+" + diff + " Prozentpunkte Erfolgsquote)." : diff < 0 ? "Version " + B.v + " ist messbar schlechter (" + diff + " Prozentpunkte Erfolgsquote)." : "Gleiche Erfolgsquote; Schritte im Schnitt: v" + A.v + " " + ba.schritteSchnitt + " / v" + B.v + " " + bb.schritteSchnitt + ".";
    }
    return { a: { v: A.v, t: A.t, grund: A.grund, bilanz: ba }, b: { v: B.v, t: B.t, grund: B.grund, bilanz: bb }, unterschiede, urteil };
  }
  function entfernen(tid, aid) { try { fs.unlinkSync(datei(tid, aid)); } catch (e) {} }
  return { festhalten, aktuelle, version, liste, vergleich, bilanz, entfernen, FELDER };
}

module.exports = { createDna, FELDER };
