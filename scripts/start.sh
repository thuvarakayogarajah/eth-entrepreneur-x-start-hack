#!/usr/bin/env bash
# Starts the app in Docker with the address phones use to reach it (for the QR code of the phone hand-off).
# Usage: scripts/start.sh            (detects this computer's address on the local network)
#        PUBLIC_BASE_URL=http://192.168.1.20:8080 scripts/start.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${PUBLIC_BASE_URL:-}" ]]; then
  ip=""
  if command -v ipconfig >/dev/null 2>&1; then          # macOS
    ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  fi
  if [[ -z "$ip" ]] && command -v hostname >/dev/null 2>&1; then   # Linux
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  if [[ -z "$ip" ]]; then
    echo "Could not find this computer's network address. Set PUBLIC_BASE_URL=http://<address>:8080 and run again." >&2
    exit 1
  fi
  export PUBLIC_BASE_URL="http://$ip:8080"
fi

echo "Phones reach this computer at $PUBLIC_BASE_URL (same Wi-Fi needed)."
docker compose up -d --build
echo "Counter app: http://localhost"
