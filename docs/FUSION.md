# Fusion: Gegenüberstellung der 5 Projekte (Stand 10.12.2026)

Ziel: **ein** Prototyp, der die besten fertigen Teile aller Projekte vereint.
Grundlage: Code und Doku der Repositories auf Branch `claude/festive-mendel-4vbb1j`. Diese Gegenüberstellung beruht auf **Code-Review und Projektdoku**. Nichts davon wurde für dieses Dokument neu ausgeführt oder getestet.

## 1. Ausgangslage

| Projekt | Technik | Stand | Rolle in der Fusion |
|---|---|---|---|
| **Nemesis-Employee-AI** | JavaScript, Node ≥ 18, JSON-Dateien, keine Abhängigkeiten | Masterplan Phase 1 fertig, Phase 2 getestet; Zentrale, Engine, Sandbox, Betriebe, Telegram, Code-Schmiede | **Hauptsystem** (Regel 1 in `CLAUDE.md`: keine zweite Agentenplattform) |
| **OmniBrain** | TypeScript, Node ≥ 22.18, SQLite (`node:sqlite`), keine Abhängigkeiten | Phase 1 + 2 fertig, 72/72 Tests (nur mit Mock-Modellen) | **Spender**: Funktionen werden übernommen und nach JavaScript übertragen |
| **OpenHands** | Python + React (Upstream-Projekt) | Fertiges Fremdprojekt | **Angeschlossener Dienst** (Masterplan Phase 3), läuft auf dem Worker, nicht im Server |
| **Open-Claw** | – | Nur eine README | Nichts zu übernehmen. Das echte OpenClaw wird als Dienst angebunden (Phase 4) |
| **Nemesis-Ultra-…-chat-bot** | – | Leer, kein Commit | Nichts zu übernehmen |

### Wichtigste technische Hürde
Nemesis läuft ab Node 18 und speichert in JSON-Dateien. OmniBrain braucht Node 22.18 (TypeScript direkt, `node:sqlite`). Deshalb gilt:
- OmniBrain-Code wird **nicht** kopiert, sondern **nach CommonJS-JavaScript übertragen**: Typen entfernen, `import` → `require`, SQLite → JSON-Dateien im Mandantenordner.
- Erst wenn feststeht, dass der Server Node ≥ 22 hat, kann man über eine echte Datenbank nachdenken. Das ist eine eigene Entscheidung und gehört nicht zum Prototyp.

## 2. Gegenüberstellung pro Bereich

Legende: **N** = Nemesis behalten · **O→N** = aus OmniBrain übernehmen · **N+O** = Nemesis behalten, einzelne Teile aus OmniBrain ergänzen · **–** = nicht übernehmen

