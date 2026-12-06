# ==============================================================================
# AnalysisSuite Multi-Stage Linux Dockerfile (Phase 0 Local Terminal + Cloud Run)
# ==============================================================================
# Build from the WorkFlowProject workspace root:
#   DOCKER_BUILDKIT=1 docker build -f ANALYSISCLOUD/Dockerfile -t analysiscloud:dev .
#
# Run interactive terminal test (no GUI):
#   docker run --rm -it analysiscloud:dev bash
#   # Inside container:
#   #   cd /opt/analysis/reaction/Mechanism/examples/Mechanism && tcsh Run.sh
#   #   cd /tmp/work && tcsh $REACTION_BASE/data/mech/scripts/StandardMechanismSetup.sh
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build REACTCLOUD C Libraries & Headers (needed by REACTION/Mechanism)
# ------------------------------------------------------------------------------
FROM ubuntu:22.04 AS react-libs-builder

ENV DEBIAN_FRONTEND=noninteractive
ENV REACTROOT=/opt/react
ENV CCROOT=/opt/react

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    make \
    tcsh \
    libc6-dev \
    libnsl-dev \
    libtirpc-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/react
COPY REACTCLOUD/ /opt/react/

RUN REACTROOT=/opt/react CCROOT=/opt/react BINDIR=/opt/react/bin make all

# ------------------------------------------------------------------------------
# Stage 2: Build AnalysisDevelop + REACTION + Master Mechanism Executable
# ------------------------------------------------------------------------------
FROM ubuntu:22.04 AS analysis-builder

ENV DEBIAN_FRONTEND=noninteractive
ENV REACTROOT=/opt/react
ENV CCROOT=/opt/react
ENV CodeBaseRoot=/opt/analysis/stable
ENV CodeBase=/opt/analysis/stable
ENV ANALYSIS_BASE=/opt/analysis/stable
ENV ANALYSIS_DEVBASE=/opt/analysis/dev
ENV ANALYSIS_BINARIES=/opt/analysis/bin-scripts
ENV REACTION_BASE=/opt/analysis/reaction
ENV PATH="/opt/analysis/bin:/opt/analysis/bin-scripts:${PATH}"

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    g++ \
    make \
    tcsh \
    libnsl-dev \
    libtirpc-dev \
    && rm -rf /var/lib/apt/lists/*

# Stage compiled REACT C headers & libraries
COPY --from=react-libs-builder /opt/react/lib /opt/react/lib
COPY --from=react-libs-builder /opt/react/standard /opt/react/standard
COPY --from=react-libs-builder /opt/react/genh /opt/react/genh
COPY --from=react-libs-builder /opt/react/genc /opt/react/genc
COPY --from=react-libs-builder /opt/react/data /opt/react/data

# Copy the AnalysisDevelop & supporting directories first (so REACTION edits keep AnalysisDevelop cached)
COPY ANALYSISCLOUD/AnalysisBinaries/ /opt/analysis/bin-scripts/
COPY ANALYSISCLOUD/AnalysisStable/ /opt/analysis/stable/
COPY ANALYSISCLOUD/AnalysisDevelop/ /opt/analysis/dev/

# Prepare helper scripts, symlinks, and clean pre-existing stale *.a archives
RUN chmod +x /opt/analysis/bin-scripts/* \
    && ln -sf /opt/analysis/bin-scripts/CompileC++ /opt/analysis/bin-scripts/CompileCC \
    && rm -rf /opt/analysis/stable/include/REACT \
    && ln -s /opt/react /opt/analysis/stable/include/REACT \
    && mkdir -p /opt/analysis/stable/lib /opt/analysis/bin \
    && rm -f /opt/analysis/stable/lib/*.a \
    && cp /opt/react/lib/*.a /opt/analysis/stable/lib/

# 1. Compile & merge AnalysisDevelop in dependency order
WORKDIR /opt/analysis/dev
RUN make all && test -s /opt/analysis/stable/lib/libCommBuffer.a && test -s /opt/analysis/stable/lib/libDbase.a && test -s /opt/analysis/stable/lib/libGraphCycle.a && test -s /opt/analysis/stable/lib/libFullSystem.a

# 2. Copy, compile & merge REACTION in dependency order
COPY ANALYSISCLOUD/REACTION/ /opt/analysis/reaction/
WORKDIR /opt/analysis/reaction
RUN make all && test -s /opt/analysis/stable/lib/libMolecule.a && test -s /opt/analysis/stable/lib/libMechanism.a && test -s /opt/analysis/stable/lib/libMechanismGraph.a && test -s /opt/analysis/stable/lib/libFullReaction.a

# 3. Compile master executable (REACTION/Mechanism/examples/Mechanism/otest)
WORKDIR /opt/analysis/reaction/Mechanism/examples/Mechanism
RUN make cleaner && make all \
    && cp otest /opt/analysis/bin/Reaction.exe \
    && ln -sf /opt/analysis/bin/Reaction.exe /opt/analysis/bin/otest \
    && chmod +x /opt/analysis/bin/Reaction.exe \
    && sha256sum /opt/analysis/bin/Reaction.exe | awk '{print $1}' > /opt/analysis/bin/engine-build-id.txt

# ------------------------------------------------------------------------------
# Stage 3: Slim Runtime Image (Zero-GDBM C++ Engine + Node 20 Orchestrator)
# ------------------------------------------------------------------------------
FROM ubuntu:22.04 AS runtime

ENV DEBIAN_FRONTEND=noninteractive
ENV REACTROOT=/opt/react
ENV CCROOT=/opt/react
ENV CodeBaseRoot=/opt/analysis/stable
ENV CodeBase=/opt/analysis/stable
ENV ANALYSIS_BASE=/opt/analysis/stable
ENV REACTION_BASE=/opt/analysis/reaction
ENV PORT=8086
ENV GCP_PROJECT=blurock-database
ENV GCS_BUCKET=blurock-database.appspot.com
ENV PATH="/opt/analysis/bin:${PATH}"

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    libstdc++6 \
    libnsl2 \
    libtirpc3 \
    tcsh \
    time \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

COPY --from=analysis-builder /opt/analysis/bin /opt/analysis/bin
COPY --from=analysis-builder /opt/analysis/reaction/data /opt/analysis/reaction/data
COPY --from=analysis-builder /opt/analysis/reaction/Mechanism/examples/Mechanism /opt/analysis/examples/Mechanism
COPY --from=analysis-builder /opt/analysis/stable/tools /opt/analysis/stable/tools
COPY --from=analysis-builder /opt/react/data /opt/react/data

# Copy and install AnalysisCloud Orchestrator dependencies
COPY ANALYSISCLOUD/orchestrator/package*.json /opt/analysis/orchestrator/
WORKDIR /opt/analysis/orchestrator
RUN (npm ci --omit=dev || npm install --omit=dev)
COPY ANALYSISCLOUD/orchestrator/ /opt/analysis/orchestrator/

RUN find /opt/analysis/reaction/data -type f -name "*.sh" -exec chmod +x {} + \
    && chmod +x /opt/analysis/examples/Mechanism/Run.sh \
    && mkdir -p /workspace

EXPOSE 8086
WORKDIR /workspace
CMD ["node", "/opt/analysis/orchestrator/server.js"]
