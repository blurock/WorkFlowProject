#!/bin/bash
# ==============================================================================
# Build & Deploy AnalysisCloud to Google Cloud Run (europe-west1)
# ==============================================================================
# Builds the AnalysisCloud container (Reaction.exe + Node 20 Orchestrator) via
# free-tier Google Cloud Build and deploys it to Cloud Run with cost guardrails
# and Hosting-only access restrictions.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PROJECT_ID="${GCP_PROJECT:-blurock-database}"
REGION="${CLOUD_RUN_REGION:-europe-west1}"
REPO_NAME="${ARTIFACT_REPO:-react-images}"
IMAGE_NAME="${ANALYSIS_IMAGE:-analysiscloud}"
TAG="${IMAGE_TAG:-latest}"
SERVICE_NAME="${ANALYSIS_SERVICE:-analysiscloud}"
GCS_BUCKET="${GCS_BUCKET:-blurock-database.appspot.com}"
HOSTING_ORIGIN="${HOSTING_ORIGIN:-https://blurock-database.web.app}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-https://blurock-database.web.app,https://blurock-database.firebaseapp.com}"
ALLOWED_HOSTING_HOSTS="${ALLOWED_HOSTING_HOSTS:-blurock-database.web.app,blurock-database.firebaseapp.com}"
RESTRICT_TO_HOSTING="${RESTRICT_TO_HOSTING:-true}"
ENFORCE_APP_CHECK="${ENFORCE_APP_CHECK:-false}"
MAX_INSTANCES="${ANALYSIS_MAX_INSTANCES:-2}"
TIMEOUT_SEC="${ANALYSIS_TIMEOUT:-300}"
CONCURRENCY="${ANALYSIS_CONCURRENCY:-4}"

IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/${IMAGE_NAME}:${TAG}"
DEPLOY_ONLY="false"
if [[ "${1:-}" == "--deploy-only" ]]; then
  DEPLOY_ONLY="true"
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI is not installed or not in PATH." >&2
  exit 1
fi

if [[ ! -f "cloudbuild.analysis.yaml" || ! -f "ANALYSISCLOUD/Dockerfile" ]]; then
  echo "Error: Must be run from the WorkFlowProject workspace root containing cloudbuild.analysis.yaml and ANALYSISCLOUD/Dockerfile." >&2
  exit 1
fi

echo "=== 1/3 Ensuring gcloud project is '$PROJECT_ID' ==="
gcloud config set project "$PROJECT_ID"

if [[ "$DEPLOY_ONLY" == "true" ]]; then
  echo "=== 2/3 Skipping Cloud Build (--deploy-only); using existing image: $IMAGE_URI ==="
else
  echo "=== 2/3 Building & pushing AnalysisCloud image via Cloud Build (free tier) ==="
  echo "Image: $IMAGE_URI"
  gcloud beta builds submit \
    --config=cloudbuild.analysis.yaml \
    --substitutions="_REGION=${REGION},_REPO=${REPO_NAME},_IMAGE=${IMAGE_NAME},_TAG=${TAG}" \
    .
fi

echo "=== 3/3 Deploying '$SERVICE_NAME' to Cloud Run ($REGION) ==="
gcloud run deploy "$SERVICE_NAME" \
  --image "$IMAGE_URI" \
  --platform managed \
  --region "$REGION" \
  --allow-unauthenticated \
  --memory 2Gi \
  --cpu 2 \
  --timeout "$TIMEOUT_SEC" \
  --concurrency "$CONCURRENCY" \
  --min-instances 0 \
  --max-instances "$MAX_INSTANCES" \
  --set-env-vars "^@^GCP_PROJECT=${PROJECT_ID}@GCS_BUCKET=${GCS_BUCKET}@ALLOWED_ORIGINS=${ALLOWED_ORIGINS}@ALLOWED_HOSTING_HOSTS=${ALLOWED_HOSTING_HOSTS}@RESTRICT_TO_HOSTING=${RESTRICT_TO_HOSTING}@ENFORCE_APP_CHECK=${ENFORCE_APP_CHECK}"

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format='value(status.url)')"
echo ""
echo "AnalysisCloud deployment complete!"
echo "Cloud Run URL:   $SERVICE_URL"
echo "Hosted API URL:  ${HOSTING_ORIGIN}/api/analysis/health"

if command -v curl >/dev/null 2>&1 && [[ -n "$SERVICE_URL" ]]; then
  echo "Checking health endpoint..."
  curl -fsS "${SERVICE_URL}/api/analysis/health" || true
  echo ""
fi
