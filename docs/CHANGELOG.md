# Changelog

Alle Änderungen liegen auf dem Entwicklungsbranch `ccr-45791acd-iy1q1j`; `main` (Produktion) ist unverändert.

## 31.12.2026: Premium-Builder (ein Auftrag, ein fertiges, geprüftes Produkt)
- Neue Seite **🚀 Builder** in der Zentrale. Sie ist auf dem Handy in der unteren Leiste und zeigt jetzt 5 Seiten plus „Mehr“.
- Neues Modul `app/agenten/builder.js`. Der Ablauf:
  1. **Planung:** Der Builder-CEO recherchiert (nur echte, mit `web_lesen` gelesene Quellen). Er schreibt `PLAN.md` und gibt prüfbare Abnahmekriterien als JSON zurück. Ungültige Kriterien werden verworfen. Befehls-Kriterien gelten nur mit Sandbox. Die Grundkriterien `index.html` und `viewport` gelten immer.
  2. **Team:** Builder-CEO, Builder-Entwickler (mit Delegation an den Tester) und Builder-Tester entstehen bei Bedarf im eigenen Bereich und werden danach wiederverwendet.
  3. **Bauen:** Eine Mission (Infinity Loop + Quality Guardian) läuft mit dem Entwickler, bis alle Pflicht-Kriterien objektiv bestanden sind; schlägt eine Prüfung fehl, folgt ein Reparatur-Durchgang. Es gibt höchstens 8 Durchgänge, Stillstand führt zu „Braucht dich“.
  4. **Bereit:** Der Fortschritt wird aus echten Zuständen berechnet. **Live stellen** kann nur der Mensch, und erst nach bestandener Prüfung (sonst 409).
  5. **Weiterbauen:** Ein neuer Wunsch startet eine neue Mission im selben Projekt (neu: `mindestensEinLauf`, damit gearbeitet wird, auch wenn die alten Kriterien schon bestehen). Ein angehaltener Bau lässt sich mit „Fertig bauen“ fortsetzen.
- Live-Produkt unter `/zentrale/live/<32 hex>/`:
  - CSP `sandbox` ohne `allow-same-origin` (kein Zugriff auf die Zentrale), Pfadschutz.
  - Ein eingebauter Speicher-Ersatz sorgt dafür, dass Apps mit `localStorage` laufen. Grenze: Die Daten bleiben nur bis zum Neuladen (in der Oberfläche so beschrieben).
- Höchstens 3 gleichzeitige Bauten pro Bereich. Es gelten die Kosten- und Tageslimits des Bereichs.
- Tests:
  - `tests/builder.test.js`: Plan, Team, Reparatur bis geprüft, Live erst danach, Isolation, Weiterbauen, Offline, Stopp und Wiederverwendung des Teams.
  - Gegenprobe: Ohne die „erst fertig, dann live“-Sperre wird der Test rot.
  - Browser (iPhone-Grösse): Auftrag, Fortschritt, Kriterien-Haken, „Live stellen“; die Live-App ist bedienbar (Buchen inklusive Speicher), keine JS-Fehler, kein seitliches Scrollen.

## 31.12.2026: Telegram-Steuerung, Agent online (eigener Link), Agenten-Laden
- **Telegram steuert die Zentrale.** Neue Befehle im gekoppelten Betreiber-Chat:
  - `/team` zeigt alle Agenten und CEOs;
  - `/an Name Auftrag` startet einen Lauf (gleicher Name in mehreren Firmen: `@firma`);
  - `/freigaben`, `/ja CODE`, `/nein CODE`, `/antwort CODE Text`, `/laeufe`.
  - Meldet ein Agent eine Freigabe, schickt der Bot die Nachricht mit den Knöpfen **✅ Erlauben / ✕ Ablehnen** (inline keyboard, `callback_query`).
  - Ungekoppelte Chats bleiben gesperrt.
  - Die Basisadresse der Bot API lässt sich für Tests über `NEMESIS_TG_BASIS` setzen.
- **Agent online:** In der Zentrale bei einem Agenten „🌐 Rund um die Uhr online“ erzeugt einen geheimen Link `/zentrale/a/<32 hex>/` mit einer eigenen Handy-App für genau diesen Agenten:
  - Aufträge, Live-Protokoll, Freigabe-Knöpfe;
  - Dateien und Vorschau gebauter Apps (Sandbox-CSP);
  - eigener Projektordner `agent-<id>`.
  - Standard: aus. „Neuer Link“ macht den alten ungültig, „Ausschalten“ beendet ihn.
  - Der Link sieht nur die Läufe dieses Agenten (fremde Läufe: 403). Ratenbremse: 30 Aufträge pro Stunde.
  - Es gelten die normalen Rechte, Limits und Freigaben der Engine. Kein Agenten-Code läuft im Server-Prozess.
  - Der Link enthält nie den Betreiber-Zugang, weil er immer aus `origin + /zentrale/a/…` gebaut wird.
- **Agenten-Laden:** „🛒 Verkaufen“ bietet einen Agenten mit Preis, Text und eigenem Kauf-Link an (z.B. ein Stripe Payment Link). Den Kauf-Link erstellt der Betreiber selbst; NEMESIS ruft keine Zahlungs-API auf.
  - Die öffentliche Seite `/zentrale/laden/<mandant>` erscheint erst, wenn der Betreiber den Laden ausdrücklich öffnet. Sie ist serverseitig escaped, mit CSP `default-src 'none'`.
  - Automatische Lieferung: über eine geheime Download-Adresse. Diese trägt man im Payment Link als Weiterleitung nach der Zahlung ein.
  - Verkauft wird der Agent **ohne Gehirn**, das private Wissen bleibt beim Verkäufer.
  - Grenze: Wer die Download-Adresse kennt, kann herunterladen. Kaufprüfung per Stripe-Webhook gibt es noch nicht.
