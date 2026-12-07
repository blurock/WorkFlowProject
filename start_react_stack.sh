#!/usr/bin/env bash
# ==============================================================================
# REACTInterface & REACTCLOUD Master Startup Script
# ==============================================================================
# Starts all backend C compilation, Node.js Orchestrator, and Angular Frontend
# services required for REACTInterface with pre-flight running checks.
# ==============================================================================

set -e

# Configuration
WORKSPACE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REACTROOT="${WORKSPACE_DIR}/REACTCLOUD"
CCROOT="${WORKSPACE_DIR}/REACTCLOUD"
INTERFACE_DIR="${WORKSPACE_DIR}/REACTInterface"
KETCHER_DIR="${WORKSPACE_DIR}/ketcher"

ORCH_PORT=8085
ANALYSIS_PORT=8086
FRONTEND_PORT=4200
KETCHER_PORT=4002
ANALYSIS_SCRIPT="${WORKSPACE_DIR}/start_analysis_stack.sh"

ORCH_LOG="/tmp/react_orchestrator.log"
FRONTEND_LOG="/tmp/react_frontend.log"
KETCHER_LOG="/tmp/react_ketcher.log"

export REACTROOT
export CCROOT

# Colors
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

# Helper Functions
is_port_in_use() {
    local port="$1"
    if command -v lsof >/dev/null 2>&1; then
        lsof -i ":${port}" -sTCP:LISTEN >/dev/null 2>&1
    else
        nc -z localhost "${port}" >/dev/null 2>&1
    fi
}

get_pid_on_port() {
    local port="$1"
    if command -v lsof >/dev/null 2>&1; then
        lsof -ti ":${port}" -sTCP:LISTEN | head -n 1
    else
        echo ""
    fi
}

check_status() {
    echo -e "${BOLD}=== REACT Stack Status ===${NC}"
    
    # 1. Orchestrator
    if is_port_in_use "$ORCH_PORT"; then
        local pid=$(get_pid_on_port "$ORCH_PORT")
        echo -e "  [${GREEN}RUNNING${NC}] Orchestrator Service (Port ${ORCH_PORT}, PID: ${pid:-unknown})"
        echo -e "           URL: http://localhost:${ORCH_PORT}/api/health"
    else
        echo -e "  [${RED}STOPPED${NC}] Orchestrator Service (Port ${ORCH_PORT})"
    fi

    # 2. Ketcher Standalone
    if is_port_in_use "$KETCHER_PORT"; then
        local pid=$(get_pid_on_port "$KETCHER_PORT")
        echo -e "  [${GREEN}RUNNING${NC}] Ketcher Standalone Server (Port ${KETCHER_PORT}, PID: ${pid:-unknown})"
        echo -e "           URL: http://localhost:${KETCHER_PORT}"
    else
        echo -e "  [${RED}STOPPED${NC}] Ketcher Standalone Server (Port ${KETCHER_PORT})"
    fi

    # 3. Frontend
    if is_port_in_use "$FRONTEND_PORT"; then
        local pid=$(get_pid_on_port "$FRONTEND_PORT")
        echo -e "  [${GREEN}RUNNING${NC}] REACTInterface Frontend (Port ${FRONTEND_PORT}, PID: ${pid:-unknown})"
        echo -e "           URL: http://localhost:${FRONTEND_PORT}"
    else
        echo -e "  [${RED}STOPPED${NC}] REACTInterface Frontend (Port ${FRONTEND_PORT})"
    fi

    # 4. AnalysisCloud (Docker)
    if is_port_in_use "$ANALYSIS_PORT"; then
        echo -e "  [${GREEN}RUNNING${NC}] AnalysisCloud Orchestrator (Port ${ANALYSIS_PORT}, Docker)"
        echo -e "           URL: http://localhost:${ANALYSIS_PORT}/health"
    else
        echo -e "  [${RED}STOPPED${NC}] AnalysisCloud Orchestrator (Port ${ANALYSIS_PORT}, Docker)"
    fi
    echo ""
}

stop_analysis() {
    if [ -x "$ANALYSIS_SCRIPT" ] && command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
        "$ANALYSIS_SCRIPT" --stop
    fi
}

