# Integrationen

Alle externen Engines sind austauschbare Module unter `app/agenten/integrationen/`. Jede Engine ist einzeln aktivierbar, testbar und auf einen anderen Rechner verlegbar (z.B. einen Worker-PC).
Die Verwaltung liegt in der Zentrale unter **Integrationen**, die API unter `/zentrale/api/integrationen` (nur Betreiber).
Konfiguration: `sync-data/_integrationen.json` (chmod 600; Schlüssel mit dem Tresor verschlüsselt). Status pro Integration: `aus | nicht_konfiguriert | ungeprueft | ok | warnung | fehler`, jeweils mit Meldung und Lösungshinweis.
Adress-Regel: `http://` nur für lokale/private Adressen (127.x, 10.x, 192.168.x, 172.16–31.x, 100.64/10, `.local`), sonst `https://`. Keine Zugangsdaten in der URL.

## OmniRoute: Modell-Gateway
| | |
|---|---|
| Quelle | https://github.com/cheaper-inference/OmniRoute · npm `omniroute` |
| Lizenz | MIT |
| Geprüfte Version | **3.8.54** (24.11.2026), Node ≥ 22.22.2 |
| Doku-Quellen | `docs/reference/API_REFERENCE.md`, `docs/guides/HEADLESS.md` im offiziellen Repo |
| Genutzte Endpunkte | `GET /api/monitoring/health` (öffentlich) · `GET /v1/models` (Bearer, Katalog mit `pricing` in USD/Token) · `POST /v1/chat/completions` (Bearer) · Antwort-Header `X-OmniRoute-Decision` · Für Tests/Einrichtung (Verwaltung, Sitzung per `POST /api/auth/login`): `POST /api/keys`, `POST /api/provider-nodes` (OpenAI-kompatibler Knoten), `POST /api/providers` (Verbindung), `POST /api/providers/{id}/test` |
| Auth | `Authorization: Bearer <OmniRoute-API-Key>`. Schlüssel per Verwaltungs-API `POST /api/keys` nach `POST /api/auth/login` (Passwort aus `INITIAL_PASSWORD`) |
| Start (Server) | `DATA_DIR=… OMNIROUTE_HEADLESS=1 OMNIROUTE_SERVER_HOST=127.0.0.1 REQUIRE_API_KEY=true INITIAL_PASSWORD=… JWT_SECRET=… API_KEY_SECRET=… omniroute serve --headless --port 20128` |
| Ressourcen (gemessen) | Installation ≈ **3 GB** (npm, 1329 Pakete); RAM im Leerlauf ≈ **510–660 MB** (2 Prozesse) |
| Kostenregel in NEMESIS | Gratis nur bei Preis 0 laut `/v1/models`. Kein `pricing` (z.B. `auto/*`-Kombis) = unbekannt = gesperrt. |
| Getestet | ✅ **echt**: Health 200, `/v1/models` ohne Schlüssel 401, mit Schlüssel 200 (247 Modelle; 7 mit Preis 0, 127 kostenpflichtig, 113 ohne Preis), Chat ohne Schlüssel 401, falscher Schlüssel → Warnung. ✅ Vertragstests. ✅ **echt (Phase 2):** Chat NEMESIS → OmniRoute → lokaler Test-Anbieter mit `X-OmniRoute-Decision`; `ddgw` wird auch beim echten OmniRoute nicht angefragt. ⛔ Echte Gratis-Cloud-Anbieter: kein Schlüssel. **Hinweis:** Selbst angelegte Knoten-Modelle erscheinen nicht im Katalog (kein Preis) → nur als vom Admin bestätigtes „eigenes Modell“ nutzbar. |
| Wichtiger Befund | Die 7 Modelle mit Preis 0 im Werkszustand kommen von `ddgw/…` (nach Namen und OmniRoute-README ein Zugang über die DuckDuckGo-Weboberfläche, also **keine offizielle API**) und `unc/…` (Herkunft noch ungeprüft). Phase 2 lässt nur Anbieter aus einer Freigabeliste offizieller API-Zugänge zu; alles andere bleibt gesperrt. Echte Gratis-Modelle erfordern das Verbinden eigener Anbieter-Konten (z.B. Groq, Gemini, OpenRouter `:free`) im OmniRoute-Dashboard bzw. über die Verwaltungs-API. |

