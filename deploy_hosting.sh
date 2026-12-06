#!/bin/bash
# ==============================================================================
# Build & Deploy REACTInterface + Ketcher Standalone to Firebase Hosting
# ==============================================================================
# Serves static Angular SPA (/) and Ketcher (/ketcher/*) at $0 on Firebase CDN
# and proxies /api/** -> reactcloud and /api/analysis/** -> analysiscloud
# in europe-west1.
#
# Usage:
#   ./deploy_hosting.sh              # Deploy live to https://blurock-database.web.app
#   ./deploy_hosting.sh --preview    # Deploy to a temporary preview channel first
#   ./deploy_hosting.sh --build-only # Build static Hosting bundle without deploying
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ID="${GCP_PROJECT:-blurock-database}"
MODE="live"

for arg in "$@"; do
  case "$arg" in
    --preview) MODE="preview" ;;
    --build-only) MODE="build-only" ;;
    *)
      echo "Unknown option: $arg (supported: --preview, --build-only)" >&2
      exit 1
      ;;
  esac
done

KETCHER_DIST="${SCRIPT_DIR}/ketcher/example/dist/standalone"
INTERFACE_DIR="${SCRIPT_DIR}/REACTInterface"
HOSTING_OUT="${INTERFACE_DIR}/dist/reactinterface/browser"

if [[ ! -f "${KETCHER_DIST}/index.html" ]]; then
  echo "Error: Ketcher Standalone bundle not found at ${KETCHER_DIST}/index.html" >&2
  echo "Build it first with: (cd ketcher/example && npm run build:standalone)" >&2
  exit 1
fi

echo "=== 1/2 Building REACTInterface production bundle + Ketcher static assets ==="
cd "$INTERFACE_DIR"
npm run build:hosting

if [[ ! -f "${HOSTING_OUT}/index.html" || ! -f "${HOSTING_OUT}/ketcher/index.html" ]]; then
  echo "Error: Expected Hosting outputs missing under ${HOSTING_OUT}" >&2
  exit 1
fi

echo "Verified Hosting bundle:"
echo "  - Angular SPA: ${HOSTING_OUT}/index.html"
echo "  - Ketcher:     ${HOSTING_OUT}/ketcher/index.html"

if [[ "$MODE" == "build-only" ]]; then
  echo "Build-only mode complete."
  exit 0
fi

echo "=== 2/2 Deploying to Firebase Hosting (project: $PROJECT_ID, mode: $MODE) ==="
if [[ "$MODE" == "preview" ]]; then
  npx -y firebase-tools@latest hosting:channel:deploy preview-phase1 \
    --project "$PROJECT_ID" \
    --expires 7d \
    --non-interactive
else
  npx -y firebase-tools@latest deploy \
    --only hosting \
    --project "$PROJECT_ID" \
    --non-interactive
  echo ""
  echo "Live Hosting URL: https://${PROJECT_ID}.web.app"
  echo "Verify API rewrites:"
  echo "  curl -fsS https://${PROJECT_ID}.web.app/api/health"
  echo "  curl -fsS https://${PROJECT_ID}.web.app/api/analysis/health"
fi
