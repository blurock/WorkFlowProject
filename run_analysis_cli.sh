#!/usr/bin/env bash
# ==============================================================================
# AnalysisSuite Local Terminal CLI Runner
# ==============================================================================
# Hydrates a Firebase/GCS Base Template (e.g. standard-mechanism-v0) or Project
# Workspace (.save) inside the running analysiscloud-orchestrator container and
# executes Reaction.exe commands directly from your local terminal.
#
# Examples:
#   ./run_analysis_cli.sh --list-templates
#   ./run_analysis_cli.sh --list-projects
#   ./run_analysis_cli.sh --template standard-mechanism-v0 --cmd "CommandList"
#   ./run_analysis_cli.sh --template standard-mechanism-v0 --interactive
#   ./run_analysis_cli.sh --project "Hexane Analysis" --cmd "Print Instances"
#   ./run_analysis_cli.sh --project <projectId> --version 2 --prg my_script.prg --attach extra.inp
#   ./run_analysis_cli.sh --project <projectId> --mode Operate --prg load.prg --attach data.sdf --commit
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTAINER_NAME="${ANALYSIS_CONTAINER_NAME:-analysiscloud-orchestrator}"
NODE_HELPER_LOCAL="${SCRIPT_DIR}/ANALYSISCLOUD/orchestrator/scripts/run-analysis-cli.js"
NODE_HELPER_REMOTE="/tmp/run-analysis-cli.js"

print_help() {
  sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options:
  --template, -t <id>        Hydrate a base template (e.g. standard-mechanism-v0)
  --project,  -p <id|name>   Hydrate an AnalysisSuite project workspace
  --scope,    -s <scope>     Template scope: system (default) or personal
  --uid,      -u <uid>       Owner UID (default: System Admin UID)
  --version,  -v <num>       Specific project version number (default: latest)
  --mode,     -m <mode>      Reaction.exe mode: Experiment (default), Operate, Change
  --cmd,      -c <command>   Command(s) to execute (repeatable or ';'-separated)
  --prg       <local-file>   Local .prg script file to execute
  --attach    <local-file>   Attach a local companion file into workspace (repeatable)
  --interactive, -i          Open interactive Reaction.exe stdin/stdout session
  --commit                   With --project and Operate/Change, commit new .save back to GCS/Firestore
  --label     <text>         Operation label when committing
  --list-templates           List published base templates
  --list-projects            List user projects
  --help,     -h             Show this help
EOF
}

if [[ $# -eq 0 ]]; then
  print_help
  exit 0
fi

if ! docker ps --filter "name=^/${CONTAINER_NAME}$" --filter "status=running" --format '{{.Names}}' | grep -q .; then
  echo "[AnalysisCLI Error] Container '${CONTAINER_NAME}' is not running." >&2
  echo "Start it first with: ./start_analysis_stack.sh --start" >&2
  exit 1
fi

REMOTE_STAGE="/tmp/analysis-cli-stage-$$"
IS_INTERACTIVE=0
LOCAL_PRG=""
LOCAL_ATTACHES=()
FORWARD_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h)
      print_help
      exit 0
      ;;
    --interactive|-i)
      IS_INTERACTIVE=1
      FORWARD_ARGS+=("--interactive")
      shift
      ;;
    --prg)
      LOCAL_PRG="$2"
      shift 2
      ;;
    --attach)
      LOCAL_ATTACHES+=("$2")
      shift 2
      ;;
    *)
      FORWARD_ARGS+=("$1")
      shift
      ;;
  esac
done

cleanup() {
  docker exec "${CONTAINER_NAME}" rm -rf "${REMOTE_STAGE}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Copy latest helper script into the running container (works immediately without rebuilding Docker!)
docker cp "${NODE_HELPER_LOCAL}" "${CONTAINER_NAME}:${NODE_HELPER_REMOTE}" >/dev/null

# Stage local --prg and --attach files if provided
if [[ -n "${LOCAL_PRG}" || ${#LOCAL_ATTACHES[@]} -gt 0 ]]; then
  docker exec "${CONTAINER_NAME}" mkdir -p "${REMOTE_STAGE}/attach"
  if [[ -n "${LOCAL_PRG}" ]]; then
    if [[ ! -f "${LOCAL_PRG}" ]]; then
      echo "[AnalysisCLI Error] Local .prg file not found: ${LOCAL_PRG}" >&2
      exit 1
    fi
    docker cp "${LOCAL_PRG}" "${CONTAINER_NAME}:${REMOTE_STAGE}/input.prg" >/dev/null
    FORWARD_ARGS+=("--prg" "${REMOTE_STAGE}/input.prg")
  fi
  if [[ ${#LOCAL_ATTACHES[@]} -gt 0 ]]; then
    for f in "${LOCAL_ATTACHES[@]}"; do
      if [[ ! -f "${f}" ]]; then
        echo "[AnalysisCLI Error] Attached file not found: ${f}" >&2
        exit 1
      fi
      base="$(basename "${f}")"
      docker cp "${f}" "${CONTAINER_NAME}:${REMOTE_STAGE}/attach/${base}" >/dev/null
    done
    FORWARD_ARGS+=("--attach-dir" "${REMOTE_STAGE}/attach")
  fi
fi

if [[ "${IS_INTERACTIVE}" -eq 1 ]]; then
  docker exec -it "${CONTAINER_NAME}" node "${NODE_HELPER_REMOTE}" "${FORWARD_ARGS[@]}"
else
  docker exec -i "${CONTAINER_NAME}" node "${NODE_HELPER_REMOTE}" "${FORWARD_ARGS[@]}"
fi
