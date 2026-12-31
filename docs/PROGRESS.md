# Fortschritt (Master Development Plan V1.0)

**Stand: 24.11.2026 (Phase 1 COMPLETED, Phase 2 TESTED)** · Branch `ccr-45791acd-iy1q1j` · Checkpoint-Tag lokal: `checkpoint-vor-masterplan-v1` (Push des Tags vom Git-Proxy abgelehnt; der Stand ist über Commit `3b57462` erreichbar).
`main` (= Produktion) ist **unverändert**. Nichts davon ist deployed.

Legende: ✅ fertig · 🧪A automatisch getestet · 🌐E mit echtem externem Dienst getestet · ⏳ nicht getestet · ⛔ blockiert · ❌ fehlt

## Phase 1: Foundation & Self-Healing: **COMPLETED** (24.11.2026)
| Teilaufgabe | Stand |
|---|---|
| Analyse der App (Frontend, Backend, Daten, Agenten, APIs, Modelle, Auth, Sicherheit, Bugs) | ✅ [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md), [SECURITY.md](SECURITY.md), [ARCHITECTURE.md](ARCHITECTURE.md) |
| Prüfung OmniRoute / OpenHands / OpenClaw (Version, Lizenz, API) | ✅ [INTEGRATIONS.md](INTEGRATIONS.md) |
| Modulare Integrationsschicht `app/agenten/integrationen/` (einzeln aktivierbar, austauschbar, Worker-fähig) | ✅ 🧪A 🌐E (OpenHands, OmniRoute) · ⛔ OpenClaw echt |
| Zentrale Integrationsverwaltung: Status, Konfiguration, Verbindungstest, verständliche Fehler | ✅ 🧪A 🌐E · UI „Integrationen“ |
| Systemstatus mit echten Messwerten + Reparaturfunktionen | ✅ 🧪A (Startstack) · UI „Systemstatus“ |
| Selbstheilung (hängende Aufträge neu einreihen, verwaiste Unteraufträge stoppen; alle 2 min + nach Neustart) | ✅ 🧪A |
| Bugfixes: Namenskollision im OpenClaw-Adapter (Test fand sie), Handy-Navigation (Admin-Seiten unerreichbar), verwaiste Delegationen nach Neustart (S13), Fehlertexte bei Verbindungsfehlern | ✅ 🧪A |
| Basistests inkl. Start des echten Server-Stacks | ✅ 61/61 ([TEST_REPORT.md](TEST_REPORT.md)) |
| Doku: CLAUDE.md, MASTERPLAN, ARCHITECTURE, INTEGRATIONS, PROGRESS, SECURITY, TEST_REPORT, DEPLOYMENT, CHANGELOG | ✅ |

Erfolgskriterien Phase 1:
- App startet fehlerfrei: ✅ (echter Prozess)
- Kernfunktionen laufen: ✅ (Routen-Regression)
- Architektur dokumentiert: ✅
- Basistests vorhanden: ✅
- Für die 3 Integrationen vorbereitet: ✅

