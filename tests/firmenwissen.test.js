// Agent Factory: Firmenwissen pro Unternehmen (Import Text/HTML/PDF/FAQ/Website), Suche, strikte Mandantentrennung,
// Kundensupport-Vorlage: antwortet nur aus Firmenwissen, Unbekanntes -> Ticket, Senden nur mit Freigabe.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
const { createEngine } = require("../app/agenten/engine.js");
const F = require("../app/agenten/firmenwissen.js");

const PDF = fs.readFileSync(path.join(__dirname, "fixtures/preise-chromium.pdf"));   // echte PDF aus Chromium (Type0-Schrift, ToUnicode)

test("Text aus echter Browser-PDF und HTML", () => {
  const t = F.ausPdf(PDF);
  assert.match(t, /Damenhaarschnitt: 85 CHF/); assert.match(t, /Öffnungszeiten: Dienstag bis Samstag, 9 bis 18 Uhr\./);
  assert.throws(() => F.ausPdf(Buffer.from("keine pdf")), /Keine PDF/);
  assert.strictEqual(F.ausHtml("<style>x{}</style><h1>Titel</h1><p>A &amp; B</p><script>alert(1)</script>"), "Titel\nA & B");
});

test("Import (Text, HTML, PDF, FAQ, Website), Suche mit Quelle, Mandantentrennung, Loeschen", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-wissen-"));
  const e = createEngine({ dir, sandbox: { modus: "aus" }, llm: async () => ({ text: "{}" }),
    webLesen: async (u) => (String(u).includes("fehlt") ? { status: 404, text: "Not found" } : { status: 200, url: u, text: "# Salon Bella\nWir schneiden seit 1998 Haare in Zuerich-Wiedikon. Parkplaetze hinter dem Haus." }) });
  const A = e.mandantNeu({ name: "Salon Bella", demoDaten: false }).mandant.id, B = e.mandantNeu({ name: "Garage Meier", demoDaten: false }).mandant.id;
  const W = e._firmenwissen;
  await W.importieren(A, { titel: "Preisliste", pdfBase64: PDF.toString("base64"), dateiname: "preise.pdf" }, "admin");
  await W.importieren(A, { titel: "Storno", text: "Termine koennen bis 24 Stunden vorher kostenlos abgesagt werden. Spaeter berechnen wir 50 Prozent." }, "admin");
  await W.importieren(A, { titel: "Ueber uns", html: "<h1>Team</h1><p>Unser Team: Bella und Marco.</p>" }, "admin");
  await W.importieren(A, { faq: [{ frage: "Kann ich mit Twint bezahlen?", antwort: "Ja, Twint und Karte." }, { frage: "Habt ihr Gutscheine?", antwort: "Ja, ab 20 CHF." }] }, "admin");
  await W.importieren(A, { url: "https://salon-bella.example/ueber" }, "admin");
  await assert.rejects(W.importieren(A, { url: "https://salon-bella.example/fehlt" }, "admin"), /HTTP 404/);
  await W.importieren(B, { titel: "Garage Preise", text: "Ein Oelwechsel kostet 129 CHF inklusive Filter." }, "admin");
  assert.strictEqual(W.liste(A).length, 5);
  // Suche: richtige Quelle, Umlaut-Normalisierung, Stichwortvarianten
  assert.strictEqual(W.suchen(A, "Was kostet ein Damenhaarschnitt?")[0].quelle, "Preisliste");
  assert.match(W.suchen(A, "Oeffnungszeiten am Samstag")[0].text, /Dienstag bis Samstag/);
  assert.strictEqual(W.suchen(A, "Termin absagen Kosten")[0].quelle, "Storno");
  assert.match(W.suchen(A, "Twint bezahlen")[0].text, /Twint und Karte/);
  assert.match(W.suchen(A, "Parkplatz")[0].text, /Parkplaetze/, "Website-Inhalt gefunden");
  // Mandantentrennung: B findet nichts von A, A nichts von B, Dokumente nicht quer lesbar
  assert.deepStrictEqual(W.suchen(B, "Damenhaarschnitt Twint Storno"), []);
  assert.deepStrictEqual(W.suchen(A, "Oelwechsel"), []);
  const idA = W.liste(A)[0].id;
  assert.throws(() => W.lesen(B, idA), /nicht gefunden/);
  assert.throws(() => W.lesen(A, "../../x"), /Ungueltiges/);
  // SSRF-Schutz mit der echten Lesefunktion
  const e2 = createEngine({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "nx-wissen2-")), sandbox: { modus: "aus" }, llm: async () => ({ text: "{}" }) });
  const C = e2.mandantNeu({ name: "Intern Test", demoDaten: false }).mandant.id;
  await assert.rejects(e2._firmenwissen.importieren(C, { url: "http://127.0.0.1:8080/admin" }, "admin"), /Port 80\/443/);
  await assert.rejects(e2._firmenwissen.importieren(C, { url: "http://127.0.0.1/admin" }, "admin"), /intern|privat|lokal|nicht erlaubt|gesperrt|blockiert/i);
  // Loeschen + Audit
  W.loeschen(A, idA, "admin"); assert.strictEqual(W.liste(A).length, 4);
  const au = e.auditLesen(A).map((x) => x.aktion);
  assert.ok(au.includes("firmenwissen.import") && au.includes("firmenwissen.geloescht"));
});