| Bereich | Nemesis-Employee-AI | OmniBrain | Entscheidung | Begründung |
|---|---|---|---|---|
| Agenten-Runtime | `engine.js`: Werkzeuge, Rechte (5 Modi + Autonomie 0–3), Freigaben, Notaus, Audit, Mandanten | 8 Rollen mit Prompt und Werkzeug-Allowlist | **N+O** | Nemesis-Engine ist mächtiger (echte Werkzeuge, Sandbox). Die 8 OmniBrain-Rollen werden **Mitarbeiter-Vorlagen** (passt zu Phase 8 „12 Vorlagen“). |
| Orchestrierung (mehrere Agenten) | Delegation mit Rechte-Schnittmenge; kein Plan, keine Abhängigkeiten, Doppel-Lauf nach Neustart möglich | `orchestrator.ts`: Commander-Plan (validiert, azyklisch, max. 8 Schritte), Vorlagen, echte Parallelität, Budgets pro Mission, genau eine QA-Nachbesserung, Neustart idempotent (mit SIGKILL getestet) | **O→N** | Größter Gewinn. Deckt den Kern von Masterplan Phase 5 ab. |
| Modell-Router / Kosten | `modelle/router.js`: FREE/LOCAL/PREMIUM/AUS, Kosten-Gate, OmniRoute-Katalog, Anfrage-Protokoll (mit echtem OmniRoute getestet) | `router.ts` + `registry.ts`: Aufgabenerkennung (code/reasoning/…), Gratis-Anbieter automatisch erkennen (NVIDIA NIM, Groq, Mistral), Modellfamilien-Ranking | **N+O** | Kosten-Gate von Nemesis bleibt (strenger, echt getestet). Übernommen werden Aufgabenerkennung und Familien-Ranking. Die automatische Gratis-Erkennung wird nur übernommen, wenn sie mit der Regel „unbekannter Preis = kostenpflichtig“ vereinbar ist. |
| Lokale Modelle | LOCAL-Modus (Ollama/LM Studio als Anbieter) | `local.ts`: Model Store (Katalog kleiner Modelle, Download mit Fortschritt über die dokumentierte Ollama-API) | **O→N** | Bequemer Weg zu kostenlosen Modellen ohne Schlüssel. Sinnvoll erst auf dem Worker, nicht auf dem 4-GB-Server. |
| Model Forge (Fusion) | – | `fusion.ts`: 2–4 Gratis-Modelle antworten parallel, ein Richter-Modell baut die beste Antwort; virtuelles Modell `fusion/<slug>` | **O→N** | Einzigartig. Standardmäßig aus. Kostet mehrere Gratis-Anfragen pro Antwort (Kontingente). |
| Arena | Lab-„Arena“ ist nur Prompt-Text | `arena.ts`: mehrere Gratis-Modelle parallel, Abstimmung fließt in den Router | **O→N** | Ersetzt die Prompt-Arena durch eine echte. Liefert Daten für das „lernende Gehirn“. |
| Werkzeuge / Sandbox | Docker-Sandbox (ohne Netz standardmäßig), Build/Test/Git, Vorschau, Web, Office, OpenClaw | 15 Werkzeuge, Workspace-Pfadgrenzen (kein `..`, keine Symlinks, kein `.git`), Tests ohne Shell | **N+O** | Nemesis-Sandbox bleibt (stärkere Isolation). Pfadprüfung (Symlink, `.git`) wird verglichen und ggf. ergänzt. |
| Prompt-Injection-Schutz | Sperre nach Web-Zugriff (Telegram), Rechteprüfung `entscheide()` | Fremdinhalte als `<untrusted>`-Daten markiert, verdächtige Inhalte protokolliert, getestet mit präparierter Datei | **O→N** | Kleine, wirksame Ergänzung für alle Werkzeugergebnisse der Engine. |
| GitHub | ❌ fehlt (nur APK-Export mit Token) | `github.ts`: Repos einzeln freigeben, Klonen (Token im Header), Branch/Commit, Push und Entwurfs-PR nur nach Freigabe, Standardbranch gesperrt | **O→N** | Fehlt in Nemesis ganz; wird für Phase 3 (OpenHands-Ergebnis als PR) gebraucht. Token in den Tresor. |
| Gedächtnis | Pro Agent max. 100 Notizen, letzte 15 im Prompt, Wissensbasis mit Wortsuche | `memory.ts`: Langzeit-/Projektwissen, Suche, **sensible Daten werden erkannt und nie in den Prompt gegeben**, Agentenwissen erst nach Bestätigung, Export | **O→N** (ohne SQLite) | Erkennung sensibler Daten und „erst nach Bestätigung“ sind wichtige Schutzregeln. Suche zunächst als einfache Wortgewichtung über JSON. |
| Lernen / Selbstverbesserung | Geplant (Phasen 6/7) | Bewertungen 1–5, Statistik je Rolle und Modell, Bonus im Router, Missionen als Workflow speichern | **O→N** | Echter, ehrlicher Teil des „lernenden Gehirns“ (kein Training). |
| Systemstatus / Diagnose | Systemstatus mit Messwerten, Reparaturen, Selbstheilung alle 2 min | `doctor.ts`: zusätzlich wiederkehrende Fehler, Backups, Freigaben-Stau, Container (lesend) | **N+O** | Einzelne Prüfungen aus dem Doctor ergänzen. |
| Backup | Ordnerkopie | `backup.ts`: Snapshots, Export/Import, Restore-Skript | **O→N** (angepasst) | Backup von `sync-data/` mit Export/Import. |
| Externe API | Zentrale-API mit Mandanten-Token | `apiv1.ts`: versionierte API, Bearer-Keys als Hash, 6 Scopes, OpenAPI | später | Nützlich für Phase 8, nicht für den Prototyp. |
| Login | Zugangspfad `/k/<Zugang>/` + Tokens | scrypt-Passwort, Sessions, Login-Sperre | später, eigene Entscheidung | Login-Änderung betrifft die Produktion direkt. Nur mit ausdrücklicher Freigabe. |
| OpenClaw | Adapter in der Integrationsverwaltung (Vertragstests) | Adapter + **harte Sperrliste** + Installationsvorlage (`docs/OPENCLAW.md`) | **N+O** | Sperrliste und Installationsvorlage übernehmen. |
| Code-Tab (Claude Code) | Code-Schmiede + Docker-Builder | `code.ts`: Claude Code mit `bypassPermissions` | **–** | Sicherheitsrisiko (eigener Bericht von OmniBrain, Restrisiko 4); OpenHands deckt das ab (Phase 3). |
| Oberfläche | Zentrale (Handy-App installierbar), Nemesis Lab | PWA: Dashboard, Chat, Swarm Control mit Live-Team-Status, Hub, Forge | **N+O** | Zentrale bleibt. Neue Bereiche „Missionen/Team“, „Forge“, „Arena“, „Gedächtnis“ nach OmniBrain-Vorbild, 375-px-tauglich. |
| Nur in Nemesis | Telegram, Betriebe (Restaurant/Shop), Stripe, Code-Schmiede, Welt, Office, Mandanten | – | **N** | Bleibt unverändert. |
| OpenHands | Integrationsadapter, Worker-Relay (echt getestet mit Agent Server 1.64.0) | – | **N** (Phase 3 fortsetzen) | Wird als Dienst gesteuert, nicht eingebettet. |

## 3. Reihenfolge für den Prototyp