- Tests:
  - `tests/telegram-zentrale.test.js` (lokaler Telegram-Testserver, echte HTTP-Aufrufe);
  - `tests/agent-online.test.js` (2 Tests).
  - Gegenproben: Ohne Agent-Prüfung des Laufs und ohne Gehirn-Entfernung wird der Test jeweils rot.
  - Browser (375 px): Agent-App, Laden, Zentrale-Dialoge; kein seitliches Scrollen, keine JS-Fehler.

## 31.12.2026: Agenten-App (jeder heruntergeladene Agent hat seine eigene App)
- `node agent-name.js` ohne Auftrag startet jetzt die **eigene App** im Browser (nur `127.0.0.1`, Zugang mit zufälligem Token im Link, Browser öffnet sich automatisch). `--konsole` bleibt für das Terminal.
- Reiter in der App:
  - **💬 Chat** mit dem Agenten oder einem Team-Mitglied, Live-Protokoll (Gedanken, Werkzeuge, Delegation, Ergebnis). Freigaben laufen über die Knöpfe „Erlauben/Ablehnen“ statt j/n. Die letzten Aufträge der Sitzung fliessen als Kontext ein.
  - **📁 Dateien & Vorschau:** Was der Agent baut, lässt sich ansehen, und gebaute Web-Apps lassen sich direkt ausprobieren (Sandbox-CSP, Pfadschutz).
  - **🧠 Gehirn:** Wissen ansehen, beibringen, löschen.
  - **🧬 Agent entwickeln:** Name, Rolle, Ton, Ziele und Anweisungen für Chef und Team bearbeiten. Das bleibt gespeichert (`.agent-<name>.json`). Mit „Für NEMESIS sichern“ entsteht ein gültiges `nemesis-agent-1`-Paket zum Importieren in die Zentrale.
  - **⚙ KI:** Schlüssel für DeepSeek, Groq oder einen eigenen OpenAI-kompatiblen Anbieter direkt in der App eintragen. Er bleibt lokal in `.ki.json` mit Dateirechten 600.
- Terminal-Befehle laufen jetzt asynchron, damit die App während eines Befehls bedienbar bleibt.
- Tests: zweiter Test in `tests/einzelagent.test.js` mit echtem Prozess und HTTP:
  - Token-Schutz von Seite und API, KI-Schlüssel über die App (Dateirechte);
  - Agent entwickeln wirkt im Prompt, Freigabe-Knopf, Befehl erst nach Erlaubnis;
  - Vorschau mit Sandbox, Pfadschutz, Export und Import zurück in die Engine, Änderungen bleiben erhalten.
  - Im Browser auf Handy-Grösse geprüft: Chat, Freigabe, Vorschau, Agent-Reiter, kein seitliches Scrollen, keine JS-Fehler.

## 31.12.2026: Agenten mitnehmen (Programm, Sicherung, Import)
- **Avatar Studio → Identität → „⬇ Agent mitnehmen“**:
  - **Als Programm (.js):** eine einzige Datei ohne Abhängigkeiten (Node ≥ 18) mit Agent, Team und Gehirn. Start mit `node agent-name.js "Auftrag"` oder als Gespräch ohne Auftrag. `--info`, `--hilfe`, `--agent <Team-Mitglied>`, `--ordner`, `--autonom`.
    - KI mit eigenem Schlüssel: `DEEPSEEK_API_KEY` (deepseek-flash), `GROQ_API_KEY` (llama-3.3-70b-versatile) oder `NEMESIS_KI_URL/_KEY/_MODELL` für jeden OpenAI-kompatiblen Anbieter. Endpunkte wie in INTEGRATIONS.md.
    - Werkzeuge nach den Rechten des Agenten: Dateien (liste, lesen, schreiben, ersetzen), Terminal, Web lesen, Gedächtnis (wächst in `.gehirn-<name>.json`), Team-Delegation (eine Ebene).
    - Sicherheit: Alles bleibt im Arbeitsordner (Pfadschutz). Terminal-Befehle und Werkzeuge mit Recht „bestaetigung“ fragen vorher (j/n), ausser mit `--autonom`. Ohne Eingabe wird abgelehnt. Keine Schlüssel im Gedächtnis.
  - **Sicherung (.json):** Format `nemesis-agent-1` mit Agent, Team und Gehirn, ohne interne Daten.
- **Agenten → „⬆ Agent importieren“:** stellt ein Paket in jedem Bereich wieder her. Das Team wird neu verknüpft, das Gehirn übernommen, doppelte Namen eindeutig gemacht.
- API: `GET /agenten/<id>/paket`, `GET /agenten/<id>/programm` (Download), `POST /agenten/import`.
- Tests: `tests/einzelagent.test.js` (echter Node-Prozess gegen lokalen OpenAI-kompatiblen Testserver):
  - Datei, Terminal nur mit Erlaubnis, Pfadschutz (Gegenprobe ohne Schutz → rot), Delegation an ein Team-Mitglied, Gehirn gespeichert;
  - API-Test (fremder Bereich 403);
  - Browser bei 375 px: Download und Anleitung.
