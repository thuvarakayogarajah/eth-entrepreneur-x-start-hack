#!/usr/bin/env bash
# Builds the frontend and publishes a self-contained single executable.
# Usage: scripts/publish.sh [runtime-id]   (default: win-x64; e.g. osx-arm64, linux-x64)
set -euo pipefail
RID="${1:-win-x64}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

(cd "$ROOT/web" && npm ci && npm run build)
dotnet publish "$ROOT/src/VaccNav.Api" -c Release -r "$RID" -o "$ROOT/artifacts/$RID"
echo "Published to artifacts/$RID"
