# Performance-Messung B1/B2 (2026-12-12)

Skript: tests/../docs/messungen (gleiches Skript, gleiche Daten). Alt = Commit 17eb39d, Neu = nach Reparatur.

```
ALT:
{
 "audit_anhaengen_bei_1000": "0.616 ms",
 "audit_anhaengen_bei_5000": "1.745 ms",
 "audit_anhaengen_bei_10000": "5.331 ms",
 "laufliste_bei_200": "92.7 ms",
 "laufliste_bei_2000": "1011.9 ms",
 "audit_kette_ok": true,
 "audit_eintraege": 10202
}
NEU:
node:internal/modules/cjs/loader:1433
  throw err;
  ^

Error: Cannot find module './app/agenten/engine.js'
Require stack:
- /tmp/claude-0/-home-user-Nemesis-Employee-AI/6f85daf0-d837-59d0-86c8-90fcfa927f74/scratchpad/perf-klein.js
    at Function._resolveFilename (node:internal/modules/cjs/loader:1430:15)
    at defaultResolveImpl (node:internal/modules/cjs/loader:1040:19)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1045:22)
    at Function._load (node:internal/modules/cjs/loader:1216:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:254:19)
    at Module.require (node:internal/modules/cjs/loader:1527:12)
    at require (node:internal/modules/helpers:147:16)
    at Object.<anonymous> (/tmp/claude-0/-home-user-Nemesis-Employee-AI/6f85daf0-d837-59d0-86c8-90fcfa927f74/scratchpad/perf-klein.js:3:26)
    at Module._compile (node:internal/modules/cjs/loader:1781:14)
    at Object..js (node:internal/modules/cjs/loader:1913:10) {
  code: 'MODULE_NOT_FOUND',
  requireStack: [
    '/tmp/claude-0/-home-user-Nemesis-Employee-AI/6f85daf0-d837-59d0-86c8-90fcfa927f74/scratchpad/perf-klein.js'
  ]
}

Node.js v22.23.5
NEU (50000 Eintraege):
{
 "audit_anhaengen_bei_1000": "0.011 ms",
 "audit_anhaengen_bei_10000": "0.008 ms",
 "audit_anhaengen_bei_50000": "0.007 ms",
 "laufliste_bei_200": "0.5 ms",
 "laufliste_bei_2000": "4.3 ms",
 "audit_kette_ok": true,
 "audit_eintraege": 50202
}
```