- Nicht getestet: das Programm mit echtem DeepSeek/Groq (kein Schlüssel in der Entwicklungsumgebung).

## 31.12.2026: 3D-Welt-Upgrade: Welt-Firmen werden echte Agenten-Firmen
- Neuer Bereich in der Firmenansicht der Welt: **„👑 Zur echten Firma machen“** (`POST /welt/firma/echt`, nur mit Zugang).
  - Legt in der Zentrale einen eigenen Bereich (Mandant) an. Der Welt-Gründer wird dort Gründer-CEO-Agent mit echten Werkzeugen.
  - Mandat, Gründer-Autopilot (werktags, höchstens 2 Zyklen pro Tag), Kostenlimit CHF 1/Tag. Herkunft steht in `mandant.gegruendet.welt/weltFirma`.
  - Die bisherige Welt-Software wird ins Werkstatt-Projekt `produkt` übernommen. Danach startet sofort der erste Auftrag: Markt mit `web_lesen` prüfen, Idee bewerten, Team einstellen (Freigabe), Produkt ausbauen lassen, Bericht.
- Welt zeigt den Live-Status jeder echten Firma: Team, aktiv oder wartend, erledigte Aufträge, geprüfte Ideen. Bei offenen Entscheidungen erscheint der Knopf „✋ … wartet auf dich“, der direkt die Freigaben der Firma in der Zentrale öffnet (neuer Direktlink `zentrale?m=<firma>&seite=<seite>`).
- 3D:
  - Echte Firmen stehen als leuchtender Glasturm mit Krone und Ring. Der Turm wächst mit dem Team.
  - Die Team-Agenten laufen mit Namensschild um den Turm, schneller, wenn die Firma gerade arbeitet.
  - Neuer Nachthimmel mit Farbverlauf und Sternen, der mit der Kamera mitläuft.
- Engine: `firmaAnlegen` (gemeinsam für Gründer-Werkzeug und Welt) und `firmaStatus`.
- Bestand bleibt: Welt-Simulation, Software-Bau, Verkauf und Export unverändert. Die Änderung an der 3D-Welt geschieht auf ausdrücklichen Wunsch des Betreibers (31.12.2026).
- Tests: `tests/welt-echt.test.js` (Zugang, 404, Mandant mit CEO = Gründer, Software übernommen, Auftrag gestartet, Status in der Welt, keine Doppelung). Im Browser geprüft: Knopf in der Welt macht die Firma echt, 3D-Turm sichtbar, keine JS-Fehler, 375 px ohne seitliches Scrollen.

## 31.12.2026: Ein-Klick-Start für Atlas
- Seite „Gründer“: grosser Knopf „▶ Atlas jetzt starten“. Legt Atlas an, falls er fehlt, und startet sofort den Ideen-Auftrag. Im Browser geprüft: Agent angelegt, 1 Auftrag gestartet, 375 px ohne seitliches Scrollen.

## 31.12.2026: Gründer-CEO (Venture Studio)
- **Neue Vorlage `gruender` („Atlas“, Gründer-CEO Premium):** Er entwickelt Software-Ideen, prüft sie mit `web_lesen`, bewertet sie ehrlich, schlägt die beste zur Gründung vor, baut in der gegründeten Firma ein Team auf, lässt das Produkt bauen und berichtet dem Inhaber.
- **Neue Werkzeuge:**
  - `idee_speichern`: Problem, Zielgruppe, Lösung, Umsatzmodell, Konkurrenz, Risiken und Bewertung von 1 bis 10 nach Markt, Zahlungsbereitschaft, Machbarkeit und Vorsprung. Eine Quelle zählt nur als **belegt**, wenn sie im selben Auftrag wirklich mit `web_lesen` gelesen wurde.
  - `ideen_liste`.
  - `firma_gruenden` und `mitarbeiter_einstellen`: **immer** mit Freigabe des Inhabers, auch bei Autonomie 3.
- **Gründen** heisst: ein neuer Mandant mit dem Profil aus der Idee, einem eigenen Gründer-CEO mit Mandat und einem Gründer-Autopilot (werktags 07:30, höchstens 2 Zyklen pro Tag, Kostenlimit CHF 1/Tag), Herkunft in `mandant.gegruendet`. Höchstens 5 Firmen pro Gründer-Bereich, keine doppelte Gründung. Ehrlich: keine Handelsregister-Gründung, kein Geld, keine erfundenen Zahlen.
- **Einstellen:** Agent aus einer Vorlage (developer, support, office, researcher, manager) mit Fokus, höchstens 15 pro Firma.
- **Zentrale:** neue Seite „Gründer“ mit Ideen (Bewertung, belegte Quellen, Favorit/Verwerfen) und gegründeten Firmen. API `GET /ideen`, `POST /ideen/<id>/status`.
- Tests: `tests/gruender.test.js` (3; Gegenprobe ohne Freigabe-Pflicht → rot), Gründer-API (fremder Mandant 403), Seite im Browser bei 375 px.

