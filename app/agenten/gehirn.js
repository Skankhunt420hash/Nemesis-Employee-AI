/* =====================================================================
   GEHIRN (wachsendes Langzeitgedaechtnis pro Agent)  ·  app/agenten/gehirn.js
   Ehrlich: Das KI-Modell wird NICHT trainiert. Das Gehirn ist ein dauerhafter,
   durchsuchbarer Erinnerungsspeicher, aus dem der Agent bei jedem Auftrag die
   passenden Erinnerungen selbst abruft (Verbesserung durch Memory, Ebene 1).
   Arten:
     wissen     : Fakten (vom Agenten gemerkt oder vom Menschen eingetragen)
     erfahrung  : was bei einem Auftrag herauskam
     strategie  : Vorgehen, das zum Erfolg gefuehrt hat
     fehler     : Fehler und wie er geloest wurde (oder woran ein Auftrag scheiterte)
     praeferenz : Vorlieben/Regeln des Inhabers (z.B. aus Feedback)
     projekt    : Erinnerung zu einem bestimmten Projekt
   Lernen:     nach jedem Auftrag automatisch (ohne zusaetzlichen KI-Aufruf) aus dem
               echten Verlauf: Erfolgsweg, geloeste Fehler, Scheitern, Projektstand.
   Verstehen:  Abruf nach Relevanz zum aktuellen Auftrag (Stichwortsuche mit deutscher
               Stammformbildung) + Wichtigkeit + Bestaetigungen + Aktualitaet + Projekt.
   Wachsen:    Doppeltes wird zusammengelegt (Wichtigkeit steigt), Obergrenze mit
               Verdraengung der unwichtigsten Eintraege.
   Sicherheit: Zugangsdaten (Schluessel, Passwoerter, Tokens) werden vor dem Speichern
               geschwaerzt. Export, Bearbeiten, Loeschen ueber die menschliche API.
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ARTEN = ["wissen", "erfahrung", "strategie", "fehler", "praeferenz", "projekt"];
const ART_TEXT = { wissen: "Wissen", erfahrung: "Erfahrungen", strategie: "Bewaehrte Vorgehensweisen", fehler: "Fehler und Loesungen", praeferenz: "Vorlieben des Inhabers", projekt: "Projektwissen" };
const MAX_EINTRAEGE = 3000, MAX_TEXT = 1200;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = (t) => new Date(t == null ? Date.now() : t).toISOString();

const norm = (t) => String(t).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[éèê]/g, "e").replace(/[àâ]/g, "a");
const STOPP = new Set(["was", "wie", "wer", "wo", "ein", "eine", "einen", "einer", "der", "die", "das", "und", "oder", "ist", "sind", "fuer", "mit", "von", "den", "dem", "des", "ich", "sie", "wir", "ihr", "auch", "bei", "zum", "zur", "kann", "man", "haben", "nicht", "auf", "aus", "als", "the", "and", "for", "bitte", "danach", "dann"]);
const stamm = (w) => { w = w.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); for (const e of ["ungen", "ung", "en", "er", "es", "e", "n", "s", "t"]) if (w.endsWith(e) && w.length - e.length >= 4) return w.slice(0, -e.length); return w; };
const passt = (t, w) => t === w || (Math.min(t.length, w.length) >= 5 && Math.abs(t.length - w.length) <= 2 && (w.startsWith(t) || t.startsWith(w)));
const woerter = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOPP.has(w)).map(stamm);

/** Zugangsdaten schwaerzen (nie unverschluesselt im Gedaechtnis) */
function schwaerzen(t) {
  return String(t)
    .replace(/\b(sk-ant-|sk-or-|sk-proj-|sk-|gsk_|nvapi-|xox[abp]-|ghp_|github_pat_|glpat-|AKIA|AIza|rk_live_|sk_live_|sk_test_|whsec_|nxm_)[A-Za-z0-9_\-]{8,}/g, "[geschwaerzt]")
    .replace(/\b(passwor[dt]|password|kennwort|pw|token|api[_-]?key|secret|geheimnis|schluessel)\s*[:=]\s*\S+/gi, (m, k) => k + ": [geschwaerzt]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "[geschwaerzt]")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[geschwaerzt]");
}

function aehnlich(a, b) {
  const x = new Set(woerter(a)), y = new Set(woerter(b)); if (!x.size || !y.size) return norm(a).trim() === norm(b).trim();
  let s = 0; for (const w of x) if (y.has(w)) s++;
  return s / Math.max(x.size, y.size) >= 0.8;
}

