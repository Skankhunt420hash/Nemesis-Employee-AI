/* =====================================================================
   AGENT-LINK + LADEN  ·  app/agenten/agentlink.js
   - agentSeite(): Handy-App fuer EINEN Agenten auf dem Server (/zentrale/a/<token>/).
     Der Agent arbeitet mit der normalen Engine (Rechte, Freigaben, Limits, Sandbox),
     in seinem eigenen Projektordner. Kein Code des Agenten laeuft im Server-Prozess.
   - ladenSeite(): oeffentliche Verkaufsseite (/zentrale/laden/<mandant>), nur wenn der
     Betreiber den Laden ausdruecklich geoeffnet hat. Bezahlt wird ueber den eigenen
     Kauf-Link des Verkaeufers (z.B. Stripe Payment Link); NEMESIS kassiert nichts.
   ===================================================================== */
"use strict";

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const WZ_TEXT = {
  web_lesen: "Webseiten lesen", web_suche: "Im Web suchen", datei_schreiben: "Dateien erstellen", datei_lesen: "Dateien lesen", dokument_erstellen: "Dokumente schreiben",
  terminal: "Terminal", befehl: "Terminal", tests_ausfuehren: "Tests ausführen", build_ausfuehren: "Apps bauen", delegieren: "Arbeit ans Team geben", projekt_starten: "Projekte leiten",
  gedaechtnis_merken: "Gedächtnis", gehirn_fragen: "Gedächtnis", idee_speichern: "Geschäftsideen bewerten", aufgabe_anlegen: "Aufgaben planen", antwort_entwerfen: "E-Mails entwerfen",
};