ensure_analysis_running() {
    local rebuild_analysis="$1"
    echo -e "\n${BOLD}[4/4] Checking AnalysisCloud Orchestrator (Port ${ANALYSIS_PORT}, Docker)...${NC}"
    if [ ! -x "$ANALYSIS_SCRIPT" ]; then
        echo -e "  [${YELLOW}SKIPPED${NC}] ${ANALYSIS_SCRIPT} not found."
        return 0
    fi
    if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
        echo -e "  [${YELLOW}WARNING${NC}] Docker daemon is not running — cannot start AnalysisCloud on port ${ANALYSIS_PORT}."
        echo "            Start Docker Desktop, then run ./start_analysis_stack.sh --start"
        return 0
    fi
    if [ "$rebuild_analysis" != true ] && is_port_in_use "$ANALYSIS_PORT"; then
        echo -e "  [${GREEN}ALREADY RUNNING${NC}] AnalysisCloud Orchestrator is active on port ${ANALYSIS_PORT}"
        return 0
    fi
    if [ "$rebuild_analysis" = true ] || ! docker image inspect analysiscloud:dev >/dev/null 2>&1; then
        echo "  Building & starting AnalysisCloud container..."
        "$ANALYSIS_SCRIPT"
    else
        echo "  Starting AnalysisCloud container (reusing analysiscloud:dev image)..."
        "$ANALYSIS_SCRIPT" --start
    fi
}

stop_services() {
    echo -e "${YELLOW}Stopping REACT Stack services...${NC}"
    if is_port_in_use "$ORCH_PORT"; then
        local pid=$(get_pid_on_port "$ORCH_PORT")
        if [ -n "$pid" ]; then
            echo "Stopping Orchestrator (PID: $pid)..."
            kill "$pid" 2>/dev/null || kill -9 "$pid" 2>/dev/null || true
        fi
    else
        echo "Orchestrator not running."
    fi

    if is_port_in_use "$KETCHER_PORT"; then
        local pid=$(get_pid_on_port "$KETCHER_PORT")
        if [ -n "$pid" ]; then
            echo "Stopping Ketcher Standalone Server (PID: $pid)..."
            kill "$pid" 2>/dev/null || kill -9 "$pid" 2>/dev/null || true
        fi
    else
        echo "Ketcher server not running."
    fi

    if is_port_in_use "$FRONTEND_PORT"; then
        local pid=$(get_pid_on_port "$FRONTEND_PORT")
        if [ -n "$pid" ]; then
            echo "Stopping REACTInterface Frontend (PID: $pid)..."
            kill "$pid" 2>/dev/null || kill -9 "$pid" 2>/dev/null || true
        fi
    else
        echo "Frontend not running."
    fi

    # Wait briefly for ports to release cleanly
    for i in {1..10}; do
        if ! is_port_in_use "$ORCH_PORT" && ! is_port_in_use "$KETCHER_PORT" && ! is_port_in_use "$FRONTEND_PORT"; then
            break
        fi
        sleep 0.5
    done
    echo -e "${GREEN}Services stopped.${NC}"
}

stop_orchestrator() {
    if is_port_in_use "$ORCH_PORT"; then
        local pid=$(get_pid_on_port "$ORCH_PORT")
        if [ -n "$pid" ]; then
            echo "Stopping Orchestrator (PID: $pid)..."
            kill "$pid" 2>/dev/null || kill -9 "$pid" 2>/dev/null || true
        fi
        for i in {1..10}; do
            if ! is_port_in_use "$ORCH_PORT"; then
                break
            fi
            sleep 0.5
        done
    else
        echo "Orchestrator not running."
    fi
}

build_backend() {
    echo -e "${CYAN}Building REACT C backend libraries and chemdb binary...${NC}"
    cd "${REACTROOT}"
    make library chemdb
    echo -e "${GREEN}C Backend build complete.${NC}"
}

# Process Command Line Arguments
FORCE_BUILD=false
INCLUDE_ANALYSIS=false
DO_RESTART=false
DO_RESTART_ORCH=false
DO_STOP=false