## 30.12.2026: DeepSeek als Standard für Agenten (Freigabe des Betreibers, CHF 1/Tag)
- **Freigabe:** Der Betreiber hat im Chat am 30.12.2026 ausdrücklich freigegeben: „deepseek standart 1fr“.
- **Einmalige Einrichtung** (`deepseekStandardEinrichten` in `nemesis-app.js`). Sie greift erst, wenn der DeepSeek-Schlüssel auf dem Server steht (Lab → Werkstatt → KI-Schlüssel), und setzt dann:
  - Modus PREMIUM,
  - eine Freigabe nur für `deepseek-flash` mit CHF 1/Tag; der Preis ist konservativ auf CHF 1 pro 1 Mio. Tokens geschätzt, die echten Kosten liegen also eher darunter,
  - den Standard für Agenten = `deepseek`.

  Die Einrichtung läuft genau einmal, protokolliert als „betreiber (Freigabe im Chat 30.12.2026)“. Danach entscheidet nur noch die Zentrale. Abschaltbar mit `NEMESIS_DEEPSEEK_STANDARD=0`. Frische Installationen ohne DeepSeek-Schlüssel bleiben FREE.
- **Agenten mit Modell „auto“** (`agentModell`): zuerst das Standardmodell, wenn ein Schlüssel da ist und es freigegeben ist. Ist DeepSeek leer (402), das Budget erreicht oder fällt es aus, geht es mit den Gratis-Modellen weiter. Ausdrücklich gewählte Agenten-Modelle bleiben. Normale Chats und das Lab nutzen nie automatisch DeepSeek.
- **Zentrale → Modelle & Kosten:** Karte „Standard-Modell für Agenten“ mit Abschalten / „DeepSeek als Standard“.
- Tests: `tests/deepseek-standard.test.js` (4, lokaler Testserver statt echter API). `deepseek.test.js` prüft das Kosten-Gate weiterhin ohne die Einrichtung. Nicht getestet: echte DeepSeek-API (kein Schlüssel hier).

## 30.12.2026: Zuverlässigkeit der Agenten mit Gratis-Modellen
Ziel: Aufträge sollen mit schwachen Gratis-Modellen nicht mehr an Formfehlern scheitern.
- **JSON-Reparatur** (`jsonAus`): entfernt Denkblöcke (`<think>`) und Code-Zäune, toleriert Text davor und danach, mehrere Objekte, echte Zeilenumbrüche in Strings, Kommas am Ende und Kommentare. Repariert wird nur die Syntax, nie der Inhalt.
- **Antwort-Normalisierung** (`antwortNormalisieren`): englische und abweichende Werkzeugnamen (`write_file`, `run_command`, `Read File`, `Datei-Schreiben` …), OpenAI-Stil (`tool_call`, `arguments` als String), `aktion` als String, Argumentnamen (`path`→`pfad`, `content`→`inhalt` …), `done/result`. Unbekannte Werkzeuge bleiben unbekannt und werden wie bisher abgelehnt.
- **Schleifen-Erkennung:** Dieselbe Aktion zum dritten Mal direkt hintereinander wird nicht ausgeführt, der Agent bekommt einen Hinweis. Nach 4 Wiederholungen Abbruch mit „dreht sich im Kreis“ statt Schrittlimit.
- **Abgeschnittene lange Antworten** (grosse Dateien): konkreter Hinweis zum Aufteilen, danach 6000 statt 2500 Tokens Platz (nur dann, wegen Anbieter-Limits).
- **JSON-Modus** bei Groq, Mistral, DeepSeek (offiziell dokumentiert, siehe INTEGRATIONS.md), mit Wiederholung ohne Modus bei Ablehnung.
- **Programmier-Agenten** (Terminal/Tests/Build) bekommen zuerst die Code-Modellkette (Qwen Coder, Codestral …), danach die ganze Denken-Kette als Reserve. Mistral ist zusätzliche Gratis-Reserve in der Denken-Kette.
- **Anweisungen:** genau eine Aktion pro Antwort, Dateien höchstens ca. 150 Zeilen, Software-Ablauf (testen → gezielt korrigieren → Vorschau). Gilt auch für bestehende Agenten.
- Grenze für „kein JSON in Folge“ von 5 auf 8 (die Reparatur fängt die meisten Fälle ab).
- Tests: `tests/robust.test.js` (7; u.a. echter Lauf mit „unsauberem“ Modell schreibt die Datei wirklich; Gegenprobe ohne Normalisierung → rot), `tests/jsonmodus.test.js` (4). Nicht getestet: mit den echten Gratis-APIs (keine Schlüssel hier).

## 26.12.2026: Agent Factory: Voraussetzungsprüfung „Startklar?“ (Phase 2)
- **Neu:** `engine.voraussetzungen(tid, agent|entwurf)` prüft nur, was der Agent wirklich braucht, und sagt ehrlich, was fehlt (mit Abhilfe):
  - **KI-Modell:** Echte Prüfung durch den Server (`modellBereit` in `nemesis-app.js`): gratis Anbieter mit Schlüssel vorhanden? Gewähltes Modell hat Schlüssel? Kostenpflichtig, aber nicht freigegeben? Modus aus?
  - **Sandbox:** nur für Werkzeuge, die tatsächlich in der Sandbox laufen (aus dem Werkzeug-Code ermittelt).
  - **Dienste und Umfeld:** OpenClaw (Browser/Computer), E-Mail-Versand (SMTP/Demo), Firmenwissen, Team zum Delegieren, Werkzeuge mit Freigabe, Notaus, gestoppter Kunde.
- API: `GET /agenten/<id>/voraussetzungen`, `POST /agenten/voraussetzungen` (Entwurf). Zentrale: Karte „Startklar?“ oben im Avatar Studio, auch für Entwürfe aus „✨ Agent aus Beschreibung“.
- Tests: `tests/voraussetzungen.test.js` (2), API mit echter Modellprüfung (Gegenprobe: Prüfung abgeklemmt → rot), Browser.