function agentSeite() {
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#06060B"><meta name="robots" content="noindex"><meta name="apple-mobile-web-app-capable" content="yes"><title>Agent</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#06060B;color:#EDEDF5;font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
header{position:sticky;top:0;z-index:5;background:#06060Bee;backdrop-filter:blur(8px);border-bottom:1px solid #22223a;padding:12px 14px;display:flex;gap:12px;align-items:center}
.av{width:46px;height:46px;border-radius:50%;background:linear-gradient(135deg,#FF2D78,#22D3EE);display:grid;place-items:center;font-weight:800;font-size:20px;color:#06060B;flex:none}
h1{font-size:19px;margin:0}.mut{color:#9a9ab5;font-size:14px}.klein{font-size:13px}
nav{display:flex;gap:6px;padding:8px 10px;overflow-x:auto;border-bottom:1px solid #1a1a2c}nav button{flex:none;background:#12121f;color:#cfcfe6;border:1px solid #26263d;border-radius:20px;padding:8px 14px;font-size:15px}
nav button.an{background:#FF2D78;color:#fff;border-color:#FF2D78}
main{max-width:860px;margin:0 auto;padding:12px 12px 150px}
.k{background:#10101c;border:1px solid #23233a;border-radius:14px;padding:12px 14px;margin:10px 0;overflow-wrap:anywhere}
.st{display:inline-block;font-size:13px;padding:2px 8px;border-radius:10px;background:#1d1d30}
.frage{background:#1d1806;border:2px solid #f5c84b;border-radius:16px;padding:14px;margin:10px 0}
.frage pre{white-space:pre-wrap;background:#0a0a12;border-radius:10px;padding:10px;font-size:14px;max-height:200px;overflow:auto}
button.gr{background:#3ddc97;color:#06210f;border:0;border-radius:12px;padding:12px 18px;font-size:17px;font-weight:700}
button.rt{background:#12121f;color:#eee;border:1px solid #333;border-radius:12px;padding:12px 18px;font-size:17px}
.unten{position:fixed;left:0;right:0;bottom:0;background:#06060Bf2;border-top:1px solid #22223a;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
.in{display:flex;gap:8px;max-width:860px;margin:0 auto}textarea{flex:1;min-width:0;background:#10101c;color:#fff;border:1px solid #2a2a44;border-radius:12px;padding:10px;font:inherit;resize:none;height:52px}
.los{background:#FF2D78;color:#fff;border:0;border-radius:12px;padding:0 18px;font-size:17px;font-weight:700}
.log{font-size:14px;border-left:3px solid #2a2a44;padding:4px 10px;margin:6px 0;white-space:pre-wrap}.log.werkzeug{border-color:#22D3EE;font-family:ui-monospace,monospace;font-size:13px}.log.fertig{border-color:#3ddc97}.log.fehler{border-color:#ff5c5c}
a{color:#22D3EE}iframe{width:100%;height:70vh;border:1px solid #23233a;border-radius:12px;background:#fff}
.dl{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid #1a1a2c}
</style></head><body>
<header><div class="av" id="av">?</div><div><h1 id="nm">…</h1><div class="mut" id="ro"></div></div></header>
<nav><button data-t="chat" class="an">💬 Aufträge</button><button data-t="dateien">📁 Dateien &amp; Vorschau</button><button data-t="info">ℹ Über</button></nav>
<main id="haupt"></main>
<div class="unten" id="unten"><div id="fr" style="max-width:860px;margin:0 auto"></div><div class="in"><textarea id="ein" placeholder="Was soll dein Agent tun?"></textarea><button class="los" id="los">Los</button></div></div>
<script>
"use strict";
const B = location.pathname.replace(/\\/?$/, "/");
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const api = async (p, b) => { const r = await fetch(B + "api/" + p, b ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) } : {}); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Fehler " + r.status); return j; };
const ST = { wartet: "🟢 arbeitet", laeuft: "🟢 arbeitet", wartet_freigabe: "🟡 wartet auf dich", wartet_kontingent: "⏸ Pause (Tagesbudget)", fertig: "✅ fertig", fehler: "⚠️ Fehler", gestoppt: "■ gestoppt", pausiert: "⏸ pausiert" };
let Z = null, tab = "chat", offen = null, dateiAuf = null;
async function lade() {
  try { Z = await api("zustand"); } catch (e) { $("#haupt").innerHTML = '<div class="k">' + esc(e.message) + '</div>'; return; }
  $("#nm").textContent = Z.agent.name; document.title = Z.agent.name; $("#av").textContent = (Z.agent.name[0] || "?").toUpperCase();
  $("#ro").textContent = [Z.agent.rolle, Z.team.length ? "Team: " + Z.team.join(", ") : ""].filter(Boolean).join(" · ");
  frage(); if (tab === "chat") await chat();
}
function frage() {
  const f = Z.freigaben[0];
  $("#fr").innerHTML = !f ? "" : '<div class="frage"><b>✋ ' + esc(f.agent) + (f.art === "frage" ? " fragt:" : " möchte:") + '</b><pre>' + esc(f.art === "frage" ? f.frage : f.werkzeug + "\\n" + JSON.stringify(f.args || {}, null, 1).slice(0, 800)) + '</pre>' +
    (f.art === "frage" ? '<textarea id="antw" placeholder="Deine Antwort" style="width:100%;margin-bottom:8px"></textarea><button class="gr" data-fj="1">Antworten</button>' : '<button class="gr" data-fj="1">Erlauben</button> <button class="rt" data-fj="0">Ablehnen</button>') + '</div>';
}
async function chat() {
  let h = "";
  if (!Z.laeufe.length) h += '<div class="k">Schreib unten, was dein Agent tun soll. Er arbeitet auf dem Server weiter, auch wenn du die Seite schliesst.</div>';
  for (const l of Z.laeufe) {
    h += '<div class="k" data-auf="' + l.id + '"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(l.ziel.slice(0, 140)) + '</b><span class="st">' + esc(ST[l.status] || l.status) + '</span></div>';
    if (offen === l.id) {
      try { const d = await api("lauf/" + l.id); h += d.log.map((x) => '<div class="log ' + esc(x.typ) + '">' + esc(x.typ === "werkzeug" ? "⚙ " + x.werkzeug + " " + (x.args || "") : x.x || "") + '</div>').join(""); if (d.ergebnis) h += '<div class="log fertig">' + esc(d.ergebnis) + '</div>'; } catch (e) { h += '<div class="mut">' + esc(e.message) + '</div>'; }
    } else if (l.ergebnis) h += '<div class="mut klein">' + esc(l.ergebnis.slice(0, 220)) + '</div>';
    h += '</div>';
  }
  $("#haupt").innerHTML = h;
}
async function dateien() {
  const d = await api("dateien");
  let h = '<div class="k"><b>Was dein Agent gebaut hat</b>' + (d.dateien.some((x) => /[.]html?$/.test(x.pfad)) ? '<div style="margin-top:8px"><button class="gr" data-vor="1">▶ App ausprobieren</button></div>' : '') + '</div>';
  if (!d.dateien.length) h += '<div class="k mut">Noch keine Dateien. Gib ihm z.B. den Auftrag „Baue eine kleine Web-App für …“.</div>';
  h += '<div class="k">' + d.dateien.map((x) => '<div class="dl"><a href="#" data-df="' + esc(x.pfad) + '">' + esc(x.pfad) + '</a><span class="mut klein">' + Math.ceil(x.bytes / 1024) + ' KB</span></div>').join("") + '</div>';
  if (dateiAuf) h += '<div class="k"><b>' + esc(dateiAuf.pfad) + '</b><pre style="white-space:pre-wrap;font-size:13px;max-height:60vh;overflow:auto">' + esc(dateiAuf.inhalt) + '</pre></div>';
  $("#haupt").innerHTML = h;
}
function info() {
  const a = Z.agent;
  $("#haupt").innerHTML = '<div class="k"><b>' + esc(a.name) + '</b><div class="mut">' + esc(a.rolle) + (a.fachgebiet ? " · " + esc(a.fachgebiet) : "") + '</div></div>' +
    '<div class="k"><b>Werkzeuge</b><div class="mut">' + esc(Z.werkzeuge.join(", ") || "–") + '</div></div>' +
    '<div class="k mut klein">Dieser Agent läuft auf deinem NEMESIS-Server, rund um die Uhr. Heikle Schritte (Terminal, Senden, Firmen gründen) fragt er immer zuerst hier oder in der Zentrale. Tipp: Seite zum Home-Bildschirm hinzufügen, dann ist er wie eine eigene App.<br><br><b>Diesen Link niemandem geben</b>: wer ihn hat, kann dem Agenten Aufträge geben.</div>';
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-t],[data-fj],[data-auf],[data-df],[data-vor]"); if (!t) return;
  if (t.dataset.t) { tab = t.dataset.t; document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("an", b === t)); $("#unten").hidden = tab !== "chat"; dateiAuf = null; if (tab === "chat") chat(); else if (tab === "dateien") dateien(); else info(); return; }
  if (t.dataset.fj) { const f = Z.freigaben[0]; t.disabled = true; try { await api("freigabe", { lauf: f.lauf, ja: t.dataset.fj === "1", antwort: ($("#antw") || {}).value || "" }); } catch (x) { alert(x.message); } return lade(); }
  if (t.dataset.df) { e.preventDefault(); const r = await api("datei?pfad=" + encodeURIComponent(t.dataset.df)); dateiAuf = { pfad: t.dataset.df, inhalt: r.inhalt }; return dateien(); }
  if (t.dataset.vor) { const d = await api("dateien"); const start = (d.dateien.find((x) => x.pfad === "index.html") || d.dateien.find((x) => /[.]html?$/.test(x.pfad))).pfad; $("#haupt").innerHTML = '<div class="k"><a href="' + B + 'v/' + esc(start) + '" target="_blank" rel="noopener">In neuem Fenster öffnen</a></div><iframe sandbox="allow-scripts allow-forms" src="' + B + 'v/' + esc(start) + '"></iframe>'; return; }
  if (t.dataset.auf) { offen = offen === t.dataset.auf ? null : t.dataset.auf; return chat(); }
});
$("#los").onclick = async () => {
  const z = $("#ein").value.trim(); if (z.length < 5) return alert("Bitte etwas genauer beschreiben.");
  $("#los").disabled = true; try { const r = await api("auftrag", { ziel: z }); $("#ein").value = ""; offen = r.lauf; } catch (x) { alert(x.message); } $("#los").disabled = false; lade();
};
lade(); setInterval(() => { if (tab === "chat" && !document.hidden) lade(); }, 4000);
</script></body></html>`;
}

function ladenSeite(d, basis) {
  const k = d.produkte.map((p) => {
    const wz = Array.from(new Set(p.werkzeuge.map((w) => WZ_TEXT[w]).filter(Boolean))).slice(0, 8);
    return `<div class="k"><div style="display:flex;gap:12px;align-items:center"><div class="av">${esc((p.name[0] || "?").toUpperCase())}</div><div><h2>${esc(p.name)}</h2><div class="mut">${esc(p.rolle)}${p.fachgebiet ? " · " + esc(p.fachgebiet) : ""}</div></div></div>
<p>${esc(p.beschreibung || "")}</p>${wz.length ? `<div class="mut klein">Kann: ${esc(wz.join(", "))}</div>` : ""}${p.team.length ? `<div class="mut klein">Mit Team: ${esc(p.team.join(", "))}</div>` : ""}
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:10px"><b style="font-size:22px">${esc(p.waehrung)} ${esc(p.preis)}</b>${p.kaufLink ? `<a class="kauf" href="${esc(p.kaufLink)}" target="_blank" rel="noopener noreferrer">Kaufen</a>` : `<span class="mut klein">Bald erhältlich</span>`}</div></div>`;
  }).join("");
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.titel)}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#06060B;color:#EDEDF5;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:18px 14px 60px}
h1{font-size:26px;margin:6px 0}h2{font-size:19px;margin:0}.mut{color:#9a9ab5}.klein{font-size:14px}.k{background:#10101c;border:1px solid #23233a;border-radius:16px;padding:16px;margin:14px 0;overflow-wrap:anywhere}
.av{width:50px;height:50px;border-radius:50%;background:linear-gradient(135deg,#FF2D78,#22D3EE);display:grid;place-items:center;font-weight:800;font-size:22px;color:#06060B;flex:none}
.kauf{background:#FF2D78;color:#fff;text-decoration:none;font-weight:700;border-radius:12px;padding:12px 22px}</style></head><body><main>
<h1>${esc(d.titel)}</h1><div class="mut">Fertige KI-Agenten zum Mitnehmen. Nach dem Kauf erhältst du den Agenten als eigene App (eine Datei, läuft auf jedem Computer mit Node.js; du brauchst einen eigenen KI-Schlüssel, z.B. DeepSeek).</div>
${k || '<div class="k mut">Noch keine Agenten im Angebot.</div>'}
<div class="mut klein" style="margin-top:30px">Bezahlung und Rechnung über den Anbieter des Kauf-Links. Verkäufer: ${esc(d.firma)}.</div></main></body></html>`;
}

module.exports = { agentSeite, ladenSeite, esc };