## Phase 2: OmniRoute Intelligence Network: **TESTED** (Kriterium „echte Gratis-Cloud-Anfrage“ ⛔ BLOCKED)
| Teilaufgabe | Stand |
|---|---|
| Gemeinsamer Model Provider Service: Router `modelle/router.js` + Transport `rotiere()` für NEMESIS-Mitarbeiter; OmniRoute als zentrale Quelle für alle (OpenHands/OpenClaw beziehen ihre Modelle ab Phase 3/4 über OmniRoute `/v1`) | ✅ 🧪A 🌐E |
| OmniRoute als Anbieter: Katalog prüfen (`/v1/models` mit Preisen), nur Preis 0 + freigegebener offizieller Präfix oder vom Admin bestätigte eigene Modelle; `auto/*`, unbekannte Preise und Web-Zugänge (`ddgw`) gesperrt | ✅ 🧪A 🌐E |
| Echte Anfrage NEMESIS → **OmniRoute 3.8.54** → lokaler Test-Anbieter (Routing-Nachweis `X-OmniRoute-Decision`) | ✅ 🌐E |
| Modi FREE (Standard) / LOCAL (Ollama/LM Studio) / PREMIUM (nur mit Bestätigung, Freigabe, Budget, ausdrücklicher Wahl) / AUS | ✅ 🧪A |
| Fallback/Rotation: über Gratis-Anbieter und über mehrere OmniRoute-Modelle; Pausen bei OmniRoute **pro Modell** | ✅ 🧪A |
| Rate-Limit-Erkennung (429 → Pause, eigene Minuten-/Tageskontingente) | ✅ 🧪A |
| Kosten: Bezahlmodelle im FREE MODE technisch gesperrt (auch mit Freigabe); Ersatz durch Gratis-Modell wird offen ausgewiesen (`ersatzFuer`, `ersatzGrund`) | ✅ 🧪A |
| Nachvollziehbarkeit: Anfrage-Protokoll jeder Modellanfrage (Zeit, Quelle, Anbieter, Modell, Klasse, Status, Dauer, Tokens, Routing), Datei `sync-data/_modelle-anfragen.jsonl` | ✅ 🧪A |
| Leistungstest pro Modell (Antwortzeit, strukturierte JSON-Ausgabe, Rechenprobe), ohne Fallback | ✅ 🧪A 🌐E (über echtes OmniRoute) |
| Modell-Bibliothek (alle Modelle mit Klasse, Fähigkeiten, Leistung; gesperrte mit Grund) + Auswahl im Avatar Studio | ✅ 🧪A |
| Token-/Kostenübersicht pro Anbieter und Tag | ✅ (seit Phase 1 des alten Plans) |
| Prüfung Tool Calling / Kontextlänge | ⏳ Kontext und Tools sind Familien-Annahmen; ein echter Tool-Calling-Test fehlt |
| Alternative Modelle pro Mitarbeiter (eigene Ausweichliste) | ❌ heute: automatische Gratis-Rotation |
| **Echte Gratis-Cloud-Anfrage** (Groq/Gemini/OpenRouter `:free` direkt oder über OmniRoute) | ⛔ kein Anbieter-Schlüssel in der Entwicklungsumgebung |

Erfolgskriterien Phase 2:
- Gratis-Cloud-Modell mit echter Anfrage: ⛔ BLOCKED. Die Strecke über das echte OmniRoute ist mit einem lokalen Test-Anbieter bewiesen.
- Ausfälle kontrolliert: ✅
- Bezahlanfragen im FREE MODE technisch blockiert: ✅
- Alle Anfragen nachvollziehbar: ✅

## Vorarbeiten aus früheren Aufträgen (zählen in spätere Phasen)
- Agent-Runtime mit echten Werkzeugen, Rechten, Freigaben, Notaus, Audit, Tresor (🧪A, Modell vorgeskriptet). Ein echtes Modell fehlt noch.
- Kosten-Gate `modelle/router.js`, FREE MODE als Standard, kein Bezahl-Fallback (🧪A, ⏳ echter Gratis-Aufruf).
- Docker-Builder (Coiffeur-Ende-zu-Ende, 🧪A).
- Command Center (Zentrale) inkl. Office, Avatar Studio, Freigabe-Center.

## Worker-Verbindung für OpenHands (28.11.2026): **TESTED** (lokal, echt) · Oracle-VM ⏳ nicht getestet
- Zugangssperre-Fix (öffentliche Seiten über Caddy) als Installer-Schritt, vom Betreiber freigegeben. Wirksam mit dem nächsten Installer-Lauf.
- Worker-Relay, Worker-Programm, Installationsskript, Zentrale-Knopf „Oracle-Worker verbinden“. Echt getestet: OpenHands 1.64.0 → Worker → NEMESIS.
- Für den Betreiber: Oracle-VM (Ubuntu 24.04, Ampere A1) anlegen, Befehl aus der Zentrale einfügen. Mehr nicht.

## Super Agent Company Upgrade V1.0 (05.12.2026): Schritte A–G erledigt, siehe `NEMESIS_UPGRADE_STATUS.md`
- Nächster Schritt: Deploy-Freigabe; danach echter Modell-Test des Coding-Agenten auf dem Server (Werkstatt). Offen: MCP, GitHub-Push, eigener Browser, Widget für Zentrale-Agenten, pip in der Sandbox.

