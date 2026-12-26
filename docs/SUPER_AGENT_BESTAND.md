# Super Agent Architecture: technische Bestandsaufnahme (23.12.2026)

Auftrag: „NEMESIS EMPLOYEE – SUPER AGENT ARCHITECTURE“ (12 Phasen, 10 Abnahmetests).
Grundlage: Code auf dem Entwicklungsbranch, `npm test` (22 Testdateien), Produktion `main` = fa8fdf1.

Legende: **✅ funktioniert** (automatisch getestet) · **🧪 getestet mit Skript-Modell** (Werkzeuge, Dateien und Docker-Sandbox echt, KI-Antworten vorgegeben) · **⏳ teilweise** · **🖥 nur Oberfläche** · **❌ fehlt** · **⛔ blockiert** (Voraussetzung fehlt)

**Wichtigste Einschränkung:** Mit einem echten KI-Modell ist noch kein Auftrag nachweislich bis zum Ende gelaufen. Der erste echte Lauf auf dem Server (21.12.) brach nach den ersten Dateien ab. Zwei Ursachen sind behoben und deployt (Geduld bei Überlastung, Kontext-Deckel). Die Wiederholung des Tests steht aus. Deshalb ist **kein Agent produktionsreif**.

## Phase 1: Autonomous Agent Runtime (`app/agenten/engine.js`)
| Baustein | Stand | Nachweis |
|---|---|---|
| Goal System, Task Planner | ✅ 🧪 | Analyse + Plan (3–12 Schritte) vor jedem Lauf |
| Reasoning Engine, Tool Executor | ✅ 🧪 | Schleife plan → act → check → correct, 34 echte Werkzeuge |
| Context Manager | ✅ | Kontext-Deckel seit 23.12. (`engine.test.js` „Kontext bleibt klein“) |
| State Manager, persistente Warteschlange, Checkpoints | ✅ | jeder Schritt wird gespeichert, Wiederaufnahme nach Neustart (`engine.test.js`, `mission.test.js` TEST 04) |
| Memory Engine | ⏳ | Gedächtnis pro Agent, Lektionen, Firmenwissen; keine Gedächtnisarten (siehe Phase 6) |
| Error Recovery | ✅ | Werkzeugfehler gehen an das Modell zurück, Wiederholung bei Modell-Überlastung, Abschlussprüfung (Build/Tests) |
| Ergebnisvalidierung | ✅ 🧪 | Abschlussprüfung, Selbstprüfung (CEO), Quality Guardian (Missionen) |
| Pause / Resume / Stop | ✅ **neu 23.12.** | Stop gab es schon. Pause/Fortsetzen durch den Menschen ist jetzt gebaut: `engine.pausiere/setzeFort`, API `/laeufe/<id>/pause` und `/fortsetzen`, Knöpfe in der Auftragsansicht. Test: Pause mitten im Modellaufruf, Neustart hält die Pause, Fortsetzen ohne doppelte Schritte |
| Ressourcen- und Kostenlimits | ✅ | Schritte, KI-Aufrufe, Werkzeuge pro Lauf; Tageslimits und CHF-Limit pro Mandant; Kontingent-Pause |
| Worker-Infrastruktur für Hintergrundaufträge | ⏳ | Läufe laufen im Server-Prozess, Code nur in der Docker-Sandbox. Externer Worker (OpenHands/OpenClaw) gebaut, aber ⛔ (kein zweiter Rechner) |

## Phase 2: Agent Factory und Agent DNA
| Baustein | Stand | Nachweis |
|---|---|---|
| Profil aus Beschreibung (Rolle, Werkzeuge, Rechte, Modell) | ✅ 🧪 | `generator.js`, `generator.test.js` |
| Fehlende Voraussetzungen anzeigen | ✅ 🧪 neu 26.12. | `engine.voraussetzungen()`: KI-Modell (echte Prüfung des Servers: Schlüssel, Kosten-Gate, Modus), Docker-Sandbox, OpenClaw, SMTP, Firmenwissen, Team, Freigaben, Notaus, gestoppter Kunde; mit Abhilfe. Karte „Startklar?“ im Avatar Studio (auch für Generator-Entwürfe). `voraussetzungen.test.js` |
| Versionierte Agent DNA | ✅ neu 24.12. | `app/agenten/dna.js`: jede Änderung = Version, Aufträge merken ihre Version, Bilanz und Vergleich pro Version, Rückkehr (Gehirn bleibt). Reiter „🧬 DNA“. |
| Eigene Arbeitsumgebung | ✅ | Projektordner pro Mandant/Projekt, Sandbox-Container pro Befehl |

