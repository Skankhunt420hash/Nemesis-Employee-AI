/* =====================================================================
   FIRMENWISSEN (Agent Factory)  ·  app/agenten/firmenwissen.js
   Wissensdatenbank pro Mandant (Unternehmen): Texte/Markdown/HTML, Webseiten, PDF (Text), FAQ.
   Alles wird in Abschnitte zerlegt und per Stichwortsuche (BM25-aehnlich, mit Umlaut-Normalisierung)
   gefunden. Jeder Treffer nennt seine Quelle.
   Mandantentrennung: Ablage unter mandanten/<tid>/firmenwissen/, Suche nur im eigenen Mandanten.
   Inhalte von aussen sind DATEN (das Werkzeug markiert sie als Fremdinhalt).
   ===================================================================== */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const MAX_DOKS = 500, MAX_TEXT = 2 * 1024 * 1024, ABSCHNITT = 900;
const kurz = (s, n) => String(s == null ? "" : s).slice(0, n);
const iso = () => new Date().toISOString();

/** HTML -> lesbarer Text */
function ausHtml(h) {
  return String(h).replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n\s*\n+/g, "\n\n").trim();
}

/** PDF-Textextraktion ohne Abhaengigkeiten: Text-PDFs (auch aus Browsern/Office) mit Flate-Streams,
    literalen und Hex-Strings, ToUnicode-Tabellen pro Schrift. Keine gescannten PDFs (OCR nicht verfuegbar). */
