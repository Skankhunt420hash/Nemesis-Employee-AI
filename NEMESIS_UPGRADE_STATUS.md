# NEMESIS Super Agent Company Upgrade V1.0: Status

Stand: 05.12.2026 · Branch `ccr-45791acd-iy1q1j` · Wiederherstellungspunkt: Git-Tag `vor-super-agent-upgrade` (Commit a093d33). Produktion (`main`) = 3d87556, unverändert.

Legende: ✅ implementiert und automatisch getestet · 🧪 getestet mit Skript-Modell (kein echter KI-Schlüssel in der Entwicklungsumgebung) · ⏳ teilweise · ❌ fehlt · ⛔ blockiert (externer Zugang fehlt)

## Schritt A: Bestandsaufnahme (erledigt)

- **Git:** Arbeitsbaum sauber, alle Arbeiten auf dem Entwicklungsbranch, Tag `vor-super-agent-upgrade` gesetzt.
- **Build/Test:** `bash build/build.sh` (bettet Module ein, baut `install-app.sh`), `npm test` (node:test, keine Abhängigkeiten). Mit laufendem `dockerd`: **95 bestanden, 0 fehlgeschlagen, 3 übersprungen** (2 brauchen echte OpenHands-/OmniRoute-Dienste, 1 Handy-Test separat mit Playwright).
- **Werkzeuge (29 eingebaut):** dateien_liste, datei_lesen, datei_schreiben, datei_ersetzen, datei_loeschen, befehl, pakete_installieren, tests_ausfuehren, build_ausfuehren, version_speichern, vorschau_bereitstellen, web_lesen, wissen_suchen, gedaechtnis_merken, aufgaben_liste, aufgabe_anlegen, aufgabe_erledigen, posteingang, mail_lesen, mail_einordnen, antwort_entwerfen, antwort_senden, dokument_erstellen, aktivitaet_auswerten, werkzeug_bauen, delegieren, browser_lesen, browser_handeln, openclaw_auftrag. Dazu eigene Werkzeuge pro Mandant (Werkzeug-Fabrik).
- **3D-Welt:** `/welt` in `app/nemesis-app.js` (Server) und `app/nemesis-app.html` (Lab, Three.js). **Wird in diesem Upgrade nicht verändert.** Die Regressionstests prüfen ihre Routen.
- **Ausführungsumgebung:** Docker-Sandbox (`node:22`, kein Netz ausser bei Paketinstallation, CPU/RAM/Prozess-Limits, alle Capabilities entzogen), Befehls-Freigabeliste. Werkzeug-Code der Fabrik: Kindprozess mit Permission-Model.
- **Toolchains im Sandbox-Abbild:** Node 22, npm, git, Python 3. Keine Android/iOS-SDKs, kein Electron/Tauri-Build.

## Anforderung → Bestand (Universal Super Agent Engine)

| Baustein | Stand | Wo |
|---|---|---|
| Agent Runtime | ✅ | `app/agenten/engine.js` (Plan → Handeln → Prüfen → Korrigieren) |
| Multi-Model Provider | ✅ (Gratis-Rotation, OmniRoute, lokal; Bezahlmodelle nur mit Freigabe) | `nemesis-app.js rotiere()`, `modelle/router.js` |
| Tool Calling Engine | ✅ | `werkzeugAufruf()` |
| Task Planner | ✅ | Plan-Phase je Lauf; `projekte.js` (Aufgaben, Abhängigkeiten) |
| Task Execution / Queue | ✅ | `ausfuehren()`, `pumpe()`, Parallel-Limits |
| Agent Memory | ✅ (einfach) | Gedächtnis + Wissensbasis pro Agent |
| Skill Registry | ✅ | `werkzeugfabrik.js` (Tests, Freigabe, Versionen) |
| Agent Communication | ✅ | `delegieren`, Projekte (Ergebnisse fliessen weiter) |
| Workspace Manager | ✅ | Projektordner pro Mandant, Werkstatt-Oberfläche |
| Artifact Manager | ✅ | Dateien, Dokumente, Vorschau, Git-Versionen, ZIP-Export (`zip.js`) |
| Permission Manager | ✅ | `entscheide()` bei jeder Ausführung |
| Error Recovery | ✅ | Korrektur-Schleifen, Selbstheilung, Wiederaufnahme nach Neustart |
| Execution Logs | ✅ | Lauf-Protokoll + Audit mit Hash-Kette |
| Resource Management / Cost Control | ✅ | Limits pro Mandant/Agent/Lauf, Kosten-Gate, Budget 0 CHF |
| Human Approval | ✅ | Freigabe-Center, Telegram-Meldungen |
| Vollautomatik | ✅ | `automationen.js` |

