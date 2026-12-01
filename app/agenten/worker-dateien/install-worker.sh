#!/usr/bin/env bash
# NEMESIS Worker installieren: zweiter Server fuer OpenHands + OpenClaw (z.B. DigitalOcean, Oracle; Ubuntu 24.04, x86 oder ARM).
# Aufruf (Befehl kommt aus der Zentrale > Integrationen > OpenHands > "Worker verbinden"),
# per Konsole/SSH oder beim Anlegen der VM als Cloud-init-Skript (erste Zeile #!/bin/bash):
#   curl -fsSL https://<deine-domain>/worker/installieren | sudo bash -s -- https://<deine-domain> nxw_...
# Richtet ein:
#   - OpenHands Agent Server 1.64.0  (nur lokal 127.0.0.1:8000, zufaelliger Schluessel)
#   - OpenClaw Gateway               (nur lokal 127.0.0.1:18789, zufaelliges Token; Node 24 laut offizieller Anleitung)
#   - NEMESIS-Worker                 (verbindet sich selbst mit NEMESIS, keine offenen Ports noetig)
# Alles laeuft als eigener Benutzer ohne Root-Rechte. Erneut ausfuehren = Aktualisieren/Reparieren.
set -euo pipefail
NEMESIS_URL="${1:-}"; SCHLUESSEL="${2:-}"
OH_VERSION="1.64.0"; OC_VERSION="2026.11.6"; BASIS=/opt/nemesis-worker; NUTZER=nemesis-worker
ok(){ printf '\033[32m✓\033[0m %s\n' "$*"; }; nein(){ printf '\033[31m✗ %s\033[0m\n' "$*"; exit 1; }; info(){ printf '  %s\n' "$*"; }
warn(){ printf '\033[33m! %s\033[0m\n' "$*"; }

[ "$(id -u)" -eq 0 ] || nein "Bitte mit sudo ausfuehren (der Befehl aus der Zentrale enthaelt sudo)."
[[ "$NEMESIS_URL" =~ ^https?://[^/]+$ ]] || nein "NEMESIS-Adresse fehlt. Bitte den kompletten Befehl aus der Zentrale kopieren."
[[ "$SCHLUESSEL" =~ ^nxw_[A-Za-z0-9_-]{20,}$ ]] || nein "Worker-Schluessel fehlt. Bitte den kompletten Befehl aus der Zentrale kopieren."
. /etc/os-release 2>/dev/null || true
RAM_MB=$(awk '/MemTotal/{printf "%d", $2/1024}' /proc/meminfo)
ok "System: ${PRETTY_NAME:-unbekannt} ($(uname -m)), $RAM_MB MB RAM"

# Kleine Server (1-2 GB): Auslagerungsspeicher wie in der OpenClaw-Anleitung empfohlen
if [ "$RAM_MB" -lt 3500 ] && ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && \
  { grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab; } && ok "2 GB Auslagerungsspeicher eingerichtet" || warn "Auslagerungsspeicher nicht eingerichtet"
fi

info "Pakete installieren (Python, Node.js 24) ..."
export DEBIAN_FRONTEND=noninteractive
# Frischer Server: automatische Updates koennen apt kurz sperren -> bis 10 Minuten warten statt abbrechen
APT="apt-get -o DPkg::Lock::Timeout=600"
$APT update -qq >/dev/null
$APT install -y -qq python3 python3-venv python3-pip ca-certificates curl git >/dev/null
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,12) else 1)' || nein "Python 3.12 oder neuer noetig ($(python3 --version)). Bitte Ubuntu 24.04 verwenden."
# Node.js 24 (OpenClaw braucht >= 24.16), Bezugsweg wie in der offiziellen OpenClaw-Anleitung fuer DigitalOcean
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a===24&&b>=16||a>=26?0:1)' 2>/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null 2>&1 || nein "Node.js-Paketquelle nicht erreichbar."
  $APT install -y -qq nodejs >/dev/null
fi
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' || nein "Node.js fehlt ($(node --version 2>/dev/null))."
ok "Python $(python3 --version | cut -d' ' -f2), Node $(node --version)"

id "$NUTZER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$BASIS" --shell /usr/sbin/nologin "$NUTZER"
install -d -o "$NUTZER" -g "$NUTZER" -m 750 "$BASIS" "$BASIS/arbeit"

info "OpenHands Agent Server $OH_VERSION installieren (dauert einige Minuten) ..."
[ -x "$BASIS/venv/bin/python" ] || sudo -u "$NUTZER" python3 -m venv "$BASIS/venv"
sudo -u "$NUTZER" "$BASIS/venv/bin/pip" install -q --upgrade pip >/dev/null
sudo -u "$NUTZER" "$BASIS/venv/bin/pip" install -q "openhands-agent-server==$OH_VERSION" >/dev/null
ok "OpenHands installiert"

OC_OK=""
info "OpenClaw $OC_VERSION installieren ..."
if npm install -g --no-fund --no-audit "openclaw@$OC_VERSION" >/dev/null 2>&1 && command -v openclaw >/dev/null; then
  # Nur lokal, Anmeldung per Token (OPENCLAW_GATEWAY_TOKEN, siehe docs/gateway); Zustand im Worker-Ordner
  sudo -u "$NUTZER" env HOME="$BASIS" openclaw config set gateway.mode local >/dev/null 2>&1 || true
  sudo -u "$NUTZER" env HOME="$BASIS" openclaw config set gateway.bind loopback >/dev/null 2>&1 || true
  OC_OK=1; ok "OpenClaw installiert"