## 24.12.2026: Agent DNA: versionierte Agentenprofile (Phase 2/7, Abnahme 14)
- **Neu:** `app/agenten/dna.js`. Die DNA eines Agenten umfasst Name, Rolle, Fachgebiet, Persönlichkeit, Anweisungen, Modell, Werkzeuge/Rechte, Autonomie, Team, Limits, Mandat, Wissensbasis und Aussehen. Jede Änderung erzeugt eine Version (mit Grund, z.B. „Geändert: Anweisungen, Werkzeuge & Rechte“). Speichern ohne Änderung erzeugt keine Version.
- Jeder Auftrag merkt sich seine DNA-Version (`lauf.dna`). Pro Version gibt es eine **messbare Bilanz** aus echten Aufträgen (Anzahl, Erfolgsquote, Schritte im Schnitt).
- **Vergleich** zweier Versionen Feld für Feld (Rechte einzeln). Ein Urteil gibt es erst ab 3 abgeschlossenen Aufträgen je Version.
- **Rückkehr** zu einer früheren Version als neue Version (nichts geht verloren). Später hinzugekommene Rechte werden dabei wieder entzogen. Gehirn, Lektionen und Statistik bleiben.
- Bestehende Agenten ohne Version bekommen beim nächsten Speichern oder Auftrag eine Erstfassung.
- Nur menschliche API (`/agenten/<id>/dna`, `/dna/vergleich?a=&b=`, `/dna/<v>`, `/dna/<v>/wiederherstellen`), Mandantentrennung, Audit `agent.dna_rueckkehr`. Zentrale: Avatar Studio → Reiter „🧬 DNA“.
- Tests: `tests/dna.test.js` (2; Gegenprobe ohne Versionierung → rot), API (fremder Mandant 403), Browser (Vergleich + Rückkehr, 375 px).

## 23.12.2026: Gehirn: wachsendes Langzeitgedächtnis für jeden Agenten (Phase 6)
- **Neu:** `app/agenten/gehirn.js`. Jeder Agent hat ein dauerhaftes Gehirn mit sechs Arten: Wissen, Erfahrung, bewährtes Vorgehen, Fehler & Lösung, Vorlieben des Inhabers, Projektwissen. Ehrlich: Das Modell wird **nicht** trainiert, es lernt durch Memory (Ebene 1).
- **Lernen automatisch** nach jedem Auftrag aus dem echten Verlauf, ohne zusätzlichen KI-Aufruf: gelöste Fehler, Erfolgsweg, Ergebnis/Projektstand, Scheitern. Infrastruktur-Fehler (Modell weg, Limit, Stopp) zählen nicht als Lektion. Feedback des Inhabers wird zur Vorliebe mit hoher Wichtigkeit. `gedaechtnis_merken` schreibt ins Gehirn (mit Art).
- **Verstehen:** Bei jedem Auftrag ruft der Agent die passenden Erinnerungen ab (Stichwortsuche mit deutscher Stammform, Wichtigkeit, Bestätigungen, Aktualität, Projekt). Vorlieben gelten immer. Neues Werkzeug `gehirn_fragen` (nur eigenes Gehirn, lesen). Wer sich etwas merken darf, darf auch nachsehen.
- **Wachsen:** Doppeltes wird zusammengelegt und stärkt die Erinnerung. Bis zu 3000 Einträge pro Agent, danach werden die unwichtigsten verdrängt. Das bisherige Gedächtnis wird automatisch übernommen.
- **Sicherheit:** Schlüssel, Passwörter, Tokens und Private Keys werden vor dem Speichern geschwärzt. Mandantentrennung. Bearbeiten, Löschen, Leeren und Export nur über die menschliche API. Beim Löschen des Agenten wird auch das Gehirn gelöscht.
- **Zentrale:** Avatar Studio → Reiter „🧠 Gehirn“ (Statistik, Suche, Etwas beibringen, Bearbeiten, Löschen, Export).
- Tests: `tests/gehirn.test.js` (Einheit; **Abnahme 05**: lernt aus echtem Lauf → Neustart → nächster Auftrag hat die Erinnerungen; Infrastruktur-Fehler keine Lektion; Gegenprobe: Abruf bzw. Lernen abgeschaltet → rot), `zentrale-http.test.js` (API, fremder Mandant 403), `oberflaeche.test.js` (Gehirn-Reiter im Browser, 375 px ohne horizontales Scrollen).

## 23.12.2026: Super Agent Architecture: Bestandsaufnahme + Pause/Fortsetzen
- **Bestandsaufnahme** aller 12 Phasen und 10 Abnahmetests: `docs/SUPER_AGENT_BESTAND.md` (was funktioniert, was teilweise, was fehlt, was blockiert ist).
- **Neu: Pause und Fortsetzen durch den Menschen** (Phase 1). In der Auftragsansicht „⏸ Pausieren“ und „▶ Fortsetzen“. Der laufende Schritt wird abgebrochen, Plan und Verlauf bleiben erhalten. Ein pausierter Auftrag belegt keinen Platz, bleibt nach einem Neustart pausiert, und die Pausenzeit zählt nicht zum Zeitbudget. Fortsetzen macht ab dem nächsten Schritt weiter, ohne Schritte doppelt auszuführen. API: `POST /zentrale/api/m/<tid>/laeufe/<id>/pause` und `/fortsetzen`. Audit: `lauf.pausiert`, `lauf.fortgesetzt`.
- Tests: `engine.test.js` (Pause mitten im Modellaufruf → Neustart → Fortsetzen), `zentrale-http.test.js` (nur eigener Mandant).

