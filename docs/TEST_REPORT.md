# Testbericht (tatsächliche Ergebnisse)

**31.12.2026 (Premium-Builder):** `npm test` 160 bestanden / 0 fehlgeschlagen / 3 übersprungen. Mit echtem Modell ist noch nichts getestet.

**31.12.2026 (Telegram-Steuerung, Agent online, Laden):** `npm test` 159 bestanden / 0 fehlgeschlagen / 3 übersprungen. Mit echtem Telegram und echtem Stripe ist noch nichts getestet.

**31.12.2026 (Agenten-App):** `npm test` 156 bestanden / 0 fehlgeschlagen / 3 übersprungen.

**31.12.2026 (Agenten mitnehmen):** `npm test` 155 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `einzelagent.test.js`, API-Test).

**31.12.2026 (Welt-Upgrade):** `npm test` 153 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `welt-echt.test.js`).

**31.12.2026:** `npm test` 152 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `gruender.test.js` 3, Gründer-API).

**30.12.2026:** `npm test` 148 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `robust.test.js` 8, `jsonmodus.test.js` 4, `deepseek-standard.test.js` 4).

**26.12.2026:** `npm test` 132 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `voraussetzungen.test.js` 2, Voraussetzungs-API, „Startklar?“ im Browser).

**24.12.2026:** `npm test` 129 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `dna.test.js` 2, DNA-API, DNA-Reiter im Browser).

**23.12.2026 (3):** `npm test` 126 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: `gehirn.test.js` 3, Gehirn-API, Gehirn-Reiter im Browser).

**23.12.2026 (2):** `npm test` 122 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: Pause/Fortsetzen, API-Mandantentrennung dafür).

**23.12.2026:** `npm test` 120 bestanden / 0 fehlgeschlagen / 3 übersprungen (neu: Kontext-Deckel).

**22.12.2026:** `npm test` 119 bestanden / 0 fehlgeschlagen / 3 übersprungen, inkl. `deepseek.test.js` (7, Vertragstest; echter DeepSeek nicht getestet).

**21.12.2026:** `npm test` 112 bestanden / 0 fehlgeschlagen / 3 übersprungen (mit dockerd + Playwright), inkl. 2 neuen Tests „Gratis-Modelle überlastet“.

**Letzter Lauf (Worker): 28.11.2026.** `npm test`: **76 bestanden, 0 fehlgeschlagen, 5 übersprungen** (ohne `NX_ECHT_*`, `dockerd` und Playwright in diesem Lauf). `worker.test.js` zusätzlich mit `NX_ECHT_OPENHANDS_URL/KEY` gegen den echten Agent Server 1.64.0: 6/6.

Vorheriger Lauf: 24.11.2026 (nach Phase 2), 71 bestanden, 0 übersprungen (≈55 s).
Umgebung: Node 22.23.5, Docker 29 (Image `node:22`), echter OpenHands Agent Server 1.64.0 (lokal), echtes OmniRoute 3.8.54 (headless, lokal).
Befehl: `NX_ECHT_OPENHANDS_URL=… NX_ECHT_OPENHANDS_KEY=… NX_ECHT_OMNIROUTE_URL=… NX_ECHT_OMNIROUTE_KEY=… NX_ECHT_OMNIROUTE_EIGENMODELL=nemesistest/nemesis-testmodell NX_TEST_CA=… npm test`. Ohne Playwright wird der Handy-Test übersprungen.
Ohne diese Variablen werden die zwei ECHT-Tests übersprungen (und nicht als bestanden gezählt), ohne `dockerd` die zwei Sandbox-Tests.

Kennzeichnung: **E** = gegen einen echten externen Dienst · **P** = echter eigener Prozess/Server/Container · **V** = Vertragstest (lokaler Server bildet die dokumentierten Antworten nach) · **S** = KI-Entscheidungen vorgeskriptet (kein Modell-Schlüssel), Werkzeuge echt