## OpenHands: Software-Ausführung
| | |
|---|---|
| Quelle | https://github.com/OpenHands/software-agent-sdk · PyPI `openhands-agent-server`, `openhands-sdk` |
| Lizenz | MIT |
| Geprüfte Version | **openhands-agent-server 1.64.0** (24.11.2026), Python ≥ 3.12 |
| Doku-Quellen | https://docs.openhands.dev/sdk · OpenAPI aus dem Paket: [`docs/integrationen/openhands-endpunkte.md`](integrationen/openhands-endpunkte.md) |
| Genutzte Endpunkte (Phase 1) | `GET /alive`, `/ready`, `/server_info` (ohne Schlüssel) · `GET /api/conversations/count` (Schutzprüfung) |
| Geplant (Phase 3, alle in der OpenAPI vorhanden) | `POST /api/conversations` (StartConversationRequest: `workspace`, `agent_settings.llm` mit `model`/`base_url`/`api_key` → OmniRoute), `POST …/{id}/run`, `/pause`, `/interrupt`, `GET …/{id}/events`, `GET /api/conversations/{id}/git/diff`, `…/file/download` |
| Auth | Header `X-Session-API-Key`; Server-Start mit `OH_SESSION_API_KEYS_0=<geheim>` |
| Betrieb über Worker | Optional: NEMESIS-Worker auf dem OpenHands-Rechner holt Anfragen ab (`/worker/abholen`, `/worker/antwort`) und leitet nur die obigen dokumentierten Pfade an `127.0.0.1:8000` weiter. Getestet ✅ echt mit 1.64.0 (x86, lokal); ARM/Oracle ❌ nicht getestet |
| Start | `pip install openhands-agent-server==1.64.0` → `OH_SESSION_API_KEYS_0=… python -m openhands.agent_server --host 127.0.0.1 --port 8000` |
| Ressourcen (gemessen) | RAM im Leerlauf ≈ **360 MB**; bei Aufträgen zusätzlich Werkzeuge/Workspace. Empfehlung: **Worker-PC**, nicht der 4-GB-Server |
| Getestet | ✅ **echt**: Lebenszeichen, Version 1.64.0, 33 Werkzeuge, Bereitschaft, ohne Schlüssel 401, mit Schlüssel 200. ✅ Vertragstests (offener Server = Fehler, falscher Schlüssel = Warnung, Dienst aus = verständlicher Fehler). ❌ Noch kein Programmierauftrag (Phase 3) |
| Sicherheitshinweis | Die Standard-Laufzeit ist `local` (Code läuft auf dem Rechner des Agent Servers) → nur auf einem isolierten Worker oder in einem Container betreiben |

## OpenClaw: Agenten und Automationen
| | |
|---|---|
| Quelle | https://github.com/openclaw/openclaw · npm `openclaw` |
| Lizenz | MIT |
| Version | npm aktuell **2026.11.8**; Doku gelesen aus **2026.11.6**; **Node ≥ 24.16** nötig |
| Doku-Quellen | `docs/gateway/tools-invoke-http-api.md`, `docs/gateway/openai-http-api.md`, `docs/gateway/health.md`, `docs/tools/browser/agent-tools.md`, `docs/nodes/computer-use.md` (im npm-Paket enthalten) |
| Genutzte Endpunkte | `GET /healthz`, `/readyz` · `POST /tools/invoke` (Bearer; Schutzprüfung mit `sessions_list`, Werkzeug `browser`) · `POST /v1/chat/completions` (`model: openclaw/<agentId>`, muss im Gateway aktiviert sein) |
| Sicherheit laut Doku | Das Gateway-Token ist ein **Betreiber-Schlüssel mit vollen Rechten**. HTTP sperrt standardmäßig `exec`, `shell`, `fs_write` usw. Nur loopback/privat betreiben. **Pro Kunde eigene Instanz** (keine geteilte Instanz für unabhängige Kunden). |
| Getestet | ✅ Vertragstests (Gesundheit, Schutzprüfung, Browser-Profil erzwungen, interne URLs gesperrt, Freigaben). ❌ **BLOCKED: kein echtes Gateway**. Node 24 ist in der Entwicklungsumgebung nicht verfügbar (Download vom Sicherheitssystem blockiert). |