function createGehirn(d) {
  // d: { datei(tid, n), liesJson, schreibJson, audit, altesGedaechtnis(tid, aid) -> [{t,text,lauf}], jetzt }
  const jetzt = d.jetzt || (() => Date.now());
  const datei = (tid, aid) => { if (!/^ag[0-9a-f]{12}$/.test(String(aid))) throw Object.assign(new Error("Ungueltiger Agent"), { code: 400 }); const o = d.datei(tid, "gehirn"); fs.mkdirSync(o, { recursive: true }); return path.join(o, aid + ".json"); };

  function laden(tid, aid) {
    const f = datei(tid, aid);
    let g = d.liesJson(f, null);
    if (!g) {   // Uebernahme des bisherigen Gedaechtnisses (gedaechtnis_merken, Erkenntnisse)
      g = { version: 1, eintraege: [], gelernt: 0 };
      const alt = (d.altesGedaechtnis && d.altesGedaechtnis(tid, aid)) || [];
      for (const x of alt) if (x && x.text) g.eintraege.push(neu({ art: /^Erkenntnis:/i.test(x.text) ? "erfahrung" : "wissen", text: x.text, quelle: x.lauf ? "lauf:" + x.lauf : "uebernommen" }, x.t ? Date.parse(x.t) : jetzt()));
      if (g.eintraege.length) d.schreibJson(f, g);
    }
    g.eintraege = Array.isArray(g.eintraege) ? g.eintraege : [];
    return g;
  }
  const speichern = (tid, aid, g) => d.schreibJson(datei(tid, aid), g);
  function neu(x, t) {
    const z = t || jetzt();
    return { id: "g" + crypto.randomBytes(6).toString("hex"), art: ARTEN.includes(x.art) ? x.art : "wissen", text: kurz(schwaerzen(String(x.text || "").trim()), MAX_TEXT),
      projekt: x.projekt ? kurz(x.projekt, 60) : "", quelle: kurz(x.quelle || "", 80), wichtigkeit: Math.max(1, Math.min(10, Number(x.wichtigkeit) || 3)),
      bestaetigt: 1, genutzt: 0, erstellt: iso(z), zuletzt: iso(z) };
  }
  function punkte(e, n) {     // fuer Verdraengung: unwichtig, alt, nie genutzt -> zuerst weg
    const alterTage = (n - Date.parse(e.zuletzt || e.erstellt)) / 86400000;
    return e.wichtigkeit * 2 + Math.min(e.bestaetigt, 10) + Math.min(e.genutzt, 20) * 0.5 - alterTage * 0.05 + (e.art === "praeferenz" ? 6 : 0);
  }

  /** Neue Erinnerung; Doppeltes wird zusammengelegt (staerkt die Erinnerung) */
  function merken(tid, aid, x, akteur) {
    const text = String((x && x.text) || "").trim(); if (text.length < 3) throw Object.assign(new Error("Text fehlt"), { code: 400 });
    const g = laden(tid, aid), n = jetzt();
    const e0 = neu(x, n);
    const da = g.eintraege.find((e) => e.art === e0.art && (e.projekt || "") === (e0.projekt || "") && aehnlich(e.text, e0.text));
    let e;
    if (da) { da.bestaetigt = (da.bestaetigt || 1) + 1; da.wichtigkeit = Math.min(10, Math.max(da.wichtigkeit, e0.wichtigkeit) + (da.bestaetigt % 3 === 0 ? 1 : 0)); da.zuletzt = iso(n); if (e0.text.length > da.text.length) da.text = e0.text; e = da; }
    else { g.eintraege.push(e0); e = e0; }
    if (g.eintraege.length > MAX_EINTRAEGE) g.eintraege = g.eintraege.sort((a, b) => punkte(b, n) - punkte(a, n)).slice(0, MAX_EINTRAEGE);
    speichern(tid, aid, g);
    if (akteur && !/^agent:|^system/.test(akteur)) d.audit(tid, akteur, "gehirn.eintrag", { agent: aid, art: e.art, id: e.id });
    return { eintrag: e, zusammengelegt: !!da };
  }

  /** Verstehen: passende Erinnerungen zum aktuellen Auftrag */
  function abrufen(tid, aid, frage, o) {
    o = o || {}; const n = jetzt(), anzahl = o.n || 10;
    const g = laden(tid, aid); if (!g.eintraege.length) return [];
    const q = [...new Set(woerter(frage || ""))];
    const alle = g.eintraege.map((e) => ({ e, w: woerter(e.text + " " + (e.projekt || "")) }));
    const N = alle.length, avg = alle.reduce((s, x) => s + x.w.length, 0) / N || 1;
    const df = {}; for (const t of q) df[t] = alle.filter((x) => x.w.some((w) => passt(t, w))).length;
    const bewertet = alle.map((x) => {
      let s = 0;
      for (const t of q) { const tf = x.w.filter((w) => passt(t, w)).length; if (!tf) continue; const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5)); s += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * x.w.length / avg)); }
      const relevant = s > 0;
      const alterTage = (n - Date.parse(x.e.zuletzt || x.e.erstellt)) / 86400000;
      s += x.e.wichtigkeit * 0.15 + Math.log(1 + (x.e.bestaetigt || 1)) * 0.3 + Math.max(0, 1 - alterTage / 60) * 0.3;
      if (o.projekt && x.e.projekt === o.projekt) s += 2;
      if (x.e.art === "praeferenz") s += 1.5;            // Regeln des Inhabers gelten immer
      return { e: x.e, s, relevant: relevant || x.e.art === "praeferenz" || (o.projekt && x.e.projekt === o.projekt) };
    }).filter((r) => r.relevant || !q.length).sort((a, b) => b.s - a.s).slice(0, anzahl);
    if (o.merkeNutzung !== false && bewertet.length) {
      const ids = new Set(bewertet.map((r) => r.e.id));
      for (const e of g.eintraege) if (ids.has(e.id)) { e.genutzt = (e.genutzt || 0) + 1; e.zuletztGenutzt = iso(n); }
      speichern(tid, aid, g);
    }
    return bewertet.map((r) => r.e);
  }

  /** Text fuer die Systemanweisung, nach Art gruppiert */
  function fuerPrompt(tid, aid, frage, o) {
    const l = abrufen(tid, aid, frage, Object.assign({ n: 12 }, o || {}));
    if (!l.length) return "";
    const g = {}; for (const e of l) (g[e.art] = g[e.art] || []).push(e);
    return "DEIN GEHIRN (deine eigenen Erinnerungen, die zu diesem Auftrag passen; nutze sie, wiederhole keine bekannten Fehler):\n" +
      ARTEN.filter((a) => g[a]).map((a) => ART_TEXT[a] + ":\n" + g[a].map((e) => "- " + (e.projekt ? "[" + e.projekt + "] " : "") + e.text).join("\n")).join("\n");
  }

  /** Lernen aus dem echten Verlauf eines beendeten Auftrags (kein zusaetzlicher KI-Aufruf) */
  function lernenAusLauf(tid, aid, l) {
    if (!l || !["fertig", "fehler"].includes(l.status)) return [];
    const v = Array.isArray(l.verlauf) ? l.verlauf : [], gelernt = [], ziel = kurz(String(l.ziel || "").split("\n")[0], 160);
    const m = (x) => { try { gelernt.push(merken(tid, aid, Object.assign({ quelle: "lauf:" + l.id, projekt: l.projekt || "" }, x), "system").eintrag); } catch (e) {} };
    // Geloeste Fehler: Werkzeug schlug fehl, spaeter klappte dasselbe Werkzeug
    for (let i = 0; i < v.length; i++) {
      const s = v[i]; if (!s || s.ok || !s.werkzeug || ["abschlusspruefung", "selbstpruefung", "frage"].includes(s.werkzeug)) continue;
      const loesung = v.slice(i + 1, i + 6).find((y) => y && y.ok && y.werkzeug === s.werkzeug);
      if (loesung) m({ art: "fehler", wichtigkeit: 5, text: "Fehler bei " + s.werkzeug + ": " + kurz(s.kurz || s.beobachtung, 220) + " -> geloest beim naechsten Versuch" + (loesung.args ? " (" + kurz(JSON.stringify(argsKurz(loesung.args)), 200) + ")" : "") + "." });
    }
    if (l.status === "fertig") {
      const wege = v.filter((s) => s && s.ok && s.werkzeug && !["frage"].includes(s.werkzeug)).map((s) => s.werkzeug);
      const folge = wege.filter((w, i) => w !== wege[i - 1]).slice(0, 14);
      if (folge.length) m({ art: "strategie", wichtigkeit: 4, text: "Erfolgreich bei \"" + ziel + "\": " + folge.join(" -> ") + " (" + ((l.zaehler && l.zaehler.schritte) || v.length) + " Schritte)." });
      if (l.ergebnis) m({ art: l.projekt ? "projekt" : "erfahrung", wichtigkeit: 3, text: "Ergebnis zu \"" + ziel + "\": " + kurz(String(l.ergebnis).replace(/\s+/g, " "), 400) });
    } else if (l.fehler && !/Modell|Gestoppt|NOTAUS|Limit|Kontingent|Zeitlimit|Mandant/i.test(l.fehler)) {
      // Infrastruktur-Probleme sind keine Lektion des Agenten
      m({ art: "fehler", wichtigkeit: 5, text: "Gescheitert bei \"" + ziel + "\": " + kurz(l.fehler, 300) + ". Naechstes Mal anders vorgehen." });
    }
    if (gelernt.length) { const g = laden(tid, aid); g.gelernt = (g.gelernt || 0) + gelernt.length; speichern(tid, aid, g); }
    return gelernt;
  }
  const argsKurz = (a) => { const r = {}; for (const [k, x] of Object.entries(a || {})) r[k] = typeof x === "string" && x.length > 60 ? x.slice(0, 60) + "…" : x; return r; };

  function liste(tid, aid, o) {
    o = o || {}; const g = laden(tid, aid);
    let l = g.eintraege.slice();
    if (o.art && ARTEN.includes(o.art)) l = l.filter((e) => e.art === o.art);
    if (o.q) { const q = woerter(o.q); l = l.filter((e) => { const w = woerter(e.text + " " + e.projekt); return q.every((t) => w.some((x) => passt(t, x))); }); }
    l.sort((a, b) => Date.parse(b.zuletzt) - Date.parse(a.zuletzt));
    return { eintraege: l.slice(0, o.max || 300), statistik: statistik(tid, aid, g) };
  }
  function statistik(tid, aid, g) {
    g = g || laden(tid, aid);
    const proArt = {}; for (const a of ARTEN) proArt[a] = 0; for (const e of g.eintraege) proArt[e.art] = (proArt[e.art] || 0) + 1;
    const woche = jetzt() - 7 * 86400000;
    return { gesamt: g.eintraege.length, proArt, gelerntAutomatisch: g.gelernt || 0, neuDieseWoche: g.eintraege.filter((e) => Date.parse(e.erstellt) >= woche).length, max: MAX_EINTRAEGE };
  }
  function aendern(tid, aid, id, b, akteur) {
    const g = laden(tid, aid); const e = g.eintraege.find((x) => x.id === id); if (!e) throw Object.assign(new Error("Eintrag nicht gefunden"), { code: 404 });
    if (b.text != null) { const t = String(b.text).trim(); if (t.length < 3) throw Object.assign(new Error("Text fehlt"), { code: 400 }); e.text = kurz(schwaerzen(t), MAX_TEXT); }
    if (b.art && ARTEN.includes(b.art)) e.art = b.art;
    if (b.wichtigkeit != null) e.wichtigkeit = Math.max(1, Math.min(10, Number(b.wichtigkeit) || 1));
    if (b.projekt != null) e.projekt = kurz(b.projekt, 60);
    e.zuletzt = iso(jetzt()); speichern(tid, aid, g);
    d.audit(tid, akteur, "gehirn.geaendert", { agent: aid, id });
    return { eintrag: e };
  }
  function loeschen(tid, aid, id, akteur) {
    const g = laden(tid, aid); const vor = g.eintraege.length;
    g.eintraege = id === "alle" ? [] : g.eintraege.filter((x) => x.id !== id);
    if (g.eintraege.length === vor && id !== "alle") throw Object.assign(new Error("Eintrag nicht gefunden"), { code: 404 });
    speichern(tid, aid, g); d.audit(tid, akteur, id === "alle" ? "gehirn.geleert" : "gehirn.geloescht", { agent: aid, id, anzahl: vor - g.eintraege.length });
    return { ok: true, geloescht: vor - g.eintraege.length };
  }
  function exportieren(tid, aid) { const g = laden(tid, aid); return { agent: aid, exportiert: iso(jetzt()), version: g.version || 1, eintraege: g.eintraege, statistik: statistik(tid, aid, g) }; }
  function entfernen(tid, aid) { try { fs.unlinkSync(datei(tid, aid)); } catch (e) {} }

  return { merken, abrufen, fuerPrompt, lernenAusLauf, liste, statistik, aendern, loeschen, exportieren, entfernen, ARTEN, ART_TEXT };
}

module.exports = { createGehirn, schwaerzen, ARTEN };