## Ergebnisse pro Datei
| Datei | Tests | Art | Inhalt |
|---|---|---|---|
| `coder-e2e.test.js` | 2 | P, E | Coding-Agent in echter Docker-Sandbox: Dateien, echtes `npm install`, Build, Tests rot → Korrektur → grün, App-Start, Python, Git, Vorschau, ZIP (unzip-geprüft), Werkstatt-Terminal; echter Git-Import von GitHub, Fremd-URLs abgelehnt. Modell = Skript |
| `firmenwissen.test.js` | 3 | S, P | Echte Chromium-PDF und HTML lesen; Import Text/HTML/PDF/FAQ/Website, Suche mit Quelle, Mandantentrennung, SSRF; Support-Agent: Preis aus PDF, Unbekanntes und Rückerstattung als Ticket, Senden wartet auf Freigabe |
| `automationen.test.js` | 5 | S, P | Zeitrechnung Europe/Zurich (Wochentage, Sommer-/Winterzeit, Lücke); Zeitplan startet fällige Automation, kein Überlappen, Tageslimit, Pause, Notaus, Audit; Posteingang → Automation mit Fremdinhalt-Markierung und Daten-Klammer; Webhook über HTTP ohne Zugang (falsches Geheimnis 404, nur POST, Ratenlimit, Geheimnis nur als Hash, neues Geheimnis macht altes ungültig); Telegram über alle Mandanten, Eingabeprüfung |
| `werkzeugfabrik.test.js` | 3 | S, P | Phase-6-Abnahme: Agent baut Werkzeug, Version 1 rot (echtes falsches Ergebnis), Version 2 grün, nie automatisch aktiv, vor Freigabe gesperrt, Agent kann nicht freigeben, rote Version nicht freigebbar, nach Freigabe + Recht echte Ausführung (270.25), Audit mit Hash; Registry: Rückkehr zu Version, ohne Recht gesperrt, Mandanten getrennt, Export/Import nicht aktiv, Deaktivieren, Namensschutz; HTTP mit Kunden-Token, fremder Mandant 403 |
| `generator.test.js` | 2 | S | Rechte-Grenzen des Generators (unbekannte/nicht verfügbare Werkzeuge weg, extern/destruktiv begrenzt, Autonomie ≤ 2), Korrektur-Runde, nichts gespeichert, Audit, Kontingent → verständlicher Fehler |
| `projekte.test.js` | 6 | S, P | Plan-Prüfung (unbekannte Mitarbeiter, Vorwärts-/Selbst-Abhängigkeit, >12 Aufgaben); Team-Auftrag: Plan wartet auf Freigabe (nichts startet vorher), a1 und a2 nachweislich parallel, a3 erst danach mit beiden Ergebnissen im Auftrag, gemeinsamer Ordner, Gesamtergebnis, Audit-Kette, Meldungen; ungültiger Plan wird korrigiert; Fehler mit genau einer Wiederholung, Teilergebnis, abhängige Aufgabe nie gestartet; Kontingent-Pause und Fortsetzung; Abbruch stoppt den laufenden Lauf |
| `worker.test.js` | 7 | E, P, V | Freigabeliste (gleich in NEMESIS und Worker-Programm), Worker-Schlüssel (nur Hash), Relay (nicht verbunden, Zeitlimit, `ohneSchluessel`), Adapter über Relay; **echter NEMESIS-Prozess + echtes Worker-Programm** (von `/worker/programm` geladen): Dateien öffentlich ohne Geheimnisse, Abholen nur mit Schlüssel, Verbinden nur mit Betreiber-Zugang, Test „ok“ inkl. Schutzprüfung, Trennen sperrt sofort; **ECHT: OpenHands 1.64.0 hinter dem Worker** (ohne Schlüssel 401) |
| `schutz.test.js` | 2 | P | Zugangssperre vorher/nachher: 14 öffentliche Pfade erreichbar, 16 interne gesperrt, Betreiber-Pfad funktioniert |
| `omniroute.test.js` | 9 | E, V, P | Phase 2: Klassen (Preis 0 + offizieller Präfix, eigene Modelle, `auto/*`/unbekannt/`ddgw` gesperrt), Modi FREE/LOCAL/PREMIUM/AUS, über den echten Rotator: nichts erlaubt → 403, Präfix freigegeben → Anfrage über OmniRoute mit Routing-Nachweis im Protokoll, Rotation pro Modell bei 429, Bezahlmodell nie angefragt (Ersatz ausgewiesen, ohne Ersatz 403), Leistungstest (JSON), Bibliothek, LOCAL MODE; **ECHT: NEMESIS → OmniRoute 3.8.54 → lokaler Test-Anbieter**, `ddgw` auch dort gesperrt |
| `mobil.test.js` | 1 | P | iPhone 13: alle 14 Seiten über „Mehr“ angetippt, Layout exakt 390 px (kein Herauszoomen), keine JS-Fehler |
| `start-stack.test.js` | 3 | P | Server wie vom Installer aufgebaut (nemesis-sync + Patches) startet als eigener Prozess ohne Fehler im Log; Lab, Zentrale, Modelle, Betriebe, Schloss, Integrationen (standardmäßig aus), Systemstatus; kein Absturz ohne Modell-Schlüssel |
| `integrationen.test.js` | 9 | E, V, P | URL-Regel; Verwaltung (Verschlüsselung, Persistenz, An/Aus); OpenHands/OmniRoute/OpenClaw-Vertrag (ok, offen = Fehler, falscher Schlüssel = Warnung, Dienst aus = verständlicher Fehler, Preisklassen); OpenClaw-Konfiguration aus einer Quelle inkl. Migration; Selbstheilung; **ECHT OpenHands** (Version 1.64.0, 33 Werkzeuge, Schutz 401, Anmeldung 200); **ECHT OmniRoute** (Health, 247 Modelle mit Preisen, falscher Schlüssel erkannt) |
| `engine.test.js` | 18 | S, P | Rechte-Matrix; echte Dateien; gesperrte Werkzeuge; Pfad-Ausbruch; Freigaben; Prompt-Injection-Sperre; Delegation (Rechte-Schnittmenge); Stopp < 3 s; Notaus; Audit-Hash-Kette; Tresor; Mandanten-Token; SSRF; SMTP gegen lokalen Server; **Coiffeur-Website in Docker** (Build, Testfehler, Korrektur, Tests grün, Git, Vorschau); Sandbox (kein Netz, Zeitlimit, Befehls-Freigabeliste, Host unsichtbar); Kontingent-Pause und Fortsetzung |
| `modelle.test.js` | 10 | V, P | Kosten-Gate; Rate-Limits; Preis-Verifikation; über den echten Rotator mit gezählten HTTP-Aufrufen: Gratis-Aufruf, Rotation bei 429, **0 OpenAI-Aufrufe** bei erschöpftem Gratis-Kontingent trotz Schlüssel, Bezahlmodell ohne Freigabe 403, mit Freigabe nur bei ausdrücklicher Wahl; Kunden-Chat ohne Claude; Admin-API nur für den Betreiber; seit Phase 2: FREE MODE sperrt Bezahlmodelle auch mit Freigabe, PREMIUM nur mit Bestätigung |
| `openclaw.test.js` | 3 | V | Adapter-Vertrag; Browser nur freigeschaltet, Profil erzwungen, interne URLs gesperrt, Handeln braucht Freigabe; Computer-Auftrag braucht immer Freigabe |
| `zentrale-http.test.js` | 9 | P | Pilotkunden per API; Mandanten-Trennung (403/401); Kunde kann Limits nicht erhöhen; Rechteänderung im Audit; Kontaktformular; Freigabe-Center; Sicherheits-Header; bestehende Routen; Löschung |
| `laufzeit-logik.test.js` | 8 | P | `logic.js` isoliert (Kindprozess): Funktion, 5 Ausbruchsversuche blockiert, Endlosschleife, Syntaxfehler |