## Vollautomatik (03.12.2026): **TESTED** (Skript-Modell)
- Automationen mit Zeitplan, Intervall, Posteingang, Webhook, Telegram. Nächster Schritt: eigener Browser für Agenten (OpenClaw-artig, eigene Software), dann NEMESIS Coder + Software-Team.

## Werkzeug-Fabrik / Phase 6 (03.12.2026): **TESTED** (Skript-Modell, Werkzeug-Code echt isoliert)
- Agenten-Generator (03.12.) und Werkzeug-Fabrik fertig. Noch nicht deployed (wartet auf „Ja, deploy“).
- Nächster Schritt: Vollautomatik (Zeitpläne, Auslöser Telegram/E-Mail/Webhook), dann eigener Browser, dann NEMESIS Coder + Software-Team.

## Etappe 4 / Phase 5: Projekte (02.12.2026): **TESTED** (Skript-Modell); echtes Gratis-Modell nach Deploy
- Entscheid Betreiber 02.12.: OpenHands/OpenClaw warten auf ein neues Gerät; erst alles andere fertigstellen (Etappen 4–7).
- **Ziel des Betreibers (02.12.):** selbst grosse Agenten bauen (Coder, Recherche, Video) und Schwärme mit festen Rollen (Planer, Architekt, Builder, Bug-Fixer, Prüfer) am selben Ergebnis.
- Nächste Etappe: 5 = Schwarm mit Rollen und Rückgabe-Schleife (Prüfer → Bug-Fixer), Werkzeug-Fabrik (Phase 6), Agenten-Baukasten mit Vorlagen (Video nur Bearbeitung mit ffmpeg; KI-Videoerzeugung kostet, nur auf ausdrücklichen Wunsch).

## Worker für OpenHands + OpenClaw (01.12.2026): **TESTED** (lokal; OpenClaw nur Ersatz-Gateway)
- Ein Befehl richtet auf einem zweiten Server OpenHands und OpenClaw ein. Oracle war ausgebucht; Empfehlung: zweites DigitalOcean-Droplet (Betreiber entscheidet über Kosten).

## Offene Blocker
| Blocker | Wirkung | Was es braucht |
|---|---|---|
| Kein Gratis-Modell-Schlüssel in der Entwicklungsumgebung | Phase-2-Kriterium „echte Gratis-Anfrage“ | Einen Gratis-Schlüssel (z.B. Groq, Gemini oder OpenRouter) als Umgebungs-Credential **oder** den Test auf dem Server/Worker ausführen |
| Node 24 für OpenClaw nicht verfügbar | Echter OpenClaw-Test (Phase 4) | Node ≥ 24.16 auf dem Worker-PC/Server oder das offizielle Container-Image |
| 4-GB-Server | OpenHands/OpenClaw nicht auf dem Server | Oracle-Worker (DEPLOYMENT 2a), auf echter VM noch nicht getestet |

## Nächster Schritt (für eine neue Sitzung)
**31.12.2026: Premium-Builder fertig (Branch, Deploy wartet auf Freigabe).** Nach dem Deploy mit dem Betreiber einen echten Bau mit DeepSeek durchspielen (Zentrale → 🚀 Builder). Danach dauerhafte Daten für Live-Produkte (Speicher auf dem Server statt nur im Browser) und einen stärkeren Modell-Modus für grosse Bauten (nur mit Budget-Freigabe). Betreiber-Wunsch: keine einfachen Einzel-Agenten vorschlagen, nur Premium-Fähigkeiten.
**31.12.2026: Telegram-Steuerung, Agent online, Laden fertig (Branch, Deploy wartet auf Freigabe). Agenten mitnehmen und die Agenten-App sind deployed (eac21fa).** Nach dem Deploy mit dem Betreiber durchspielen:
1. Telegram `/team`, `/an Atlas …`, Knopf „Erlauben“.
2. In der Zentrale beim Agenten „🌐 Rund um die Uhr online“, Link auf dem Handy öffnen.
3. „🛒 Verkaufen“ mit einem echten Stripe Payment Link (Weiterleitung auf die Download-Adresse) einmal testen.