for arg in "$@"; do
    case "$arg" in
        --status)
            check_status
            exit 0
            ;;
        --stop)
            DO_STOP=true
            ;;
        --stop-all)
            DO_STOP=true
            INCLUDE_ANALYSIS=true
            ;;
        --restart)
            DO_RESTART=true
            ;;
        --restart-all)
            DO_RESTART=true
            INCLUDE_ANALYSIS=true
            ;;
        --restart-orchestrator)
            DO_RESTART_ORCH=true
            ;;
        --all)
            INCLUDE_ANALYSIS=true
            ;;
        --build)
            FORCE_BUILD=true
            ;;
        --help)
            echo "Usage: ./start_react_stack.sh [OPTIONS]"
            echo "Options:"
            echo "  (none)                  Start missing REACT stack services (8085, 4002, 4200)"
            echo "  --all                   Start both REACT stack and AnalysisCloud Docker (8086)"
            echo "  --status                Check status of all services (including AnalysisCloud)"
            echo "  --stop                  Stop REACT stack services"
            echo "  --stop-all              Stop both REACT stack and AnalysisCloud"
            echo "  --restart               Stop and restart REACT stack services"
            echo "  --restart-all           Stop and restart both REACT stack and AnalysisCloud"
            echo "  --restart-orchestrator  Restart only the REACT Node.js orchestrator (port 8085)"
            echo "  --build                 Rebuild C backend binary (and AnalysisCloud image with --all)"
            exit 0
            ;;
    esac
done

if [ "$DO_STOP" = true ]; then
    stop_services
    if [ "$INCLUDE_ANALYSIS" = true ]; then
        stop_analysis
    fi
    exit 0
fi

if [ "$DO_RESTART" = true ]; then
    stop_services
    if [ "$INCLUDE_ANALYSIS" = true ]; then
        stop_analysis
    fi
elif [ "$DO_RESTART_ORCH" = true ]; then
    stop_orchestrator
fi

echo -e "${BOLD}${CYAN}======================================================${NC}"
echo -e "${BOLD}${CYAN}      REACTInterface & REACTCLOUD Startup             ${NC}"
echo -e "${BOLD}${CYAN}======================================================${NC}"

# Step 1: C Binary Build Check
if [ "$FORCE_BUILD" = true ] || [ ! -f "${REACTROOT}/bin/chemdb" ]; then
    build_backend
else
    echo -e "  [${GREEN}OK${NC}] C backend binary found at ${REACTROOT}/bin/chemdb"
fi

# Step 2: Orchestrator Service Check & Launch
echo -e "\n${BOLD}[1/3] Checking Orchestrator Service (Port ${ORCH_PORT})...${NC}"
if is_port_in_use "$ORCH_PORT"; then
    local_pid=$(get_pid_on_port "$ORCH_PORT")
    echo -e "  [${GREEN}ALREADY RUNNING${NC}] Orchestrator is active on port ${ORCH_PORT} (PID: ${local_pid:-unknown})"
else
    echo "Starting Orchestrator Node.js server..."
    cd "${REACTROOT}/orchestrator"
    
    # Check dependencies
    if [ ! -d "node_modules" ]; then
        echo "Installing Orchestrator npm dependencies..."
        npm install
    fi
    
    PORT=${ORCH_PORT} REACTROOT="${REACTROOT}" CCROOT="${CCROOT}" nohup node server.js < /dev/null > "${ORCH_LOG}" 2>&1 &
    ORCH_PID=$!
    disown $ORCH_PID 2>/dev/null || true
    echo "  Spawned Orchestrator (PID: ${ORCH_PID}), logging to ${ORCH_LOG}"
    
    # Wait for health endpoint
    echo -n "  Waiting for Orchestrator health check..."
    for i in {1..15}; do
        if curl -s "http://localhost:${ORCH_PORT}/api/health" >/dev/null 2>&1; then
            echo -e " [${GREEN}ONLINE${NC}]"
            break
        fi
        sleep 1
    done
fi