## 23.12.2026: Hauptursache des Abbruchs behoben: Kontext bleibt klein
- **Analyse:** Der Agent schickte bei jedem Schritt alle bisher geschriebenen Dateiinhalte erneut an das Modell (letzte 10 Schritte voll, gespeicherte Antworten bis 3000 Zeichen). Messung: nach 11 Schritten ca. 9'100 Tokens, weiter steigend. Damit wurden die Limits der Gratis-Modelle überschritten (Groq-Anfragegrösse, Gemini pro Minute): „Kein Modell hat geantwortet“.
- **Behoben:** Ältere Schritte zeigen nur noch Werkzeug, Pfad und gekürzte Inhalte („steht in der Datei, bei Bedarf datei_lesen“). Die letzten 3 Schritte bleiben voll, der Verlauf ist auf ca. 24'000 Zeichen gedeckelt, Älteres steht als kurze Liste. Messung danach: ca. 4'500 Tokens nach 11 Schritten, nicht mehr wachsend.
- Test: `engine.test.js` „Kontext bleibt klein“ (25 grosse Dateien; Gegenprobe: alter Code → rot). Gesamt 120/0/3.

## 22.12.2026: DeepSeek als kostenpflichtiges Modell (mit Budget-Grenze)
- Neuer Anbieter **DeepSeek** (offizielle API, `deepseek-flash` und `deepseek-v4-pro`). Kostenpflichtig: nur im PREMIUM-Modus, mit Freigabe und Tagesbudget, und nur wenn ein Agent das Modell `deepseek` oder `deepseekpro` ausdrücklich gewählt hat. Nie automatischer Ersatz.
- Guthaben leer (HTTP 402) → DeepSeek 15 Minuten pausiert, Agent arbeitet mit Gratis-Modellen weiter. Budget erreicht → ebenso.
- Kostenschätzung der Aufträge nutzt jetzt den Preis aus der Freigabe (vorher pauschal CHF 10 pro 1 Mio. Tokens).
- Schlüssel-Erkennung: DeepSeek-Schlüssel (`sk-` + 32 Zeichen) und Etikett „DeepSeek:“.
- Tests: `tests/deepseek.test.js` (7 Tests). Echter DeepSeek-Aufruf: nicht getestet (kein Schlüssel hier).

## 21.12.2026: Erster echter KI-Lauf auf dem Server: Geduld bei überlasteten Gratis-Modellen
- **Befund (echter Lauf, Werkstatt, Kai):** Das Modell arbeitete echt (Dateien geschrieben, u. a. `test/noteStore.test.js`), danach brach der Lauf nach ca. 10 s mit „Modell nicht erreichbar: Kein Modell hat geantwortet“ ab. Grund: Die Engine versuchte es nur 4× mit 1,5–6 s Abstand, während die Gratis-Anbieter wegen „zu viele Anfragen“ für 30–300 s gesperrt waren. Die Fehlermeldung nannte weder Anbieter noch Status.
- **Behoben:** Antwortet vorübergehend kein Gratis-Modell (Router 503/429/5xx), wartet der Lauf jetzt geduldig (5 s, 10 s, 20 s, 30 s, 45 s, dann 4× 60 s, insgesamt ca. 6 Minuten) und arbeitet danach weiter. Jede Wartepause steht als Warnung im Protokoll, mit Anbieter und Status (z. B. „gemini 429“). Bricht er trotzdem ab, nennt die Meldung Anbieter und Grund. Kein Ausweichen auf bezahlte Modelle.
- Tests: zwei neue Tests in `engine.test.js` (sechs Überlastungen hintereinander → Lauf wird fertig; dauerhaft weg → Abbruch mit Anbieter und Grund).

## 17.12.2026: Project Singularity Phase 2: Missionen („Finish My Project“)
- **Neu:** `app/agenten/mission.js`. **Project Doctor** analysiert den Projektordner echt (Dateien, Sprachen, package.json, TODO/FIXME, Testdateien, npm install/build/test in der Sandbox). **Infinity Loop**: Lauf des Agenten → **Quality Guardian** prüft objektiv (Befehle in der Sandbox, Dateien, Inhalte) → bei Fehlern Reparaturauftrag mit den echten Prüfausgaben → bis alle Pflicht-Kriterien bestehen. „Abgeschlossen“ setzt nur der Guardian. Stopp bei Iterationslimit, Stagnation (dreimal dieselben Fehler), Notaus, gestopptem Lauf, fehlender Sandbox → „blockiert“/„gestoppt“. Fortsetzen nur durch den Menschen. Wiederaufnahme nach Neustart ohne doppelte Läufe.
- Zentrale: Seite „Missionen“ (Art fertigstellen/Vision, Kriterien als Befehl/Datei/Inhalt, Guardian-Ergebnisse mit Beweis, Project-Doctor-Befunde, Iterationen, Stoppen/Weiterarbeiten).
- Tests: `mission.test.js` (Abnahmetests 02, 03, 04, 09; Gegenprobe: manipulierter Guardian → alle rot). Gesamt 110/0/3, Browser 2/2. Abnahmeliste: `docs/NEMESIS_ACCEPTANCE_TESTS.md`.