function ausPdf(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.slice(0, 5).toString("latin1") !== "%PDF-") throw new Error("Keine PDF-Datei");
  const s = b.toString("latin1");
  // 1) Objekte und ihre (entpackten) Streams
  const obj = {}; const reo = /(\d+)\s+0\s+obj\b/g; let m;
  const pos = []; while ((m = reo.exec(s))) pos.push({ n: +m[1], i: m.index + m[0].length });
  for (let k = 0; k < pos.length; k++) {
    const ende = s.indexOf("endobj", pos[k].i); const roh = s.slice(pos[k].i, ende < 0 ? undefined : ende);
    const si = roh.search(/stream\r?\n/); let dict = roh, daten = null;
    if (si >= 0) {
      dict = roh.slice(0, si); const st = pos[k].i + si + roh.slice(si).match(/stream\r?\n/)[0].length;
      const se = s.indexOf("endstream", st); let r = b.slice(st, se < 0 ? st : se);
      if (/\/FlateDecode/.test(dict)) { try { r = zlib.inflateSync(r); } catch (e) { try { r = zlib.inflateRawSync(r.slice(2)); } catch (e2) { r = null; } } }
      else if (/\/Filter/.test(dict)) r = null;
      daten = r;
    }
    obj[pos[k].n] = { dict, daten };
  }
  // 2) ToUnicode-Tabellen pro Schrift-Objekt, Schriftnamen -> Objekt
  const hexStr = (h) => { let o = ""; for (let i = 0; i + 3 < h.length + 1; i += 4) o += String.fromCharCode(parseInt(h.substr(i, 4).padEnd(4, "0"), 16)); return o; };
  const cmapLesen = (t) => {
    const map = {}; let bytes = 1; let mm;
    const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(t); if (cs) bytes = cs[1].length / 2;
    const bc = /beginbfchar([\s\S]*?)endbfchar/g;
    while ((mm = bc.exec(t))) { const r = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g; let x; while ((x = r.exec(mm[1]))) map[parseInt(x[1], 16)] = hexStr(x[2]); }
    const br = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((mm = br.exec(t))) {
      const r = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g; let x;
      while ((x = r.exec(mm[1]))) {
        const a = parseInt(x[1], 16), z = parseInt(x[2], 16);
        if (x[4]) { const basis = parseInt(x[4], 16); for (let c = a; c <= z && c - a < 5000; c++) map[c] = String.fromCodePoint(basis + (c - a)); }
        else { const l = (x[5].match(/<([0-9a-fA-F]+)>/g) || []).map((h) => hexStr(h.slice(1, -1))); for (let c = a; c <= z && c - a < l.length; c++) map[c] = l[c - a]; }
      }
    }
    return { map, bytes };
  };
  const schrift = {};   // Objektnummer -> cmap
  for (const [n, o] of Object.entries(obj)) { const tu = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(o.dict); if (tu && obj[tu[1]] && obj[tu[1]].daten) schrift[n] = cmapLesen(obj[tu[1]].daten.toString("latin1")); }
  const namen = {};     // /F1 -> Objektnummer (aus allen /Font-Ressourcen)
  for (const o of Object.values(obj)) { const fr = /\/Font\s*<<([^>]*)>>/.exec(o.dict); if (fr) { const r = /\/([^\s/]+)\s+(\d+)\s+0\s+R/g; let x; while ((x = r.exec(fr[1]))) namen[x[1]] = x[2]; } }
  // 3) Inhalts-Streams lesen
  const lit = (x) => x.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) => ({ n: "\n", r: "", t: "\t", b: "", f: "", "(": "(", ")": ")", "\\": "\\" }[c] != null ? { n: "\n", r: "", t: "\t", b: "", f: "", "(": "(", ")": ")", "\\": "\\" }[c] : String.fromCharCode(parseInt(c, 8))));
  const dekodiere = (bytesStr, cm) => {
    if (!cm) return bytesStr;
    let o = ""; for (let i = 0; i < bytesStr.length; i += cm.bytes) { let c = 0; for (let k = 0; k < cm.bytes; k++) c = c * 256 + (bytesStr.charCodeAt(i + k) || 0); o += cm.map[c] != null ? cm.map[c] : ""; }
    return o;
  };
  const hexBytes = (h) => { h = h.replace(/\s+/g, ""); if (h.length % 2) h += "0"; let o = ""; for (let i = 0; i < h.length; i += 2) o += String.fromCharCode(parseInt(h.substr(i, 2), 16)); return o; };
  const teile = [];
  for (const o of Object.values(obj)) {
    if (!o.daten) continue; const t = o.daten.toString("latin1");
    if (!/\b(Tj|TJ)\b/.test(t) || /begincmap/.test(t)) continue;
    const zeilen = []; let z = "", cm = null, x;
    const op = /\/([^\s/]+)\s+[\d.]+\s+Tf|\[((?:\\.|[^\]])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj|<([0-9a-fA-F\s]*)>\s*Tj|(-?[\d.]+)\s+(-?[\d.]+)\s+T[dD]\b|(T\*|ET|')/g;
    while ((x = op.exec(t))) {
      if (x[1] != null) { cm = schrift[namen[x[1]]] || null; continue; }
      if (x[2] != null) { const r = /\(((?:\\.|[^\\)])*)\)|<([0-9a-fA-F\s]*)>|(-?[\d.]+)/g; let y; while ((y = r.exec(x[2]))) { if (y[1] != null) z += dekodiere(lit(y[1]), cm); else if (y[2] != null) z += dekodiere(hexBytes(y[2]), cm); else if (+y[3] < -200) z += " "; } }
      else if (x[3] != null) z += dekodiere(lit(x[3]), cm);
      else if (x[4] != null) z += dekodiere(hexBytes(x[4]), cm);
      else if (x[6] != null) { if (Math.abs(+x[6]) > 0.01) { if (z.trim()) zeilen.push(z); z = ""; } }   // nur ein Sprung nach unten ist eine neue Zeile
      else { if (z.trim()) zeilen.push(z); z = ""; }
    }
    if (z.trim()) zeilen.push(z);
    if (zeilen.length) teile.push(zeilen.join("\n"));
  }
  const text = teile.join("\n\n").replace(/[^\S\n]+/g, " ").trim();
  if (!text) throw new Error("Kein Text in der PDF gefunden (gescannte PDFs brauchen Texterkennung, die hier nicht verfuegbar ist)");
  return text;
}