## Manuell/automatisiert im Browser (Playwright, Chromium)
- Command Center: Integrationen, Systemstatus, Modelle & Kosten, alle Seiten. Desktop 1440 px und iPhone 13 ohne JavaScript-Fehler, ohne horizontales Scrollen.
- **Gefundene und behobene Fehler:** Am Handy waren Kunden/Modelle/Integrationen/System nicht erreichbar (neu: „Mehr“-Menü). Die Seiten Modelle (438 px) und Office (699 px) waren breiter als der Bildschirm, und die untere Leiste ragte aus dem Bild. Die alte Prüfung („scrollWidth > innerWidth“) hat das nicht erkannt; jetzt prüft `mobil.test.js` die echte Layout-Breite.
- Lab (`nemesis-app.html`): **nicht im Browser testbar** in dieser Umgebung (cdnjs gesperrt). Ersatzweise kompilieren alle 4 Skripte fehlerfrei mit Babel.

## Nicht getestet / blockiert
| Punkt | Grund |
|---|---|
| Echter KI-Aufruf über einen Gratis-Anbieter | Kein Anbieter-Schlüssel in der Entwicklungsumgebung. Die Gratis-Modelle von OmniRoute im Werkszustand (`ddgw`) sind keine offizielle API und werden nicht genutzt |
| Echtes OpenClaw-Gateway | Node ≥ 24.16 nötig; Download in dieser Umgebung blockiert |
| OpenHands-Programmierauftrag | Phase 3 (Adapter noch nicht gebaut; braucht zudem ein Modell) |
| Echtes OpenClaw-Gateway über den Worker (nur Ersatz-Gateway nach Doku getestet) | Node 24 in der Entwicklungsumgebung nicht ladbar (blockiert) |
| Installationsskript `install-worker.sh` auf einem echten Server (DigitalOcean/Oracle) | Keine VM in dieser Umgebung; nur `bash -n` geprüft. ARM-Tauglichkeit von `openhands-agent-server` **nicht getestet** |
| Lasttest, Backup-Wiederherstellung auf dem echten Server | späterer Schritt |