Status: Telegram (lokaler Bot-API-Testserver), Link und Laden sind automatisch getestet; mit echtem Telegram und Stripe ist noch nichts getestet.
**31.12.2026: Agenten mitnehmen fertig (Branch, Deploy wartet auf Freigabe).** Nach dem Deploy: einen Agenten als Programm laden und mit echtem Schlüssel einmal laufen lassen.
**31.12.2026: 3D-Welt-Upgrade fertig (Branch, Deploy wartet auf Freigabe):** Welt → Firma antippen → „👑 Jetzt starten“ macht daraus eine echte Agenten-Firma. Nach dem Deploy mit dem Betreiber einmal durchspielen.
**31.12.2026: Gründer-CEO fertig (Entwicklungsbranch, nicht deployt).** Nach dem Deploy: Kunde „Mein Imperium“ mit Vorlage `gruender` anlegen, Auftrag „Entwickle 5 Software-Ideen, prüfe sie und schlag die beste zur Gründung vor“, Ergebnis auf der Seite „Gründer“ prüfen.
**30.12.2026 (3): Erster echter Erfolg.** Der Betreiber hat den DeepSeek-Schlüssel eingetragen (gültig) und eine Testmission laufen lassen: fertig nach ca. 5 Minuten, ohne Abbruch (mit echtem Dienst getestet, Angabe des Betreibers; Protokoll-Screenshot steht noch aus). Nächster Schritt: grössere Mission (mehrere Dateien, Tests), Modell-Zählung im Auftrag prüfen.
**30.12.2026 (2): DeepSeek als Standard für Agenten (CHF 1/Tag), mit Freigabe des Betreibers deployt.** Greift, sobald der Betreiber den DeepSeek-Schlüssel im Lab einträgt. Nächster Schritt: Werkstatt-Auftrag mit Kai laufen lassen und das Protokoll prüfen (Modell-Zählung zeigt, ob DeepSeek antwortet).
**30.12.2026: Zuverlässigkeit mit Gratis-Modellen (JSON-Reparatur, Werkzeugnamen, Schleifen, lange Dateien, JSON-Modus, Code-Kette) + „Startklar?“ fertig, nicht deployt.** Nächster Schritt: nach dem Deploy einen echten Werkstatt-Auftrag mit Kai laufen lassen und das Protokoll auswerten (welches Modell, wie viele Schritte, Fehler).
**26.12.2026: Agent DNA deployt (main = d42d6a1). Voraussetzungsprüfung „Startklar?“ fertig (Entwicklungsbranch, nicht deployt).** Nächster Schritt laut `docs/SUPER_AGENT_BESTAND.md`: Abnahmetests 3/9, danach Phase 3 (Coding-Agent: Rücksprung-Knopf für Versionen, Sicherheitsprüfung).
**24.12.2026: Agent DNA fertig (Entwicklungsbranch, nicht deployt).** Nächster Schritt laut `docs/SUPER_AGENT_BESTAND.md`: Fabrik-Voraussetzungsprüfung (Phase 2), danach Abnahmetests 3/9.
**24.12.2026: Gehirn + Pause/Fortsetzen deployt mit Freigabe: main = e2fec28.** Nächster Schritt: **Agent DNA** (versionierte Agentenprofile, Vergleich, Rollback; Phase 2/7, Abnahme 14).
**23.12.2026: Auftrag „Super Agent Architecture“.** Bestandsaufnahme: `docs/SUPER_AGENT_BESTAND.md`. Erledigt: Pause/Fortsetzen (Phase 1, noch nicht deployt). Nächste Kernfunktionen laut Bestandsaufnahme: (1) echter Modell-Test auf dem Server, (2) Agent DNA mit Versionen und Rollback, (3) Factory prüft Voraussetzungen, (4) Gedächtnisebenen, (5) Tests für Abnahme 3 und 9.
**23.12.2026: Kontext-Deckel + DeepSeek deployt mit Freigabe: main = fa8fdf1.** Nach Freigabe: Werkstatt-Test wiederholen.
**22.12.2026: DeepSeek eingebaut (Entwicklungsbranch, noch nicht deployt).** Nach Deploy-Freigabe: Betreiber trägt Schlüssel unter Lab → KI-Schlüssel ein, schaltet in der Zentrale → Modelle PREMIUM ein, Freigabe `deepseek` / `deepseek-*` / Budget CHF 1/Tag / Preis 1.5, wählt beim Agenten Kai das Modell `deepseek`. Danach Werkstatt-Test wiederholen.
**21.12.2026: Produktion = 712716a (deployt mit Freigabe), Docker-Sandbox auf dem Server ok.** Erster echter KI-Lauf (Werkstatt, Kai, „Notiz-App“) brach nach den ersten Dateien mit „Kein Modell hat geantwortet“ ab (Gratis-Anbieter kurz überlastet). Behoben (Lauf wartet bis ca. 6 Minuten, Protokoll nennt Anbieter/Status), **deployt 22.12.2026 mit Freigabe: main = 53d3f3e**. Nächster Schritt: den Test wiederholen und die Protokoll-Warnungen (Anbieter/Status) auswerten.
**Project Singularity (Auftrag 17.12.2026):** Stand der 19 Abnahmetests in `docs/NEMESIS_ACCEPTANCE_TESTS.md`. Fertig: Phase 2 Kern „Finish My Project“ (`app/agenten/mission.js`: Project Doctor, Infinity Loop, Quality Guardian; Seite „Missionen“). Nächste Aufgaben in dieser Reihenfolge: (1) Agent-Lebenszyklus-Status + Heartbeat-Anzeige in Mission Control (Phase 1 Rest), (2) Eternal Memory mit Gedächtnisarten + Neustart-Test (TEST 05), (3) Hive Mind: strukturierte Nachrichten (TEST 07), (4) Agent DNA/Versionen + Evolution-Vergleich mit Rollback (TEST 14), (5) Multiverse (TEST 15), (6) Watcher (TEST 16), (7) Company Genesis (TEST 17), (8) Academy (TEST 19), (9) Singularity Core (TEST 18). Blocker: kein KI-Schlüssel, Deploy nur mit Freigabe.
**Verbindlich ab 01.12.2026: `docs/FAHRPLAN.html` (7 Etappen, keine neuen Kosten, Werkbank = Laptop des Betreibers über WSL).** Etappe 1 zuerst: Deploy-Freigabe, dann Worker auf dem Predator.
0a. Deploy-Freigabe für den Worker mit OpenClaw abwarten; dann Droplet anlegen lassen, Befehl ausführen, beide Verbindungstests, Ergebnis in TEST_REPORT.
0. Nach dem nächsten Installer-Lauf: Gast-Chat-Link von aussen öffnen (Sperre-Fix prüfen). Sobald der Betreiber die Oracle-VM hat: Befehl ausführen lassen, Ergebnis (ARM!) in TEST_REPORT eintragen.
1. **Phase 2 abschließen:** Einen offiziellen Gratis-Anbieter verbinden (Schlüssel z.B. Groq/Gemini/OpenRouter in Lab → KI-Schlüssel, oder in OmniRoute), dann in der Zentrale unter Modell-Bibliothek „Testen“ drücken. Bei Erfolg Phase 2 → COMPLETED.
2. **Phase 3: OpenHands Engine.** Adapter `integrationen/openhands.js` erweitern um (alle Endpunkte stehen in `docs/integrationen/openhands-endpunkte.md`):
   - `POST /api/conversations`: `workspace` = isolierter Projektordner; `agent_settings.llm` mit `base_url` auf OmniRoute `/v1` und einem freigegebenen Gratis-Modell; kein Bezahl-Schlüssel.
   - `POST …/run`, `/pause`, `/interrupt`, `GET …/events` (Live-Protokoll), `GET …/git/diff`, Datei-Download.
   - Neues Engine-Werkzeug `openhands_auftrag` (Art „ausfuehren“, eigene Freigabestufe), Ergebnis (Diff, Tests) im Auftrag anzeigen, Abbruch über den Notaus.
   - Vorher prüfen: Laufzeit `local` vs. Docker-Workspace (Sicherheitsbefund I1); Agent Server nur auf einem Worker.
   - Test mit dem echten Agent Server (läuft lokal mit `OH_SESSION_API_KEYS_0`). Ein Modell für einen echten Auftrag braucht einen Gratis-Schlüssel, sonst BLOCKED dokumentieren.