## 15.12.2026: CEO-Agent + Performance + Fehlerbehebung
- **CEO-Agent (Vorlage „Victor“):** Mandat pro Agent (Ziele, Leitplanken, Kundenwohl) im Denken des Agenten; **Selbstprüfung** vor jeder Abgabe (Ziele, Kundenwohl, Leitplanken, Nachweis; bis zu 2 Nachbesserungen); **Lernen** (Erkenntnis nach jedem Auftrag ins Gedächtnis); **Training** durch Feedback des Inhabers (👍/👎 + Begründung → Lektion, nur über die menschliche API); **Autopilot** (täglicher Führungszyklus als Automation); Werkzeuge `projekt_starten` (Plan wartet auf Freigabe) und `projekt_status`. Avatar Studio: Tab „Mandat & Training“; Auftrag: Feedback-Karte.
- **Fehler behoben:** Der Eingabe-Handler der Werkstatt überschrieb den des Avatar Studios (seit 05.12., nur Entwicklungszweig): Änderungen an Agenten wurden nicht gespeichert. Jetzt ein Handler; neuer Browser-Regressionstest `oberflaeche.test.js` (erkennt den alten Fehler).
- **Performance B1/B2:** Audit ohne vollständiges Neueinlesen (10'000 Einträge: 5,5 ms → 0,007 ms pro Eintrag), Laufliste mit Änderungs-Cache (2'000 Läufe: 999 ms → 6,6 ms). Messung: `docs/messungen/performance-b1-b2.md`.
- Tests: 106 bestanden / 0 fehlgeschlagen / 3 übersprungen; Browser-Tests 2/2. Echtes KI-Modell weiterhin nicht getestet (kein Schlüssel).

## 05.12.2026: Super Agent Company Upgrade V1.0 (Schritte A–G)
Details und Nachweise: `NEMESIS_UPGRADE_STATUS.md`. Neu: Coding-Werkzeuge (`code_suchen`, `git_importieren`, `python3`), ZIP-Export, **Werkstatt** (Coder-Chat, Dateien, Editor, Terminal, Git-Import, ZIP), **Firmenwissen** (Text/HTML/PDF/Website/FAQ, Suche, Profil, Richtlinien), Vorlage **Kundensupport**. Ende-zu-Ende-Test des Coding-Agenten in echter Docker-Sandbox (npm install, Build, Tests rot→grün, Start, ZIP). Tests: 100 bestanden / 0 fehlgeschlagen / 3 übersprungen. Echtes KI-Modell: blockiert (kein Schlüssel in der Entwicklungsumgebung). 3D-Welt unverändert.

## 03.12.2026: Vollautomatik (Automationen)
- **Neu:** `app/agenten/automationen.js`. Agenten starten Aufträge selbst: Zeitplan (Uhrzeit + Wochentage, Europe/Zurich inkl. Sommer-/Winterzeit; Uhrzeit in der Umstellungslücke → eine Stunde später), Intervall (ab 15 Min), neue Nachricht im Office-Posteingang, Webhook (geheime Adresse, nur Hash gespeichert, 30/Std, nur POST), Telegram-Befehl `/auto Name Text` im gekoppelten Betreiber-Chat (Ergebnis kommt dorthin zurück).
- Jeder Start ist ein normaler Lauf mit Rechten/Freigaben des Agenten. Daten von aussen gehen nur als markierte DATEN in den Auftrag, der Lauf startet mit Fremdinhalt-Markierung (Prompt-Injection-Sperre). Kein Überlappen, Tageslimit pro Automation, Pause, Notaus, Audit für Start/Übersprungen/Änderung.
- **Zentrale:** Seite „Automationen“ (anlegen, jetzt starten, pausieren, Webhook-Adresse neu erzeugen, letzte Starts mit Protokoll-Link). Am iPhone geprüft.
- **Tests:** `automationen.test.js` (5), dreimal hintereinander stabil; erkennt absichtlich entfernte Fremdinhalt-Markierung.

## 03.12.2026: Werkzeug-Fabrik (Phase 6: Skill Factory + Registry)
- **Neu:** `app/agenten/werkzeugfabrik.js`. Eigene Werkzeuge pro Mandant = JavaScript-Funktion (eingabe → ergebnis) mit Tests. Ablauf: Entwurf/Version → automatische Tests → **Freigabe nur durch einen Menschen** (mit Code-Fingerabdruck im Audit) → nutzbar als `x_<name>`. Versionen, „Zurück auf Version“, Deaktivieren, Löschen, Export/Import (Import = neuer Entwurf, neu getestet, nicht aktiv).
- **Agent-Werkzeug `werkzeug_bauen`:** Agent baut und testet, bekommt die echten Testergebnisse zurück und korrigiert; kann nicht freigeben und sich keine Rechte geben. Handy-Meldung, wenn ein Werkzeug auf Freigabe wartet. Entwickler-Vorlage hat `werkzeug_bauen`.
- **Isolation:** Code läuft nie im Server-Prozess: Kindprozess mit Node-Permission-Model (kein Dateisystem, keine Prozesse/Worker), leerer vm-Kontext (kein require/process/fetch/Timer, keine Code-Erzeugung aus Strings), 64 MB, 5 s, Ein-/Ausgabe nur JSON. Geprüft: Funktions-Konstruktor, require, eval, Endlosschleife, Speicherfresser.
- **Zentrale:** Seite „Werkzeuge“ (Liste, Versionen mit Testfällen und Code, Freigeben, Deaktivieren, Export/Import, selbst anlegen); Avatar Studio zeigt freigegebene eigene Werkzeuge unter „Werkzeuge & Rechte“. Am iPhone durchgeklickt.
- **Tests:** `werkzeugfabrik.test.js` (3): Abnahmekriterium Phase 6 Ende-zu-Ende; Registry; HTTP inkl. Mandanten-Trennung. Zwei absichtlich eingebaute Fehler (Agent darf freigeben; ungeprüfte Version nutzbar) werden erkannt.
- **Grenze:** Eigene Werkzeuge haben kein Internet und keine Dateien (bewusst). Netz-Werkzeuge folgen nur mit eigener Freigabestufe.

