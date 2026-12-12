# Changelog

Alle Änderungen liegen auf dem Entwicklungsbranch `ccr-45791acd-iy1q1j`; `main` (Produktion) ist unverändert.

## 12.12.2026: Fusion F2, Gedächtnis 2.0
- Neu: `app/agenten/gedaechtnis.js` (Regeln aus OmniBrain `src/memory.ts`, neu geschrieben ohne Datenbank; OmniBrain unverändert): Erkennung sensibler Daten, gewichtete Suche, Prompt-Kontext.
- Engine: mit `politik.gedaechtnis2` (Standard **aus**) ist Gelerntes ein Vorschlag bis zur Bestätigung, sensible Notizen werden abgelehnt, sensibles Wissen wird nie ans Modell gegeben, Gedächtnis im Prompt passend zum Auftrag sortiert.
- API: `GET /m/<kunde>/agenten/<id>/gedaechtnis`, `…/export`, `POST …/gedaechtnis/<eintrag>` (bestätigen/ändern), `POST …/<eintrag>/loeschen`.
- Zentrale: Agent › Wissen & Gedächtnis mit Bestätigen/Zurücknehmen/Löschen/Export und Kennzeichnung sensibel; Schalter in Einstellungen › Betrieb.
- Tests: `tests/gedaechtnis.test.js` (7).

## 12.12.2026: Fusion F1, Fremddaten-Rahmen
- Engine: Werkzeugergebnisse optional als `<fremddaten>` eingerahmt (Idee aus OmniBrain, nach CommonJS übertragen; OmniBrain selbst unverändert). Verdächtige Inhalte → Protokoll, Audit, Freigabepflicht für Löschen/Aussen-Aktionen.
- Standard **aus**; Betreiber schaltet pro Kunde unter Einstellungen › Betrieb ein (`politik.fremdRahmen`).
- Zentrale: Protokolltyp „Verdacht auf Prompt-Injection“, Schalter in den Einstellungen.
- Tests: `tests/fremdrahmen.test.js` (5).

## 10.12.2026: Fusionsplan
- Neu: `docs/FUSION.md`, Gegenüberstellung von Nemesis-Employee-AI, OmniBrain, OpenHands, Open-Claw und Chat-Bot mit Übernahme-Reihenfolge F1–F10. Nur Dokumentation, kein Code geändert.

## 30.11.2026: Zentrale als Handy-App + robustere Worker-Installation
- **Neu:** Die Zentrale ist als App installierbar (Web-App-Manifest `zentrale/app.webmanifest`, Symbol, Knopf „Als App installieren“). Öffnet ohne Browserleiste direkt die eigene Zentrale (Betreiber über den privaten Pfad, Kunden über `/zentrale`). Geprüft mit Chrome (Pixel 7): 0 Installations-Fehler.
- **Fix:** Worker-Installation wartet bis 10 Minuten, wenn eine frische Cloud-VM gerade automatische Updates macht (statt abzubrechen). Auch als Oracle-Cloud-init-Skript nutzbar.

## 28.11.2026: Zugangssperre-Fix + Worker-Verbindung für OpenHands (z.B. Oracle Always Free)
- **Fix (vom Betreiber freigegeben):** Über Caddy waren öffentliche Seiten (Kunden-Chat `/b/…`, Apps `/x/…`, Produktseiten, Kunden-Zentrale, Stripe-Webhook) durch die Sperre in `nemesis-serve.js` blockiert. Neuer Installer-Schritt `build/patch-schutz.js` ersetzt die Liste offen im Code (Marker `NEMESIS-OEFFENTLICH-V2`); jede dieser Routen prüft ihre Rechte selbst. Wirksam erst mit dem nächsten Installer-Lauf. Test `schutz.test.js` (vorher/nachher).
- **Neu: Worker-Verbindung** (`integrationen/worker.js`): OpenHands läuft auf einem eigenen Server (z.B. Oracle) und holt Aufträge selbst bei NEMESIS ab: keine offenen Ports, keine Domain, kein Tunnel. Nur dokumentierte OpenHands-Pfade (Freigabeliste auf beiden Seiten). Der OpenHands-Schlüssel bleibt auf dem Worker; NEMESIS speichert nur den Hash des Worker-Schlüssels.
- **Neu:** Öffentliche Routen `/worker/installieren`, `/worker/programm` (ohne Geheimnisse), `/worker/abholen`, `/worker/antwort` (nur mit Worker-Schlüssel, Bremse nach 20 Fehlversuchen); Admin-API `POST /zentrale/api/integrationen/openhands/worker` (verbinden/trennen); Knopf „Oracle-Worker verbinden“ in der Zentrale (zeigt den Befehl einmal).
- **Neu:** `app/agenten/worker-dateien/` (Worker-Programm, Installationsskript: OpenHands 1.64.0 nur an 127.0.0.1, eigener Benutzer ohne Root, systemd, wiederholbar). `einbetten.py` liefert sie mit aus.
- **Tests:** 76 bestanden, 0 fehlgeschlagen; neu `worker.test.js` inkl. **echtem OpenHands Agent Server 1.64.0 hinter dem echten Worker-Programm**.