else
  warn "OpenClaw konnte nicht installiert werden. OpenHands funktioniert trotzdem; Installation spaeter erneut ausfuehren."
fi

curl -fsSL "$NEMESIS_URL/worker/programm" -o "$BASIS/nemesis-worker.js.neu" || nein "Worker-Programm konnte nicht von $NEMESIS_URL geladen werden."
cp "$BASIS/nemesis-worker.js.neu" "$BASIS/probe.js"; node --check "$BASIS/probe.js" || nein "Worker-Programm beschaedigt."; rm -f "$BASIS/probe.js"
mv "$BASIS/nemesis-worker.js.neu" "$BASIS/nemesis-worker.js"

# Schluessel: bleiben nur auf diesem Server (bei erneutem Lauf wiederverwendet)
alt(){ [ -f "$1" ] && grep "^$2=" "$1" | cut -d= -f2- || true; }
OH_KEY=$(alt "$BASIS/openhands.env" OH_SESSION_API_KEYS_0); [ -n "$OH_KEY" ] || OH_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(24))')
OC_TOKEN=$(alt "$BASIS/openclaw.env" OPENCLAW_GATEWAY_TOKEN); [ -n "$OC_TOKEN" ] || OC_TOKEN=$(python3 -c 'import secrets; print(secrets.token_hex(24))')
umask 077
printf 'OH_SESSION_API_KEYS_0=%s\nOPENHANDS_SUPPRESS_BANNER=1\n' "$OH_KEY" > "$BASIS/openhands.env"
printf 'OPENCLAW_GATEWAY_TOKEN=%s\nOPENCLAW_NO_RESPAWN=1\nHOME=%s\n' "$OC_TOKEN" "$BASIS" > "$BASIS/openclaw.env"
printf 'NEMESIS_URL=%s\nNEMESIS_WORKER_SCHLUESSEL=%s\nOH_URL=http://127.0.0.1:8000\nOH_SESSION_KEY=%s\nOC_URL=http://127.0.0.1:18789\nOC_GATEWAY_TOKEN=%s\n' \
  "$NEMESIS_URL" "$SCHLUESSEL" "$OH_KEY" "$OC_TOKEN" > "$BASIS/worker.env"
chown "$NUTZER:$NUTZER" "$BASIS/openhands.env" "$BASIS/openclaw.env" "$BASIS/worker.env" "$BASIS/nemesis-worker.js"
chmod 600 "$BASIS/openhands.env" "$BASIS/openclaw.env" "$BASIS/worker.env"

cat > /etc/systemd/system/nemesis-openhands.service <<EOF
[Unit]
Description=NEMESIS: OpenHands Agent Server (nur lokal)
After=network-online.target
[Service]
User=$NUTZER
WorkingDirectory=$BASIS/arbeit
EnvironmentFile=$BASIS/openhands.env
ExecStart=$BASIS/venv/bin/python -m openhands.agent_server --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
EOF
if [ -n "$OC_OK" ]; then
cat > /etc/systemd/system/nemesis-openclaw.service <<EOF
[Unit]
Description=NEMESIS: OpenClaw Gateway (nur lokal)
After=network-online.target
[Service]
User=$NUTZER
WorkingDirectory=$BASIS
EnvironmentFile=$BASIS/openclaw.env
ExecStart=$(command -v openclaw) gateway --port 18789
Restart=always
RestartSec=5
RestartPreventExitStatus=78
TimeoutStartSec=90
TimeoutStopSec=330
KillMode=mixed
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
EOF
fi
cat > /etc/systemd/system/nemesis-worker.service <<EOF
[Unit]
Description=NEMESIS: Worker-Verbindung zu $NEMESIS_URL
After=network-online.target nemesis-openhands.service
[Service]
User=$NUTZER
EnvironmentFile=$BASIS/worker.env
ExecStart=$(command -v node) $BASIS/nemesis-worker.js
Restart=always
RestartSec=5
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
EOF
DIENSTE="nemesis-openhands nemesis-worker"; [ -n "$OC_OK" ] && DIENSTE="$DIENSTE nemesis-openclaw"
systemctl daemon-reload
systemctl enable $DIENSTE >/dev/null 2>&1
systemctl restart $DIENSTE

info "Warte auf OpenHands ..."
for i in $(seq 1 60); do curl -fs http://127.0.0.1:8000/alive >/dev/null 2>&1 && break; sleep 2; done
curl -fs http://127.0.0.1:8000/alive >/dev/null 2>&1 || nein "OpenHands startet nicht. Fehler ansehen: sudo journalctl -u nemesis-openhands -n 50"
ok "OpenHands laeuft (nur lokal erreichbar)"
if [ -n "$OC_OK" ]; then
  info "Warte auf OpenClaw ..."
  for i in $(seq 1 45); do curl -fs http://127.0.0.1:18789/healthz >/dev/null 2>&1 && break; sleep 2; done
  if curl -fs http://127.0.0.1:18789/healthz >/dev/null 2>&1; then ok "OpenClaw laeuft (nur lokal erreichbar)"
  else warn "OpenClaw startet noch nicht. OpenHands funktioniert trotzdem. Fehler ansehen: sudo journalctl -u nemesis-openclaw -n 50"; fi
fi
sleep 3
systemctl is-active --quiet nemesis-worker || nein "Worker startet nicht. Fehler ansehen: sudo journalctl -u nemesis-worker -n 50"
ok "Worker verbunden mit $NEMESIS_URL"
echo
ok "Fertig. Zurueck in die Zentrale > Integrationen > 'Verbindung testen' (OpenHands und OpenClaw)."
