#!/usr/bin/env node
/* NEMESIS Worker: laeuft auf dem Worker-Server (z.B. Oracle) neben dem OpenHands Agent Server.
   Holt Anfragen selbst bei NEMESIS ab (nur ausgehende Verbindungen, keine offenen Ports),
   leitet nur freigegebene OpenHands-Pfade an den lokalen Agent Server weiter und schickt die Antwort zurueck.
   Umgebung: NEMESIS_URL, NEMESIS_WORKER_SCHLUESSEL, OH_URL (Standard http://127.0.0.1:8000), OH_SESSION_KEY
   Node >= 18, keine Abhaengigkeiten. */
"use strict";
const os = require("os");
const VERSION = "1.0.0";
const NEMESIS = String(process.env.NEMESIS_URL || "").replace(/\/+$/, "");
const SCHLUESSEL = String(process.env.NEMESIS_WORKER_SCHLUESSEL || "");
const OH = String(process.env.OH_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const OH_KEY = String(process.env.OH_SESSION_KEY || "");
const ERLAUBT = [/^\/alive$/, /^\/ready$/, /^\/health$/, /^\/server_info$/, /^\/api\/conversations(\/[A-Za-z0-9_.\/-]*)?(\?[A-Za-z0-9_=&%.-]*)?$/];
const METHODEN = ["GET", "POST", "PATCH", "DELETE"];
const log = (...a) => console.log(new Date().toISOString(), ...a);
if (!/^https?:\/\/[^/]+$/.test(NEMESIS) || !/^nxw_/.test(SCHLUESSEL)) { console.error("NEMESIS_URL oder NEMESIS_WORKER_SCHLUESSEL fehlt/ungueltig"); process.exit(2); }

async function mitZeit(url, opt, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, Object.assign({}, opt, { signal: c.signal, redirect: "manual" })); } finally { clearTimeout(t); }
}
async function bearbeite(a) {
  const antwort = { id: a.id, status: 0, text: "", kopf: {} };
  try {
    if (!METHODEN.includes(a.methode) || typeof a.pfad !== "string" || a.pfad.includes("..") || !ERLAUBT.some((r) => r.test(a.pfad))) throw new Error("Pfad nicht freigegeben");
    const h = { Accept: "application/json" };
    if (a.body !== null && a.body !== undefined) h["Content-Type"] = "application/json";
    if (!a.ohneSchluessel && OH_KEY) h["X-Session-API-Key"] = OH_KEY;
    const r = await mitZeit(OH + a.pfad, { method: a.methode, headers: h, body: a.body !== null && a.body !== undefined ? JSON.stringify(a.body) : undefined }, 120000);
    const buf = Buffer.from(await r.arrayBuffer());
    antwort.status = r.status; antwort.text = buf.subarray(0, 2000000).toString("utf8");
    antwort.kopf = { "content-type": r.headers.get("content-type") || "" };
  } catch (e) { antwort.status = 0; antwort.text = JSON.stringify({ fehler: String(e.message || e).slice(0, 300) }); }
  try { await mitZeit(NEMESIS + "/worker/antwort", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + SCHLUESSEL }, body: JSON.stringify(antwort) }, 30000); }
  catch (e) { log("Antwort nicht zugestellt:", e.message); }
}
let warte = 2000;
async function schleife() {
  for (;;) {
    try {
      const r = await mitZeit(NEMESIS + "/worker/abholen", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + SCHLUESSEL },
        body: JSON.stringify({ version: VERSION, system: os.platform() + " " + os.arch() + " " + Math.round(os.totalmem() / 1073741824) + "GB" }) }, 40000);
      if (r.status === 401) { log("NEMESIS lehnt den Worker-Schluessel ab. In der Zentrale neu verbinden und Installation wiederholen."); await new Promise((ok) => setTimeout(ok, 300000)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      warte = 2000;
      for (const a of (j && j.auftraege) || []) bearbeite(a);
    } catch (e) {
      log("Verbindung zu NEMESIS:", e.message, "- neuer Versuch in", Math.round(warte / 1000), "s");
      await new Promise((ok) => setTimeout(ok, warte)); warte = Math.min(warte * 2, 60000);
    }
  }
}
log("NEMESIS Worker " + VERSION + " verbindet mit " + NEMESIS + ", OpenHands unter " + OH);
schleife();