## 03.12.2026: Agenten-Generator
- **Neu:** `app/agenten/generator.js` + `engine.agentEntwerfen()`, API `POST /m/<tid>/agenten/entwurf`. Aus einer Beschreibung („Coding-Agent wie Cursor“) entwirft das Modell Rolle, Fachgebiet, Persönlichkeit, Arbeitsanweisungen, Werkzeuge mit Rechten und Autonomie.
- Grenzen im Code: nur vorhandene Werkzeuge (ohne nicht verbundene Dienste), „extern“/„destruktiv“ höchstens „Nur mit Bestätigung“, Autonomie höchstens 2. Ungültige Entwürfe werden einmal korrigiert. Der Entwurf wird **nicht** gespeichert; der Mensch prüft im Avatar Studio und speichert selbst. Audit-Eintrag `agent.entworfen`.
- Zentrale: Avatar Studio → Neuer Agent → „✨ Agent aus Beschreibung“. Am iPhone geprüft (390 px, keine JS-Fehler).
- Tests: `generator.test.js` (2), schlägt bei entfernter Rechte-Grenze an (geprüft). Kein Test mit echtem Modell (hier kein Schlüssel).

## 02.12.2026: Etappe 4 / Phase 5: Projekte (ein Auftrag, ganzes Team)
- **Neu:** `app/agenten/projekte.js`. Ein grosser Auftrag wird von der Projektleitung in höchstens 12 Aufgaben zerlegt, mit Mitarbeiter und Abhängigkeiten. Der Plan wird geprüft (nur vorhandene Mitarbeiter, Abhängigkeiten nur auf frühere Aufgaben, also keine Kreise; bei Fehlern eine Korrektur durch das Modell).
- Standard: Der Plan wartet auf Freigabe, Mitarbeiter pro Aufgabe änderbar. Danach laufen unabhängige Aufgaben parallel, abhängige nacheinander, mit den Ergebnissen der Vorgänger im Auftrag. Gemeinsamer Projektordner.
- Jede Aufgabe ist ein normaler Lauf mit den Rechten und Freigaben des Mitarbeiters. Eine Wiederholung bei Fehlern, sonst Ende mit Teilergebnis; abhängige Aufgaben starten dann nicht. Abschluss: Prüfung und **ein Gesamtergebnis**. Abbrechen stoppt laufende Aufgaben. Gratis-Kontingent leer: Pause statt Fehler. Nach Neustart wird fortgesetzt. Audit für jeden Schritt, Handy-Meldungen bei „Plan wartet“, „fertig“, „Fehler“.
- **Zentrale:** neue Seite „Projekte“ (anlegen, Plan prüfen und freigeben, Aufgaben mit Status und Protokoll, Gesamtergebnis). Handy-Layout der Projekt- und Auftragsdetails korrigiert (Spalten untereinander).
- **Tests:** 83 bestanden, 0 fehlgeschlagen, 5 übersprungen; neu `projekte.test.js` (6 Tests). Handy-Test inklusive Projekte bestanden. Der Test schlägt bei absichtlich eingebautem Fehler an (geprüft).
- **Nicht getestet:** mit einem echten Gratis-Modell (hier kein Schlüssel). Das geschieht nach dem Deploy auf deinem Server.

## 01.12.2026: Worker-Server für OpenHands **und** OpenClaw
- Ein Worker-Server (z.B. zweites DigitalOcean-Droplet, Ubuntu 24.04) bedient beide: ein Befehl, ein Worker-Schlüssel, eine Verbindung. „Verbinden“/„Trennen“ gilt für beide Integrationen.
- Installer: Node.js 24 (Bezugsweg laut offizieller OpenClaw-Anleitung für DigitalOcean), `openclaw@2026.11.6` global, Gateway als systemd-Dienst nur an 127.0.0.1:18789 mit zufälligem Token (`OPENCLAW_GATEWAY_TOKEN`), Auslagerungsspeicher auf kleinen Servern. Scheitert OpenClaw, läuft OpenHands trotzdem.
- Relay: eigene Freigabeliste für OpenClaw (`/healthz`, `/readyz`, `/tools/invoke`, `/v1/chat/completions`, `/v1/models`), getrennt von OpenHands; OpenClaw-Adapter spricht über den Worker; Token bleibt auf dem Worker.
- Tests: 77 bestanden, 0 fehlgeschlagen, 5 übersprungen; `worker.test.js` 7/7 (OpenHands echt 1.64.0, OpenClaw gegen Ersatz-Gateway nach Doku).
- **Nicht getestet:** echtes OpenClaw-Gateway und der Installer auf einem echten Droplet (Node-24-Download in der Entwicklungsumgebung blockiert).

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