## Phase 3: Premium Coding Agent (Vorlage „Kai“)
| Fähigkeit | Stand |
|---|---|
| Dateien, Code bearbeiten, Code suchen, Terminal (Sandbox), npm, Build, Tests, Vorschau, Versionen speichern, Git-Import, ZIP | ✅ 🧪 (`coder-e2e.test.js`: echte Docker-Sandbox, npm install, Build, Tests, Start) |
| Browser-Tests | ⏳ Werkzeuge `browser_lesen/handeln` gibt es nur über den OpenClaw-Worker (⛔) |
| Datenbank | ⏳ nur das, was in Node ohne Zusatzdienst geht (z. B. SQLite-Datei über npm) |
| Sicherheitsprüfung | ⏳ `npm audit` über `befehl` möglich, kein eigener Ablauf |
| Git-Push, Deployment zu Providern | ❌ |
| Wiederherstellung früherer Versionen | ⏳ `version_speichern` (lokales git in der Sandbox); kein Rücksprung-Knopf |
| Mit echtem Modell | ⛔/offen: erster Lauf abgebrochen, Ursachen behoben, Wiederholung ausstehend |

## Phase 4: Project Doctor und Infinity Loop (`mission.js`)
✅ 🧪: Analyse, Reparaturaufträge mit echter Prüfausgabe, Stopp bei Limit, Stagnation, Notaus. Tests `mission.test.js` 02/03/04/09. Sicherheitsanalyse im Doctor: ❌.

## Phase 5: Universal Tool System
| Baustein | Stand |
|---|---|
| Einheitliche Werkzeugdefinition (Art, Timeout, Rechte, Audit) | ✅ (`W` in `engine.js`, `entscheide()` bei jedem Aufruf) |
| Formales Ein-/Ausgabeschema pro Werkzeug | ⏳ nur Argumentbeschreibung als Text |
| Terminal, Dateien, Git (Import), Webrecherche, Dokumente, Automationen | ✅ |
| Browser | ⏳ nur über OpenClaw-Worker (⛔) |
| MCP, Datenbanken, Bild/Video/Audio | ❌ |
| Tool Forge (bauen, isoliert testen, Freigabe) | ✅ 🧪 (`werkzeugfabrik.test.js`) |

## Phase 6: Eternal Memory
✅ **neu 23.12.: Gehirn** (`app/agenten/gehirn.js`): Ebenen Wissen, Erfahrung, Strategien, Fehler & Lösungen, Vorlieben, Projektwissen; automatisches Lernen aus echten Läufen; Abruf nach Relevanz bei jedem Auftrag + Werkzeug `gehirn_fragen`; Schwärzen von Zugangsdaten; Bearbeiten/Löschen/Export in der Zentrale. Abnahme 05 bestanden (`gehirn.test.js`). Firmenwissen (Mandant) und Lektionen bleiben zusätzlich bestehen. Offen: Kurzzeitgedächtnis ist der Lauf-Kontext (kein eigener Speicher), semantische Suche nur über Stichworte (keine Embeddings).

## Phase 7: Evolution Engine und Academy
⏳: Verbesserung durch Gedächtnis und Lektionen (Ebene 1). ❌: Workflow-Optimierung mit Messung, Evaluation mit Standardaufgaben, Versionsvergleich. Modelltraining: **findet nicht statt** und wird nicht so bezeichnet.

## Phase 8: Hive Mind
⏳ 🧪: Delegation an Teammitglieder (Rechte werden geschnitten, nie erweitert), Projekte mit Plan → Team → Gesamtergebnis (`projekte.test.js`). ❌: strukturierte Agent-zu-Agent-Nachrichten, Konfliktmanagement.

