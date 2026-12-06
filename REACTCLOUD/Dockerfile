# ==============================================================================
# Slim Multi-Stage API Dockerfile for REACTCLOUD (Google Cloud Run)
# ==============================================================================
# Packages ONLY the backend API & C chemistry engine (chemdb + Node 20 Orchestrator).
# Static frontend assets (REACTInterface Angular SPA + Ketcher Standalone) are
# served directly from Firebase Hosting CDN at $0 so browsing UI never wakes Cloud Run.
#
# Build from the WorkFlowProject workspace root:
#   Cloud Build (free tier):
#     gcloud builds submit --config=cloudbuild.yaml .
#   Local Docker (optional):
#     docker build -f REACTCLOUD/Dockerfile -t reactcloud:latest .
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build REACTCLOUD C Backend (chemdb, libraries, http-server)
# ------------------------------------------------------------------------------
FROM ubuntu:22.04 AS c-builder

ENV DEBIAN_FRONTEND=noninteractive
ENV REACTROOT=/opt/react
ENV CCROOT=/opt/react

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    make \
    tcsh \
    libc6-dev \
    libnsl-dev \
    libtirpc-dev \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/react
COPY REACTCLOUD/ /opt/react/

# Build REACT C binaries & libraries with `make all`, run non-interactive setup,
# and compile the legacy http-server fallback binary.
RUN REACTROOT=/opt/react CCROOT=/opt/react BINDIR=/opt/react/bin make all \
    && REACTROOT=/opt/react CCROOT=/opt/react BINDIR=/opt/react/bin make runsetup \
    && gcc -O2 -Wall -Wextra -o /opt/react/bin/http-server /opt/react/src/http-server.c

# ------------------------------------------------------------------------------
# Stage 2: Slim API Runtime Image (Ubuntu 22.04 + Node 20 + C Engine)
# ------------------------------------------------------------------------------
FROM ubuntu:22.04 AS runtime

ENV DEBIAN_FRONTEND=noninteractive
ENV REACTROOT=/opt/react
ENV CCROOT=/opt/react
ENV PORT=8080
ENV GCP_PROJECT=blurock-database
ENV GCS_BUCKET=blurock-database.appspot.com

LABEL org.opencontainers.image.title="REACTCLOUD API & Chemistry Engine"
LABEL org.opencontainers.image.description="Slim Cloud Run backend container for REACTCLOUD C engine (chemdb) and Node.js Orchestrator API (frontend served by Firebase Hosting)"
LABEL org.opencontainers.image.source="https://github.com/blurock/REACT"

# Install runtime dependencies + Node.js 20.x + GNU time (for per-job CPU/RSS metering)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libc6 \
    libnsl2 \
    libtirpc3 \
    tcsh \
    curl \
    zip \
    time \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Create non-root runtime user for Cloud Run security best practices
RUN groupadd --system --gid 10001 react \
    && useradd --system --uid 10001 --gid react --home-dir /opt/react --shell /bin/bash react \
    && mkdir -p /opt/react /tmp/reactcloud \
    && chown -R react:react /opt/react /tmp/reactcloud

WORKDIR /opt/react

# Copy REACTCLOUD C binaries, libraries, runtime data, scripts, and Orchestrator
COPY --from=c-builder --chown=react:react /opt/react/bin /opt/react/bin
COPY --from=c-builder --chown=react:react /opt/react/lib /opt/react/lib
COPY --from=c-builder --chown=react:react /opt/react/data /opt/react/data
COPY --from=c-builder --chown=react:react /opt/react/programs /opt/react/programs
COPY --from=c-builder --chown=react:react /opt/react/command /opt/react/command
COPY --from=c-builder --chown=react:react /opt/react/tmp /opt/react/tmp
COPY --from=c-builder --chown=react:react /opt/react/orchestrator /opt/react/orchestrator
COPY --from=c-builder --chown=react:react /opt/react/elements.xml /opt/react/elements.xml

# Install Orchestrator production Node.js dependencies
WORKDIR /opt/react/orchestrator
RUN (npm ci --omit=dev || npm install --omit=dev) \
    && chown -R react:react /opt/react/orchestrator

# Copy container entrypoint script
WORKDIR /opt/react
COPY --chown=react:react REACTCLOUD/src/entrypoint.sh /opt/react/entrypoint.sh
RUN chmod +x /opt/react/entrypoint.sh

USER react:react

EXPOSE 8080

ENTRYPOINT ["/opt/react/entrypoint.sh"]
