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
| Workspace Manager | ✅ / Oberfläche ❌ | Projektordner pro Mandant |
| Artifact Manager | ⏳ (Dateien, Dokumente, Vorschau; ZIP-Export fehlt) | |
| Permission Manager | ✅ | `entscheide()` bei jeder Ausführung |
| Error Recovery | ✅ | Korrektur-Schleifen, Selbstheilung, Wiederaufnahme nach Neustart |
| Execution Logs | ✅ | Lauf-Protokoll + Audit mit Hash-Kette |
| Resource Management / Cost Control | ✅ | Limits pro Mandant/Agent/Lauf, Kosten-Gate, Budget 0 CHF |
| Human Approval | ✅ | Freigabe-Center, Telegram-Meldungen |
| Vollautomatik | ✅ | `automationen.js` |

## Fortschritt der Schritte

(wird laufend ergänzt)