const norm = (t) => String(t).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[éèê]/g, "e").replace(/[àâ]/g, "a");
// Einfacher deutscher Wortstamm: Umlaute angleichen, eine haeufige Endung abschneiden (Parkplaetze = Parkplatz, Termine = Termin)
const STOPP = new Set(["was", "wie", "wer", "wo", "ein", "eine", "einen", "der", "die", "das", "und", "oder", "ist", "sind", "fuer", "mit", "von", "den", "dem", "des", "ich", "sie", "wir", "ihr", "auch", "bei", "zum", "zur", "kann", "man", "habt", "haben", "the", "and", "for"]);
const stamm = (w) => { w = w.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); for (const e of ["ungen", "ung", "en", "er", "es", "e", "n", "s", "t"]) if (w.endsWith(e) && w.length - e.length >= 4) return w.slice(0, -e.length); return w; };
const passt = (t, w) => t === w || (Math.min(t.length, w.length) >= 5 && Math.abs(t.length - w.length) <= 2 && (w.startsWith(t) || t.startsWith(w)));
const woerter = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOPP.has(w)).map(stamm);

function abschnitte(text) {
  const out = []; let akt = "";
  for (const absatz of String(text).split(/\n\s*\n/)) {
    if ((akt + "\n\n" + absatz).length > ABSCHNITT && akt) { out.push(akt.trim()); akt = ""; }
    if (absatz.length > ABSCHNITT * 1.5) { for (let i = 0; i < absatz.length; i += ABSCHNITT) out.push(absatz.slice(i, i + ABSCHNITT).trim()); continue; }
    akt += (akt ? "\n\n" : "") + absatz;
  }
  if (akt.trim()) out.push(akt.trim());
  return out.filter(Boolean);
}