## DeepSeek: kostenpflichtiges Modell (offizielle API)
- Quelle: offizielle Doku `api-docs.deepseek.com` (Stand 22.12.2026, über Suchergebnisse gelesen; die Seiten selbst sind aus der Entwicklungsumgebung nicht erreichbar).
- Endpunkt: `POST https://api.deepseek.com/chat/completions` (OpenAI-kompatibel), Modell-Liste `GET https://api.deepseek.com/models`, Auth `Authorization: Bearer <DEEPSEEK_API_KEY>`.
- Modelle: `deepseek-flash` (DeepSeek-V4.1-Flash) und `deepseek-v4-pro`. Die alten Namen `deepseek-chat`/`deepseek-reasoner` werden abgeschaltet. JSON-Ausgabe wird unterstützt.
- Preise (USD pro 1 Mio. Tokens, Nebenzeit/Hauptzeit): flash Eingabe 0.15/0.30, Ausgabe 0.60/1.20; v4-pro Eingabe 0.66/1.32, Ausgabe 1.98/3.96. Gleichzeitige Anfragen: 500 (Hauptzeit) bzw. 2500 (Nebenzeit).
- Kosten: **immer kostenpflichtig** (aufgeladenes Guthaben). In NEMESIS nur mit PREMIUM-Modus, Freigabe (Muster z. B. `deepseek-*`, Tagesbudget, Preis) und ausdrücklicher Wahl des Modells `deepseek` oder `deepseekpro` beim Agenten. Nie automatischer Ersatz. Guthaben leer (402) oder Budget erreicht: weiter mit Gratis-Modellen.
- Schlüssel: Lab → KI-Schlüssel (wird als `DEEPSEEK_API_KEY` in `.env` gespeichert, live geprüft über die Modell-Liste).
- Test: Vertragstest gegen lokalen Testserver (`tests/deepseek.test.js`). Mit echtem DeepSeek: **nicht getestet** (kein Schlüssel in der Entwicklungsumgebung).

## Zusammenspiel (Ziel, ab Phase 2–5)
```
Smartphone ─► NEMESIS Command Center (Zentrale) ─► Orchestrator (engine.js)
                                               ├─► Modelle: router.js (Kosten-Gate) ─► Gratis-Anbieter direkt | OmniRoute /v1
                                               ├─► Code-Aufträge ─► OpenHands Agent Server (Worker) ─LLM─► OmniRoute
                                               └─► Automationen/Browser ─► OpenClaw-Gateway (Worker)  ─LLM─► OmniRoute
```


## Telegram Bot API: Knöpfe und Rückmeldungen (31.12.2026)
- Offizielle Doku: https://core.telegram.org/bots/api, `sendMessage` mit `reply_markup` (InlineKeyboardMarkup, `callback_data` 1–64 Bytes), `callback_query` über `getUpdates`, `answerCallbackQuery`.
- Genutzt für Freigaben aus der Zentrale (`f:j:<code>` / `f:n:<code>`). Nur gekoppelte Chats werden ausgewertet.

## Stripe Payment Links (Agenten-Laden, 31.12.2026)
- Offizielle Doku: https://docs.stripe.com/payment-links, Nach der Zahlung: https://docs.stripe.com/payment-links/post-payment (Weiterleitung auf eine eigene Adresse).
- NEMESIS ruft **keine** Stripe-API auf und speichert keine Zahlungsdaten. Der Betreiber erstellt den Link im eigenen Stripe-Konto und trägt ihn ein. Die Weiterleitung zeigt auf die geheime Download-Adresse.
- Noch nicht umgesetzt: Kaufprüfung per Webhook (`checkout.session.completed`). Mit echtem Stripe ist noch nichts getestet.

## JSON-Modus der Anbieter (`response_format`, 30.12.2026)
Agenten-Aufrufe (`anforderungen: ["json"]`) senden `response_format: {"type":"json_object"}` **nur** an Anbieter, die das offiziell dokumentieren. Alle drei verlangen, dass „JSON“ im Prompt steht (die Agenten-Anweisung erfüllt das; sonst wird der Modus nicht gesetzt). Lehnt ein Modell den Modus ab (HTTP 400/422), wird einmal ohne wiederholt. Denk-Modelle (reasoning) bekommen ihn nicht.
| Anbieter | Quelle |
|---|---|
| Groq | https://console.groq.com/docs/structured-outputs (JSON Object Mode), https://console.groq.com/docs/api-reference |
| Mistral | https://docs.mistral.ai/api/endpoint/chat, https://docs.mistral.ai/resources/known-limitations (Wort „JSON“ im Prompt nötig) |
| DeepSeek | https://api-docs.deepseek.com/guides/json_mode/ |
Nicht genutzt: Gemini (OpenAI-Kompatibilität dokumentiert `json_object` nicht eindeutig: https://ai.google.dev/gemini-api/docs/openai), übrige Anbieter. Getestet nur gegen einen lokalen Testserver (`tests/jsonmodus.test.js`), nicht gegen die echten APIs (keine Schlüssel in der Entwicklungsumgebung).