## 24.11.2026: Master Development Plan V1.0, Phase 2 (OmniRoute Intelligence Network)
- OmniRoute als Anbieter im Kosten-Gate (Preis 0 + freigegebener offizieller Präfix oder bestätigte eigene Modelle; `auto/*`, unbekannte Preise, Web-Zugänge gesperrt); lokale Modelle; Modi FREE/LOCAL/PREMIUM/AUS; Pausen pro OmniRoute-Modell; Anfrage-Protokoll; Leistungstest; Modell-Bibliothek; transparenter Ersatz bei gesperrter Modellwahl.
- Fixes: Absturz bei Anbietern ohne `.env`-Schlüssel (Start-Stack-Test), Handy-Layout (Modelle und Office breiter als der Bildschirm; die untere Leiste ragte aus dem Bild).
- Tests: 71/71 inkl. echter Anfrage über OmniRoute 3.8.54 und Handy-Test aller 14 Seiten.

## 24.11.2026: Master Development Plan V1.0, Phase 1 (Foundation & Self-Healing)
- **Neu:** Integrationsverwaltung `app/agenten/integrationen/` für OmniRoute, OpenHands und OpenClaw: einzeln aktivierbar, Adresse frei wählbar (Worker-PC), Schlüssel im Tresor, Verbindungstests nur über dokumentierte Endpunkte, verständliche Fehlermeldungen. Prüft auch, ob ein Dienst **ungeschützt** erreichbar ist.
- **Neu:** Systemstatus (echte Messwerte: Node, RAM, Speicher, Schreibrechte, Sandbox, Aufträge, Gratis-Modelle, Integrationen) und Reparaturfunktionen (Aufträge, Anbieter-Pausen, Modell-Listen).
- **Neu:** Selbstheilung: hängende Aufträge werden neu eingereiht, verwaiste Unteraufträge gestoppt (alle 2 Minuten und nach einem Neustart).
- **Neu:** Command-Center-Seiten „Integrationen“ und „Systemstatus“; „Mehr“-Menü am Handy.
- **Umbau:** OpenClaw-Adapter aus der Engine in `integrationen/openclaw.js` verschoben (eine Konfigurationsquelle, automatische Übernahme der alten Einstellung); Tresor als eigenes Modul `tresor.js`; `build/einbetten.py` bündelt alle Module unter `app/agenten/`.
- **Fixes:** Handy-Navigation (Admin-Seiten waren unerreichbar), Namenskollision im verschobenen OpenClaw-Adapter, Fehlercode-Erkennung bei Verbindungsfehlern, verwaiste Delegationen nach einem Neustart.
- **Tests:** 61/61, inkl. Start des echten Server-Stacks, echter OpenHands Agent Server 1.64.0 und echtes OmniRoute 3.8.54.
- **Doku:** CLAUDE.md, MASTERPLAN (V1.0), ARCHITECTURE, INTEGRATIONS, PROGRESS, SECURITY, TEST_REPORT, DEPLOYMENT, CHANGELOG, `deploy/env.example`. Ersetzt: NEMESIS_MASTERPLAN.md, PHASE_STATUS.md, TESTBERICHT.md, AUDIT.md (Inhalt übernommen; die alten Dateien liegen in der Git-Historie).

## 22.11.2026: Free Model Router + Korrektur
- Kosten-Gate `app/agenten/modelle/router.js`; OpenAI aus allen automatischen Ketten entfernt; Bezahlmodelle nur mit Freigabe und ausdrücklicher Wahl; Läufe pausieren bei erschöpftem Gratis-Kontingent; Admin-Seite „Modelle & Kosten“; Lab-Direktaufrufe nur mit Häkchen.
- Korrektur nach Rückmeldung: Gratis-Anbieter standardmäßig aktiv (die App läuft nach einem Update weiter), abschaltbar.

## 21./22.11.2026: Audit und Agenten-Plattform
- **Sicherheitsfix:** Sandbox-Ausbruch in `logic.js` behoben (isolierter Kindprozess).
- Agent-Engine mit echten Werkzeugen, Rechten pro Werkzeug, Docker-Sandbox, Freigaben, Notaus, Delegation, Audit-Kette, Tresor; Zentrale (Command Center), NEMESIS Office, OpenClaw-Adapter (Vertragstests).