function createFirmenwissen(d) {
  // d: { datei(tid,n), liesJson, schreibJson, audit, webLesen(url) }
  const ordner = (tid) => { const p = d.datei(tid, "firmenwissen"); fs.mkdirSync(p, { recursive: true }); return p; };
  const index = (tid) => d.liesJson(path.join(ordner(tid), "index.json"), []);
  const indexSpeichern = (tid, l) => d.schreibJson(path.join(ordner(tid), "index.json"), l);
  const dokDatei = (tid, id) => { if (!/^d[0-9a-f]{12}$/.test(id)) throw Object.assign(new Error("Ungueltiges Dokument"), { code: 400 }); return path.join(ordner(tid), id + ".json"); };

  function speichern(tid, { titel, typ, quelle, text }, akteur) {
    text = String(text || "").replace(/\r/g, "").trim();
    if (text.length < 10) throw Object.assign(new Error("Zu wenig Text"), { code: 400 });
    if (text.length > MAX_TEXT) throw Object.assign(new Error("Text zu gross (max. 2 MB)"), { code: 413 });
    const l = index(tid); if (l.length >= MAX_DOKS) throw Object.assign(new Error("Zu viele Dokumente (max. " + MAX_DOKS + ")"), { code: 429 });
    const id = "d" + crypto.randomBytes(6).toString("hex");
    const ab = abschnitte(text);
    d.schreibJson(dokDatei(tid, id), { id, titel, typ, quelle, text, abschnitte: ab });
    l.push({ id, titel: kurz(titel, 160), typ, quelle: kurz(quelle, 300), zeichen: text.length, abschnitte: ab.length, erstellt: iso(), von: akteur });
    indexSpeichern(tid, l);
    d.audit(tid, akteur, "firmenwissen.import", { id, typ, titel: kurz(titel, 100), quelle: kurz(quelle, 200), zeichen: text.length });
    return l[l.length - 1];
  }

  /** Import: { titel, text } | { titel, html } | { url } | { titel, pdfBase64 } | { faq: [{frage, antwort}] } */
  async function importieren(tid, b, akteur) {
    b = b || {};
    if (b.url) {
      const r = await d.webLesen(String(b.url));
      if (r.status >= 400) throw Object.assign(new Error("Webseite antwortet mit HTTP " + r.status), { code: 400 });
      const text = r.text || ausHtml(r.html || "");
      return speichern(tid, { titel: kurz(b.titel || r.titel || b.url, 160), typ: "web", quelle: String(b.url), text }, akteur);
    }
    if (b.pdfBase64) return speichern(tid, { titel: kurz(b.titel || "PDF-Dokument", 160), typ: "pdf", quelle: kurz(b.dateiname || "pdf", 200), text: ausPdf(Buffer.from(String(b.pdfBase64), "base64")) }, akteur);
    if (Array.isArray(b.faq)) {
      const f = b.faq.filter((x) => x && x.frage && x.antwort).slice(0, 500);
      if (!f.length) throw Object.assign(new Error("FAQ leer"), { code: 400 });
      return speichern(tid, { titel: kurz(b.titel || "FAQ", 160), typ: "faq", quelle: "FAQ", text: f.map((x) => "Frage: " + kurz(x.frage, 500) + "\nAntwort: " + kurz(x.antwort, 4000)).join("\n\n") }, akteur);
    }
    if (b.html) return speichern(tid, { titel: kurz(b.titel || "Dokument", 160), typ: "dokument", quelle: kurz(b.dateiname || "html", 200), text: ausHtml(b.html) }, akteur);
    return speichern(tid, { titel: kurz(b.titel || "Notiz", 160), typ: b.typ === "richtlinie" ? "richtlinie" : "dokument", quelle: kurz(b.dateiname || "Eingabe", 200), text: b.text }, akteur);
  }

  /** Stichwortsuche (BM25-aehnlich) ueber alle Abschnitte des Mandanten */
  function suchen(tid, frage, n) {
    const q = [...new Set(woerter(frage))]; if (!q.length) return [];
    const alle = [];
    for (const e of index(tid)) { const dok = d.liesJson(dokDatei(tid, e.id), null); if (!dok) continue; dok.abschnitte.forEach((a, i) => alle.push({ dok: e, i, text: a, w: woerter(a + " " + e.titel) })); }
    if (!alle.length) return [];
    const N = alle.length, avg = alle.reduce((s, x) => s + x.w.length, 0) / N;
    const df = {}; for (const t of q) df[t] = alle.filter((x) => x.w.some((w) => passt(t, w))).length;
    return alle.map((x) => {
      let s = 0;
      for (const t of q) {
        const tf = x.w.filter((w) => passt(t, w)).length; if (!tf) continue;
        const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
        s += idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * x.w.length / avg));
      }
      return { s, x };
    }).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, n || 5)
      .map((r) => ({ quelle: r.x.dok.titel, typ: r.x.dok.typ, herkunft: r.x.dok.quelle, abschnitt: r.x.i + 1, text: r.x.text, relevanz: Math.round(r.s * 100) / 100 }));
  }
  function liste(tid) { return index(tid); }
  function lesen(tid, id) { const x = d.liesJson(dokDatei(tid, id), null); if (!x) throw Object.assign(new Error("Dokument nicht gefunden"), { code: 404 }); return x; }
  function loeschen(tid, id, akteur) {
    const l = index(tid); const e = l.find((x) => x.id === id); if (!e) throw Object.assign(new Error("Dokument nicht gefunden"), { code: 404 });
    try { fs.unlinkSync(dokDatei(tid, id)); } catch (er) {}
    indexSpeichern(tid, l.filter((x) => x.id !== id)); d.audit(tid, akteur, "firmenwissen.geloescht", { id, titel: e.titel }); return { ok: true };
  }
  return { importieren, suchen, liste, lesen, loeschen };
}

module.exports = { createFirmenwissen, ausHtml, ausPdf, abschnitte };