# Step 3: Ketcher Standalone Server Check & Launch
echo -e "\n${BOLD}[2/3] Checking Ketcher Standalone Server (Port ${KETCHER_PORT})...${NC}"
if is_port_in_use "$KETCHER_PORT"; then
    ketcher_pid=$(get_pid_on_port "$KETCHER_PORT")
    echo -e "  [${GREEN}ALREADY RUNNING${NC}] Ketcher Standalone Server is active on port ${KETCHER_PORT} (PID: ${ketcher_pid:-unknown})"
else
    echo "Starting Ketcher Standalone Server..."
    cd "${KETCHER_DIR}/example"
    
    if [ ! -d "node_modules" ]; then
        echo "Installing Ketcher example npm dependencies..."
        npm install
    fi

    if [ ! -d "dist/standalone" ]; then
        echo "Building Ketcher standalone distribution..."
        npm run build:standalone
    fi
    
    nohup npm run serve:standalone < /dev/null > "${KETCHER_LOG}" 2>&1 &
    KETCHER_PID=$!
    disown $KETCHER_PID 2>/dev/null || true
    echo "  Spawned Ketcher Standalone Server (PID: ${KETCHER_PID}), logging to ${KETCHER_LOG}"
fi

# Step 4: REACTInterface Angular Frontend Check & Launch
echo -e "\n${BOLD}[3/3] Checking REACTInterface Frontend (Port ${FRONTEND_PORT})...${NC}"
if is_port_in_use "$FRONTEND_PORT"; then
    frontend_pid=$(get_pid_on_port "$FRONTEND_PORT")
    echo -e "  [${GREEN}ALREADY RUNNING${NC}] REACTInterface Frontend is active on port ${FRONTEND_PORT} (PID: ${frontend_pid:-unknown})"
else
    echo "Starting REACTInterface Angular frontend..."
    cd "${INTERFACE_DIR}"
    
    if [ ! -d "node_modules" ]; then
        echo "Installing REACTInterface npm dependencies..."
        npm install
    fi
    
    nohup npm start > "${FRONTEND_LOG}" 2>&1 &
    FRONTEND_PID=$!
    disown $FRONTEND_PID 2>/dev/null || true
    echo "  Spawned REACTInterface Frontend (PID: ${FRONTEND_PID}), logging to ${FRONTEND_LOG}"
    echo "  (Frontend compilation usually takes ~10-15 seconds)"
fi

# Step 5: Optional AnalysisCloud Docker Stack (--all)
if [ "$INCLUDE_ANALYSIS" = true ]; then
    ensure_analysis_running "$FORCE_BUILD"
fi

echo -e "\n${BOLD}${GREEN}======================================================${NC}"
echo -e "${BOLD}${GREEN}   REACT Stack successfully initialized!              ${NC}"
echo -e "${BOLD}${GREEN}======================================================${NC}"
echo -e "  - ${BOLD}REACTInterface Frontend:${NC} http://localhost:${FRONTEND_PORT}"
echo -e "  - ${BOLD}Orchestrator Backend:${NC}   http://localhost:${ORCH_PORT}"
echo -e "  - ${BOLD}Ketcher Standalone:${NC}     http://localhost:${KETCHER_PORT}"
if is_port_in_use "$ANALYSIS_PORT"; then
    echo -e "  - ${BOLD}AnalysisCloud Backend:${NC}  http://localhost:${ANALYSIS_PORT} [${GREEN}RUNNING${NC}]"
else
    echo -e "  - ${BOLD}AnalysisCloud Backend:${NC}  http://localhost:${ANALYSIS_PORT} [${YELLOW}STOPPED${NC}] (start with: ./start_react_stack.sh --all)"
fi
echo -e "  - ${BOLD}Orchestrator Logs:${NC}      ${ORCH_LOG}"
echo -e "  - ${BOLD}Ketcher Logs:${NC}           ${KETCHER_LOG}"
echo -e "  - ${BOLD}Frontend Logs:${NC}          ${FRONTEND_LOG}"
echo -e "\nUse ${BOLD}./start_react_stack.sh --status${NC} to check status, ${BOLD}--all${NC} to include AnalysisCloud, or ${BOLD}--stop-all${NC} to shut down everything.\n"