## Fortschritt der Schritte

| Schritt | Stand | Nachweis |
|---|---|---|
| A Bestand + Sicherung | ✅ | Tag `vor-super-agent-upgrade`, diese Datei |
| B Super Agent Engine | ✅ (bestand weitgehend, siehe Tabelle oben) | bestehende Tests |
| C Autonomous AI Developer | ✅ 🧪 | neue Werkzeuge `code_suchen`, `git_importieren`, `python3` in der Sandbox; Werkstatt mit Coder-Chat |
| D Build, Fehlerbehebung, Tests, Vorschau, Export | ✅ 🧪 | `tests/coder-e2e.test.js` |
| E Ende-zu-Ende-Test | ✅ mit Skript-Modell · ⛔ mit echtem KI-Modell | siehe unten |
| F Agent Factory + Support-Agent | ✅ 🧪 | `firmenwissen.js`, Vorlage `support`, `tests/firmenwissen.test.js` |
| G Regression | ✅ | 100 bestanden / 0 fehlgeschlagen / 3 übersprungen; Handy-Test aller 20 Seiten; 3D-Welt unverändert |

### Schritt C/D/E: Coding-Agent (Nachweis `tests/coder-e2e.test.js`, echte Docker-Sandbox)
Aus der Anforderung „Notiz-App mit Startseite, REST-API, Tests, Build“ hat der Agent in **echter** Ausführung:
1. Dateien angelegt (package.json, Server, Build, Frontend, Tests),
2. `npm install` mit echtem Download aus dem npm-Registry ausgeführt (`marked@12.0.2`),
3. echten Build ausgeführt (Markdown → HTML),
4. Tests ausgeführt: **rot** (echte Fehlermeldung), mit `code_suchen` die Stelle gefunden, mit `datei_ersetzen` korrigiert, Tests **grün**,
5. die App gestartet und per HTTP abgefragt (`START OK 200`),
6. Python in der Sandbox ausgeführt, Git-Version gespeichert, Vorschau bereitgestellt,
7. die Abschlussprüfung (Build + Tests automatisch) bestanden; danach ZIP-Export (mit `unzip` geprüft, ohne node_modules) und Terminal-Befehl durch den Menschen in der Werkstatt.
Dazu: echter Git-Import von `github.com/octocat/Hello-World`; Fremd-Hosts und URLs mit Zugangsdaten werden abgelehnt.

**Abnahmekriterium „tatsächliches KI-Modell“: ⛔ BLOCKIERT** in der Entwicklungsumgebung (kein Gratis-Modell-Schlüssel). Die Modellantworten kamen aus einem Skript; alles andere war echt. Auf dem Server (Gemini/Groq vorhanden) ist derselbe Ablauf über die Werkstatt startbar.

### Werkstatt (Zentrale → Mehr → Werkstatt)
Projekt anlegen/wählen · Auftrag an den Coding-Agenten (Lauf im selben Ordner) · Datei-Explorer · Editor mit Speichern · Terminal (Sandbox, Freigabeliste; nur `npm install` mit Netz) · Git-Import · ZIP-Download · letzte Läufe mit Protokoll/Vorschau. Am iPhone durchgeklickt (mit Docker). Ungespeicherte Eingaben gehen beim automatischen Neuladen nicht mehr verloren.

### Schritt F: Agent Factory
- Firmenwissen pro Mandant: Import von Text, HTML, **PDF** (eigene Textextraktion inkl. ToUnicode/Type0-Schriften; geprüft mit echter Chromium-PDF; keine gescannten PDFs), **Webseite** (SSRF-geschützt, Fehlerseiten abgelehnt), **FAQ**. Suche mit Wortstamm/Umlaut-Normalisierung und Quellenangabe.
- Firmenprofil + verbindliche Richtlinien + Weiterleitung, im System-Prompt aller Agenten des Mandanten.
- Werkzeug `firmenwissen_suchen` (als Fremdinhalt markiert).
- Vorlage **Kundensupport „Sophie“**: kategorisiert, antwortet nur aus Firmenwissen, Unbekanntes → Ticket, Rückerstattung/Zahlung/Vertrag → Ticket „FREIGABE NOETIG“, Senden immer mit Freigabe, Sprache des Kunden.
- Mandantentrennung getestet (Suche und Dokumente nicht quer zugänglich).
- Bereits vorhanden aus dem Lab: einbettbares Website-Widget, eigene Agenten-URL (`/a/<name>`, `/b/<betrieb>`), Kunden-Zentrale mit eigenem Token, Nutzungs-/Kostenstatistik.

