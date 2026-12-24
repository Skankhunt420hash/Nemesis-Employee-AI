# Project Singularity: Abnahmetests (Stand 17.12.2026)

Legende: ✅ bestanden (Test-Datei) · 🧪 bestanden mit Skript-Modell (Werkzeuge, Dateien, Sandbox echt; KI-Antworten vorgegeben) · ⏳ teilweise · ❌ noch nicht umgesetzt · ⛔ BLOCKED (Voraussetzung fehlt)

**Übergreifender Blocker:** Kein KI-Modell-Schlüssel in der Entwicklungsumgebung. Jeder Test mit „echtem KI-Aufruf“ ist bis dahin höchstens 🧪. Mit Schlüssel (oder nach Deploy auf dem Server mit Gemini/Groq) laufen dieselben Abläufe mit echtem Modell.

| Nr. | Test | Stand | Nachweis |
|---|---|---|---|
| 01 | Agent erstellt kleines Softwareprojekt mit erfolgreichem Build | 🧪 | `tests/coder-e2e.test.js` (echte Docker-Sandbox, npm install, Build, Tests, Start) |
| 02 | Fehlerhaftes Testprojekt analysieren, reparieren, Tests grün | 🧪 | `tests/mission.test.js` TEST 02 (Project Doctor + Reparaturauftrag mit echter Prüfausgabe) |
| 03 | Mehrere Anforderungen ohne neue Nutzereingabe | 🧪 | `tests/mission.test.js` TEST 03 |
| 04 | Neustart während der Ausführung, Wiederaufnahme ohne doppelte Seiteneffekte | 🧪 | `tests/mission.test.js` TEST 04; Projekte/Läufe: `projekte.test.js`, `engine.test.js` |
| 05 | Erfahrung speichern, nach Neustart abrufen | ✅ 🧪 | `tests/gehirn.test.js` TEST 05 (Gehirn: lernt aus echtem Lauf, Neustart, nächster Auftrag erhält die Erinnerungen; Gegenprobe rot) |
| 06 | Agent entwickelt harmloses Tool, besteht Tests, wird registriert | 🧪 | `tests/werkzeugfabrik.test.js` |
| 07 | Zwei Agenten tauschen Nachrichten und bearbeiten eine Aufgabe | ⏳ | Delegation und Projekte (`projekte.test.js`); strukturierte Nachrichtentypen (REQUEST/RESPONSE …) ❌ |
| 08 | Agent Factory erzeugt Spezialagenten, der eine Testaufgabe ausführt | ⏳ | Generator (`generator.test.js`); Ausführung des erzeugten Agenten in einem Test fehlt |
| 09 | Quality Guardian verweigert COMPLETED bei fehlschlagendem Pflichttest | ✅ 🧪 | `tests/mission.test.js` TEST 09 (+ Gegenprobe: Guardian manipuliert → alle Tests rot) |
| 10 | Schreiben ausserhalb des Workspaces wird technisch blockiert | ✅ | `engine.test.js` (Pfad-Ausbruch), `sichererPfad()` |
| 11 | Ressourcenlimit erreicht → Auftrag pausiert | ✅ | `engine.test.js` (Kontingent-Pause), Tageslimits; Missionen: Iterationslimit → blockiert |
| 12 | Mission Control zeigt echten Status und echte Daten | ⏳ | Zentrale (Aufträge, Projekte, Missionen, Freigaben, Audit) liest nur Backend-Daten; `mobil.test.js`, `oberflaeche.test.js`; eigener Datentreue-Test fehlt |
| 13 | Bestehende Tools und 3D-Welt funktionieren | ✅ | `start-stack.test.js` (Welt-Route, Lab), alle 32 Werkzeuge erhalten |
| 14 | Evolution Engine: zwei Agentenversionen vergleichen, Rollback | ✅ 🧪 | `tests/dna.test.js` (Agent DNA: Versionen, Bilanz pro Version aus echten Aufträgen, Vergleich, Rückkehr; Gegenprobe rot), API + Browser |
| 15 | Multiverse Thinking: zwei isolierte Lösungsansätze | ❌ | |
| 16 | Projekt-Watcher erkennt Fehler und erzeugt Reparaturaufgabe | ❌ | Grundlage vorhanden (Automationen + Missionen) |
| 17 | Company Genesis erzeugt echtes Produktartefakt ohne fiktive Umsätze | ❌ | |
| 18 | Singularity Core verbessert isolierte Plattform-Kopie | ❌ | |
| 19 | Agent Academy bewertet praktische Prüfung, speichert Qualifikation | ❌ | |

Testlauf 17.12.2026 mit Docker: `npm test` 110 bestanden / 0 fehlgeschlagen / 3 übersprungen (externe Dienste); Browser-Tests 2/2.