Jeder Schritt ist **standardmäßig aus**, einzeln abschaltbar, hat eigene Tests (`npm test`) und wird einzeln committet. Nichts geht auf `main`.

| # | Schritt | Quelle | Neues Modul (Vorschlag) | Warum diese Position |
|---|---|---|---|---|
| F1 | Prompt-Injection-Rahmen für Werkzeugergebnisse | `tools.ts` | in `engine.js` | Klein, schützt alles, was danach kommt |
| F2 | Gedächtnis 2.0 (sensible Daten, Bestätigung, Suche, Export) | `memory.ts` | `app/agenten/gedaechtnis.js` | Grundlage für Missionen und Lernen |
| F3 | Missionen: Commander-Plan, Abhängigkeiten, Parallelität, QA-Runde, Budgets, Neustart-fest | `orchestrator.ts`, `agents.ts` | `app/agenten/missionen.js` | Kern der „digitalen Firma“ (Phase 5) |
| F4 | 8 Rollen als Mitarbeiter-Vorlagen | `agents.ts` | in `engine.js` (Vorlagen) | Braucht F3 |
| F5 | GitHub-Anbindung (Freigabe pro Repo, PR nur nach Freigabe) | `github.ts` | `app/agenten/integrationen/github.js` | Braucht Phase 3 (OpenHands-Ergebnis → PR) |
| F6 | Aufgabenerkennung + Familien-Ranking im Router | `router.ts` | `modelle/router.js` | Bessere Modellwahl pro Rolle |
| F7 | Arena + Model Forge (Fusion) | `arena.ts`, `fusion.ts` | `app/agenten/modelle/forge.js` | Erst sinnvoll, wenn echte Gratis-Modelle verbunden sind (Blocker Phase 2) |
| F8 | Bewertungen, Statistik, Workflows | `orchestrator.ts` | `app/agenten/missionen.js` | Braucht F3 |
| F9 | Model Store (Ollama) | `local.ts` | `integrationen/ollama.js` | Nur auf dem Worker sinnvoll |
| F10 | Doctor-Prüfungen, Backup/Export | `doctor.ts`, `backup.ts` | Systemstatus | Abrundung |

## 4. Bekannte Grenzen (ehrlich)
- OmniBrain wurde **nie mit echten Modellen** getestet (nur Mock/Skript). Übernommene Teile erben diesen Stand, bis ein Gratis-Schlüssel da ist (offener Blocker aus Phase 2).
- Die Übertragung TypeScript → JavaScript ist Neuschreiben. Die OmniBrain-Tests müssen ebenfalls übertragen werden.
- OmniBrain als eigenständige App bleibt unberührt. Es läuft weiter, bis der Betreiber entscheidet, es abzuschalten.

## 5. Entscheidungen des Betreibers (12.12.2026)
1. Reihenfolge F1–F10 bestätigt, **mit Bedingung: nur bauen, was sicher gebaut werden kann.**
2. **OmniBrain wird nicht angefasst** und bleibt eine eigene App. Aus OmniBrain wird nur gelesen; übernommen werden Ideen, die in Nemesis neu geschrieben werden.
3. Die zwei leeren Repositories dürfen genutzt werden, müssen aber nicht. Stand: nicht genutzt (es gibt keinen Bedarf).

## 6. Baubarkeit (ehrliche Einschätzung)
„Gebaut“ heisst hier: Code fertig, in `npm test` automatisch getestet, ohne Bezahl-API. „Echt bewiesen“ heisst zusätzlich: mit einem echten KI-Modell oder Dienst gelaufen.

| Schritt | Hier vollständig baubar und testbar? | Was davon hängt an etwas Externem |
|---|---|---|
| F1 Fremddaten-Rahmen | ✅ ja, **erledigt** | nichts |
| F2 Gedächtnis | ✅ ja, **erledigt** | nichts |
| F3 Missionen | ✅ ja (Modell vorgeskriptet, wie die bestehenden Engine-Tests) | Qualität der Pläne mit einem echten Gratis-Modell: braucht Gratis-Schlüssel |
| F4 Rollen-Vorlagen | ✅ ja | wie F3 |
| F5 GitHub | ✅ ja gegen lokales Git und nachgebildete GitHub-API | echter Push/PR: braucht GitHub-Token des Betreibers |
| F6 Modellwahl | ✅ ja | – |
| F7 Arena / Forge | ✅ Mechanik ja | sinnvolle Antworten: mindestens 2 echte Gratis-Modelle (Gratis-Schlüssel) |
| F8 Bewertungen | ✅ ja | – |
| F9 Model Store (Ollama) | 🟡 Code ja, gegen nachgebildete Ollama-API | echter Download: Ollama auf dem Worker |
| F10 Diagnose/Backup | ✅ ja | – |

Fazit: Alle zehn Schritte lassen sich bauen und automatisch testen. **Nicht** garantierbar ist, wie gut die Agenten mit einem echten Gratis-Modell arbeiten, solange kein Gratis-Schlüssel verbunden ist (offener Blocker seit Phase 2). Das wird pro Schritt als 🧪A (automatisch getestet) und nicht als 🌐E ausgewiesen.