## Geänderte und neue Dateien (dieses Upgrade)
Neu: `NEMESIS_UPGRADE_STATUS.md`, `app/agenten/zip.js`, `app/agenten/firmenwissen.js`, `tests/coder-e2e.test.js`, `tests/firmenwissen.test.js`, `tests/fixtures/preise-chromium.pdf`.
Geändert: `app/agenten/engine.js` (Werkzeuge code_suchen/git_importieren/firmenwissen_suchen, python3/git clone in der Freigabeliste, Werkstatt-Funktionen, Firmenprofil, Vorlage support), `app/agenten/http.js` (Werkstatt- und Firmenwissen-API), `app/agenten/zentrale.html` (Seiten Werkstatt und Firmenwissen, Schutz ungespeicherter Eingaben), `tests/start-stack.test.js` (Regression 3D-Welt), `tests/mobil.test.js`. Eingebettet: `app/nemesis-app.js`, `install-app.sh` (über `build/build.sh`).
Nicht verändert: 3D-Welt (`app/nemesis-app.html` unverändert seit dem Wiederherstellungspunkt), alle bestehenden Werkzeuge.

## Integrationen (Abschnitt 6)
| Integration | Stand |
|---|---|
| OmniRoute | ✅ Adapter, Kosten-Gate, echt getestet mit 3.8.54 |
| OpenHands | ✅ Adapter + Worker-Anschluss, echt getestet mit Agent Server 1.64.0; ⛔ kein Server dafür (Oracle ausgebucht, Betreiber wartet auf eigenes Gerät) |
| OpenClaw | ✅ Adapter (Vertragstests), im Worker-Installer; ⛔ echtes Gateway nicht getestet (Node-24-Download in der Entwicklungsumgebung blockiert) |
| GitHub | ✅ Import öffentlicher Repositories; ❌ Push/Pull-Requests (bräuchte einen Zugangsschlüssel des Betreibers) |
| MCP | ❌ nicht umgesetzt |

## Nachtrag 15.12.2026
- CEO-Agent (Mandat, Selbstprüfung, Lernen, Training durch Feedback, Autopilot, Projekte starten): ✅ 🧪 (`tests/ceo.test.js`, `tests/oberflaeche.test.js`).
- Performance B1/B2 behoben und gemessen (`docs/messungen/performance-b1-b2.md`).
- Fehler „Avatar Studio speichert Eingaben nicht“ (durch die Werkstatt eingeführt, nie deployed) behoben.
- Live-Tests A–E mit echtem Modell: ⛔ weiterhin blockiert (kein Modell-Schlüssel in der Entwicklungsumgebung; Umgebungswechsel vom Betreiber abgelehnt). Deployment: nicht durchgeführt (wartet auf Freigabe).

## Offene Aufgaben und Hindernisse
1. ⛔ **Echtes KI-Modell** für die Abnahme des Coding-Agenten: nach dem Deploy auf dem Server testen (Gemini/Groq vorhanden).
2. **Deploy:** Alles liegt auf dem Entwicklungsbranch; auf `main` erst mit „Ja, deploy“. Server braucht Docker für Terminal/Build (Systemstatus zeigt es; `apt-get install -y docker.io`).
3. Python-Pakete (pip) in der Sandbox: nicht freigegeben (nur Standardbibliothek).
4. Mobile Apps (Android/iOS) und Desktop-Builds: ⛔ keine SDKs im Sandbox-Abbild. Web-Apps/PWA, Node, REST-APIs, Python-Skripte: ✅.
5. MCP-Adapter, GitHub-Push, eigener Browser für Agenten (OpenClaw-artig): offen.
6. Website-Widget für Zentrale-Agenten (heute: Widget der Lab-Betriebe): Verknüpfung offen.
