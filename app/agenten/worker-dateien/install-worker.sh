#!/usr/bin/env bash
# NEMESIS Worker installieren (z.B. Oracle Cloud Always Free, Ubuntu 24.04, ARM oder x86).
# Aufruf (Befehl kommt aus der Zentrale > Integrationen > OpenHands > "Oracle-Worker verbinden"),
# per SSH oder beim Anlegen der VM als Cloud-init-Skript (erste Zeile #!/bin/bash):
#   curl -fsSL https://<deine-domain>/worker/installieren | sudo bash -s -- https://<deine-domain> nxw_...
# Richtet ein: OpenHands Agent Server 1.64.0 (nur lokal 127.0.0.1:8000, mit zufaelligem Schluessel)
#              + NEMESIS-Worker (verbindet sich selbst mit NEMESIS, keine offenen Ports noetig).
# Beides laeuft als eigener Benutzer ohne Root-Rechte. Erneut ausfuehren = Aktualisieren/Reparieren.
set -euo pipefail
NEMESIS_URL="${1:-}"; SCHLUESSEL="${2:-}"
OH_VERSION="1.64.0"; BASIS=/opt/nemesis-worker; NUTZER=nemesis-worker
ok(){ printf '\033[32m✓\033[0m %s\n' "$*"; }; nein(){ printf '\033[31m✗ %s\033[0m\n' "$*"; exit 1; }; info(){ printf '  %s\n' "$*"; }

[ "$(id -u)" -eq 0 ] || nein "Bitte mit sudo ausfuehren (der Befehl aus der Zentrale enthaelt sudo)."
[[ "$NEMESIS_URL" =~ ^https?://[^/]+$ ]] || nein "NEMESIS-Adresse fehlt. Bitte den kompletten Befehl aus der Zentrale kopieren."
[[ "$SCHLUESSEL" =~ ^nxw_[A-Za-z0-9_-]{20,}$ ]] || nein "Worker-Schluessel fehlt. Bitte den kompletten Befehl aus der Zentrale kopieren."
. /etc/os-release 2>/dev/null || true
ok "System: ${PRETTY_NAME:-unbekannt} ($(uname -m)), $(awk '/MemTotal/{printf "%.1f GB RAM", $2/1048576}' /proc/meminfo)"

info "Pakete installieren (Python, Node.js) ..."
export DEBIAN_FRONTEND=noninteractive
# Frischer Server: automatische Updates koennen apt kurz sperren -> bis 10 Minuten warten statt abbrechen
APT="apt-get -o DPkg::Lock::Timeout=600"
$APT update -qq >/dev/null
$APT install -y -qq python3 python3-venv python3-pip nodejs ca-certificates curl git >/dev/null
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,12) else 1)' || nein "Python 3.12 oder neuer noetig ($(python3 --version)). Bitte Ubuntu 24.04 verwenden."
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' || nein "Node.js 18 oder neuer noetig ($(node --version))."
ok "Python $(python3 --version | cut -d' ' -f2), Node $(node --version)"

id "$NUTZER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$BASIS" --shell /usr/sbin/nologin "$NUTZER"
install -d -o "$NUTZER" -g "$NUTZER" -m 750 "$BASIS" "$BASIS/arbeit"

info "OpenHands Agent Server $OH_VERSION installieren (dauert einige Minuten) ..."
[ -x "$BASIS/venv/bin/python" ] || sudo -u "$NUTZER" python3 -m venv "$BASIS/venv"
sudo -u "$NUTZER" "$BASIS/venv/bin/pip" install -q --upgrade pip >/dev/null
sudo -u "$NUTZER" "$BASIS/venv/bin/pip" install -q "openhands-agent-server==$OH_VERSION" >/dev/null
ok "OpenHands installiert"

curl -fsSL "$NEMESIS_URL/worker/programm" -o "$BASIS/nemesis-worker.js.neu" || nein "Worker-Programm konnte nicht von $NEMESIS_URL geladen werden."
node --check "$BASIS/nemesis-worker.js.neu" 2>/dev/null || { cp "$BASIS/nemesis-worker.js.neu" "$BASIS/probe.js"; node --check "$BASIS/probe.js" || nein "Worker-Programm beschaedigt."; rm -f "$BASIS/probe.js"; }
mv "$BASIS/nemesis-worker.js.neu" "$BASIS/nemesis-worker.js"

# OpenHands-Schluessel: bleibt nur auf diesem Server
OH_KEY=""; [ -f "$BASIS/openhands.env" ] && OH_KEY=$(grep '^OH_SESSION_API_KEYS_0=' "$BASIS/openhands.env" | cut -d= -f2-)
[ -n "$OH_KEY" ] || OH_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(24))')
umask 077
printf 'OH_SESSION_API_KEYS_0=%s\nOPENHANDS_SUPPRESS_BANNER=1\n' "$OH_KEY" > "$BASIS/openhands.env"
printf 'NEMESIS_URL=%s\nNEMESIS_WORKER_SCHLUESSEL=%s\nOH_URL=http://127.0.0.1:8000\nOH_SESSION_KEY=%s\n' "$NEMESIS_URL" "$SCHLUESSEL" "$OH_KEY" > "$BASIS/worker.env"
chown "$NUTZER:$NUTZER" "$BASIS/openhands.env" "$BASIS/worker.env" "$BASIS/nemesis-worker.js"; chmod 600 "$BASIS/openhands.env" "$BASIS/worker.env"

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
systemctl daemon-reload
systemctl enable nemesis-openhands nemesis-worker >/dev/null 2>&1
systemctl restart nemesis-openhands nemesis-worker

info "Warte auf OpenHands ..."
for i in $(seq 1 60); do curl -fs http://127.0.0.1:8000/alive >/dev/null 2>&1 && break; sleep 2; done
curl -fs http://127.0.0.1:8000/alive >/dev/null 2>&1 || nein "OpenHands startet nicht. Fehler ansehen: sudo journalctl -u nemesis-openhands -n 50"
ok "OpenHands laeuft (nur lokal erreichbar)"
sleep 3
systemctl is-active --quiet nemesis-worker || nein "Worker startet nicht. Fehler ansehen: sudo journalctl -u nemesis-worker -n 50"
ok "Worker verbunden mit $NEMESIS_URL"
echo
ok "Fertig. Zurueck in die Zentrale > Integrationen > OpenHands > 'Verbindung testen'."