## Phase 9: Model Router (`nemesis-app.js rotiere()`, `modelle/router.js`)
✅: Gratis-Rotation über 9 Anbieter, Failover, Kosten-Gate (nie automatisch bezahlt), Kontingente, Budget, DeepSeek optional, Leistungstest pro Modell (JSON). ⏳: Testergebnis wird bei der Modellwahl noch nicht erzwungen.

## Phase 10: Security Core
✅: Docker-Sandbox ohne Netz, Rollen, Tresor (AES-256-GCM), Audit mit Hash-Kette, Limits, Notaus, Mandantentrennung (`zentrale-http.test.js` Test 8), Prompt-Injection-Sperre, Freigaben für destruktive/externe Aktionen.

## Phase 11: Mission Control (`zentrale.html`)
✅: Aufträge live (Protokoll, Werkzeug, Modell, Zähler), Freigaben, Stopp, **Pause/Fortsetzen (neu)**, Missionen, Projekte, Audit, mobil 375 px (`mobil.test.js`).

## Phase 12: Kommerzielle Infrastruktur
⏳: Kundenkonten (Mandanten) mit eigenem Zugang, Vorlagen, Limits, Export/Löschen, Kontaktformular für Websites, Stripe-Grundlagen im Lab. ❌: Tarife/Lizenzen in der Zentrale, Marketplace, öffentliche API mit Schlüsseln pro Kunde, Website-Chat-Widget für Zentrale-Agenten. Lizenzprüfung aller Abhängigkeiten: keine npm-Abhängigkeiten. Modell-Lizenzen: vor Verkauf prüfen (offen).

## Abnahmetests
| Nr. | Test | Stand |
|---|---|---|
| 1 | Coding-Agent erstellt lauffähige Anwendung | 🧪 `coder-e2e.test.js`; mit echtem Modell offen |
| 2 | Project Doctor behebt eingebauten Fehler | 🧪 `mission.test.js` TEST 02 |
| 3 | Research-Bericht mit überprüfbaren Quellen | ⏳ Werkzeug `web_lesen` echt; kein eigener Test |
| 4 | Fehlgeschlagener Tool-Aufruf wird korrekt behandelt | ✅ `engine.test.js` (Werkzeugfehler → Korrektur) |
| 5 | Zwei Agenten übergeben reale Ergebnisse | 🧪 `projekte.test.js`, Delegation in `engine.test.js` |
| 6 | Unterbrochener Auftrag nach Neustart fortsetzen | ✅ `engine.test.js` (Neustart, **Pause → Neustart → Fortsetzen**), `mission.test.js` TEST 04 |
| 7 | Unautorisierter Tool-Aufruf unmöglich | ✅ `engine.test.js` (Rechte-Matrix, Sperre) |
| 8 | Kundendaten getrennt | ✅ `zentrale-http.test.js` Test 8 |
| 9 | Fehlende Fähigkeit melden statt erfinden | ⏳ Regel im Systemprompt + gesperrte Werkzeuge werden gemeldet; kein eigener Test |
| 10 | Überprüfbares Endprodukt | 🧪 `coder-e2e.test.js` (Vorschau läuft wirklich) |

## Benötigte Infrastruktur
- Heute ausreichend: der bestehende Server (4 GB) mit Docker und Gratis-Modellen, optional DeepSeek.
- Für OpenHands/OpenClaw (Browser, grössere Builds): ein zweiter Rechner oder ein grösserer Server (⛔, vom Betreiber zurückgestellt).
- Kein privater Laptop dauerhaft nötig.

## Nächste fehlende Kernfunktionen (Reihenfolge)
1. Echter Modell-Test des Coding-Agenten auf dem Server (Abnahme 1/10 mit echtem Modell).
2. ~~Agent DNA~~ erledigt (24.12.).
3. Agent Factory: fehlende Voraussetzungen prüfen und anzeigen (Sandbox, Schlüssel, Modell, Worker).
4. ~~Gedächtnisebenen~~ erledigt (Gehirn, 23.12.).
5. Eigene Tests für Abnahme 3 und 9.