test("Kundensupport-Agent: antwortet aus Firmenwissen, Unbekanntes -> Ticket, sensible Zusage -> Ticket, Senden nur mit Freigabe", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nx-support-"));
  const plan = () => ({ analyse: "Anfrage", plan: ["Einordnen", "Wissen suchen", "Antworten"] });
  const tu = (w, a) => ({ gedanke: w, aktion: { werkzeug: w, args: a } });
  const sys = [];
  let schritt = 0;
  const skript = [plan(), tu("posteingang", {}),
    (m) => { const id = (m[m.length - 2].content.match(/"id":"(m[0-9a-f]+)"/) || [])[1]; return tu("mail_lesen", { id }); },
    tu("firmenwissen_suchen", { frage: "Damenhaarschnitt Preis" }),
    (m) => { assert.match(m[m.length - 2].content, /85 CHF/, "echtes Firmenwissen gefunden"); return tu("firmenwissen_suchen", { frage: "Hundefriseur Pudel" }); },
    (m) => { assert.match(m[m.length - 2].content, /Nichts gefunden\. Nichts erfinden/); return tu("aufgabe_anlegen", { titel: "Kunde fragt nach Hundefriseur: Mitarbeiter soll antworten" }); },
    tu("aufgabe_anlegen", { titel: "FREIGABE NOETIG: Kundin moechte Rueckerstattung" }),
    (m) => { const id = (JSON.stringify(m).match(/"id\\?":\\?"(m[0-9a-f]+)/) || [])[1]; return tu("antwort_entwerfen", { mailId: id, text: "Guten Tag, ein Damenhaarschnitt kostet 85 CHF. Zu Ihren anderen Fragen meldet sich ein Mitarbeiter." }); },
    (m) => { const id = (m[m.length - 2].content.match(/"(e[0-9a-f]{12})"/) || [])[1]; return tu("antwort_senden", { entwurfId: id }); }];
  const e = createEngine({ dir, sandbox: { modus: "aus" }, automationTickMs: 0, llm: async ({ system, messages }) => {
    sys.push(system); let r = skript[schritt++]; if (typeof r === "function") r = r(messages); return { text: JSON.stringify(r || { fertig: true, ergebnis: "x" }) };
  } });
  const { mandant } = e.mandantNeu({ name: "Salon Bella", demoDaten: false, vorlage: "support" });
  const tid = mandant.id;
  e.mandantEinstellungen(tid, { profil: { beschreibung: "Coiffeursalon in Zuerich.", richtlinien: "Keine Rabatte versprechen.", eskalation: "bella@salon.example" } }, "admin");
  await e._firmenwissen.importieren(tid, { titel: "Preisliste", pdfBase64: PDF.toString("base64") }, "admin");
  const sophie = e.agentHolen(tid, "Sophie");
  assert.strictEqual(sophie.werkzeuge.antwort_senden, "bestaetigung"); assert.strictEqual(sophie.werkzeuge.firmenwissen_suchen, "autonom");
  e.automationSetzen(tid, { name: "Support", agentId: sophie.id, auftrag: "Bearbeite neue Kundenanfragen im Posteingang", ausloeser: { art: "mail" } }, "admin");
  e.mailEingang(tid, { von: "kundin@example.ch", betreff: "Fragen", text: "Was kostet ein Damenhaarschnitt? Macht ihr auch Pudel? Und ich will mein Geld vom letzten Mal zurueck." }, "formular");
  const laufId = e.automationenListe(tid)[0].laeufe[0].lauf;
  const bis = Date.now() + 20000; let l;
  for (;;) { l = e.laufLaden(tid, laufId); if (["wartet_freigabe", "fertig", "fehler"].includes(l.status)) break; if (Date.now() > bis) throw new Error("Timeout " + l.status); await new Promise((r) => setTimeout(r, 30)); }
  assert.strictEqual(l.status, "wartet_freigabe", (l.fehler || "") + JSON.stringify(l.log.slice(-4)));
  assert.strictEqual(l.freigabe.werkzeug, "antwort_senden", "Senden wartet auf Menschen");
  assert.match(sys[0], /Coiffeursalon in Zuerich\.[\s\S]*VERBINDLICHE Unternehmensrichtlinien:\nKeine Rabatte versprechen\./, "Profil und Richtlinien im System-Prompt");
  const aufgaben = e.office(tid).aufgaben.map((a) => a.titel);
  assert.ok(aufgaben.some((t) => /Hundefriseur/.test(t)) && aufgaben.some((t) => /^FREIGABE NOETIG/.test(t)), "Tickets fuer Unbekanntes und Sensibles");
  assert.ok(e.office(tid).entwuerfe.some((x) => /85 CHF/.test(x.text)), "Antwortentwurf mit bestaetigtem Preis");
  assert.strictEqual(l.fremdGelesen, true);
});
