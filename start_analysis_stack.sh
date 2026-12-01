#!/usr/bin/env bash
# ==============================================================================
# AnalysisCloud Local Docker Stack Manager (Build, Start, Stop, Restart, Logs)
# ==============================================================================
# Mirrors start_react_stack.sh for the AnalysisCloud Docker container on :8086.
#
# Usage:
#   ./start_analysis_stack.sh            # Stop + Rebuild + Start (detached)
#   ./start_analysis_stack.sh --start    # Start without rebuilding
#   ./start_analysis_stack.sh --stop     # Stop any running analysiscloud containers
#   ./start_analysis_stack.sh --status   # Check container & /health status
#   ./start_analysis_stack.sh --logs     # Follow container logs
#   ./start_analysis_stack.sh --shell    # Open interactive bash inside container
#   ./start_analysis_stack.sh --help     # Show this help
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/docker-compose.analysis.yml"
IMAGE_NAME="analysiscloud:dev"
CONTAINER_NAME="analysiscloud-orchestrator"
PORT="${ANALYSIS_PORT:-8086}"
GCP_PROJECT="${GCP_PROJECT:-blurock-database}"
GCS_BUCKET="${GCS_BUCKET:-blurock-database.appspot.com}"
IPC_SECRET="${REACT_IPC_SECRET:-react-cloud-internal-ipc-shared-secret}"
ADC_DIR="${HOME}/.config/gcloud"
ADC_FILE="${ADC_DIR}/application_default_credentials.json"

print_help() {
  sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
}

stop_containers() {
  echo "[AnalysisCloud] Stopping running ${IMAGE_NAME} containers..."
  local ids
  ids="$(docker ps -aq --filter "name=^/${CONTAINER_NAME}$" --filter "status=running" 2>/dev/null || true)"
  local ancestor_ids
  ancestor_ids="$(docker ps -q --filter "ancestor=${IMAGE_NAME}" 2>/dev/null || true)"
  local all_ids
  all_ids="$(printf '%s\n%s\n' "${ids}" "${ancestor_ids}" | awk 'NF && !seen[$0]++')"

  if [[ -n "${all_ids}" ]]; then
    # shellcheck disable=SC2086
    docker stop ${all_ids} >/dev/null
    echo "[AnalysisCloud] Stopped container(s): ${all_ids//$'\n'/ }"
  else
    echo "[AnalysisCloud] No running ${IMAGE_NAME} containers found."
  fi

  # Remove stopped named container if present
  if docker ps -aq --filter "name=^/${CONTAINER_NAME}$" | grep -q .; then
    docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
  fi
}

build_image() {
  echo "[AnalysisCloud] Building ${IMAGE_NAME} via BuildKit..."
  cd "${SCRIPT_DIR}"
  DOCKER_BUILDKIT=1 docker compose -f "${COMPOSE_FILE}" build
}

start_container() {
  if [[ ! -f "${ADC_FILE}" ]]; then
    echo "[AnalysisCloud] Warning: ${ADC_FILE} not found."
    echo "                Run 'gcloud auth application-default login' on your Mac so Firestore/GCS work."
  fi

  # Ensure no conflicting container holds the name or port
  stop_containers

  echo "[AnalysisCloud] Starting ${CONTAINER_NAME} on http://localhost:${PORT} ..."
  local mount_args=()
  if [[ -d "${ADC_DIR}" ]]; then
    mount_args+=(
      -v "${ADC_DIR}:/root/.config/gcloud:ro"
      -e "GOOGLE_APPLICATION_CREDENTIALS=/root/.config/gcloud/application_default_credentials.json"
    )
  fi

  docker run -d \
    --name "${CONTAINER_NAME}" \
    --rm \
    --init \
    -p "${PORT}:8086" \
    -e "PORT=8086" \
    -e "GCP_PROJECT=${GCP_PROJECT}" \
    -e "GCS_BUCKET=${GCS_BUCKET}" \
    -e "REACT_IPC_SECRET=${IPC_SECRET}" \
    -e "REACTROOT=/opt/react" \
    -e "CCROOT=/opt/react" \
    -e "ANALYSIS_BASE=/opt/analysis/stable" \
    -e "REACTION_BASE=/opt/analysis/reaction" \
    "${mount_args[@]}" \
    "${IMAGE_NAME}" >/dev/null

  # Wait up to 15s for /health
  for _ in $(seq 1 15); do
    if curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
      echo "[AnalysisCloud] Ready at http://localhost:${PORT}"
      curl -s "http://127.0.0.1:${PORT}/health"
      echo ""
      echo "[AnalysisCloud] View logs anytime with: ./start_analysis_stack.sh --logs"
      return 0
    fi
    sleep 1
  done

  echo "[AnalysisCloud] Container started, but /health did not respond within 15s. Recent logs:"
  docker logs --tail 40 "${CONTAINER_NAME}" || true
  return 1
}

show_status() {
  if docker ps --filter "name=^/${CONTAINER_NAME}$" --format '{{.Names}} ({{.Status}})' | grep -q .; then
    echo "[AnalysisCloud] Container: $(docker ps --filter "name=^/${CONTAINER_NAME}$" --format '{{.Names}} — {{.Status}} — {{.Ports}}')"
    echo -n "[AnalysisCloud] Health:    "
    curl -s "http://127.0.0.1:${PORT}/health" || echo "unreachable"
    echo ""
  else
    echo "[AnalysisCloud] Container '${CONTAINER_NAME}' is NOT running."
    local others
    others="$(docker ps --filter "ancestor=${IMAGE_NAME}" --format '{{.ID}} {{.Names}} ({{.Status}})' || true)"
    if [[ -n "${others}" ]]; then
      echo "[AnalysisCloud] Other ${IMAGE_NAME} containers:"
      echo "${others}"
    fi
  fi
}

open_shell() {
  if docker ps --filter "name=^/${CONTAINER_NAME}$" --format '{{.Names}}' | grep -q .; then
    echo "[AnalysisCloud] Attaching bash to running ${CONTAINER_NAME}..."
    docker exec -it "${CONTAINER_NAME}" bash
  else
    echo "[AnalysisCloud] ${CONTAINER_NAME} is not running; launching temporary interactive shell..."
    cd "${SCRIPT_DIR}"
    docker compose -f "${COMPOSE_FILE}" run --rm --service-ports \
      -v "${ADC_DIR}:/root/.config/gcloud:ro" \
      -e "GOOGLE_APPLICATION_CREDENTIALS=/root/.config/gcloud/application_default_credentials.json" \
      analysiscloud bash
  fi
}

ACTION="${1:---rebuild}"
case "${ACTION}" in
  --rebuild|--restart|"")
    stop_containers
    build_image
    start_container
    ;;
  --start)
    start_container
    ;;
  --stop)
    stop_containers
    ;;
  --status)
    show_status
    ;;
  --logs)
    docker logs -f "${CONTAINER_NAME}"
    ;;
  --shell)
    open_shell
    ;;
  --help|-h)
    print_help
    ;;
  *)
    echo "Unknown option: ${ACTION}"
    print_help
    exit 1
    ;;
esac
