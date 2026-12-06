#!/bin/bash
# ==============================================================================
# Configure GCP Cost Guardrails for blurock-database (Phase 1)
# ==============================================================================
# Applies:
#   1. Artifact Registry cleanup policy (keep latest 2 images, purge old/untagged)
#   2. Cloud Storage lifecycle policy (auto-expire ephemeral *_execution.log / *.inp / *.out after 30 days)
#   3. Pub/Sub topic + €20 Monthly Budget with alerts at €5 (25%), €10 (50%), €15 (75%), €20 (100%)
#   4. Optional Cloud Function deployment for graceful €20 read-only safety pause
#
# Usage:
#   ./scripts/setup_gcp_cost_guardrails.sh
#   DEPLOY_PAUSE_FUNCTION=true ./scripts/setup_gcp_cost_guardrails.sh
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ID="${GCP_PROJECT:-blurock-database}"
REGION="${CLOUD_RUN_REGION:-europe-west1}"
REPO_NAME="${ARTIFACT_REPO:-react-images}"
GCS_BUCKET="${GCS_BUCKET:-blurock-database.appspot.com}"
BUDGET_AMOUNT_EUR="${BUDGET_AMOUNT_EUR:-20}"
PUBSUB_TOPIC="${BILLING_PUBSUB_TOPIC:-billing-budget-alerts}"
DEPLOY_PAUSE_FUNCTION="${DEPLOY_PAUSE_FUNCTION:-false}"

gcloud config set project "$PROJECT_ID"

echo "=== 1/4 Setting Artifact Registry cleanup policy (${REGION}/${REPO_NAME}) ==="
TMP_AR_POLICY="$(mktemp)"
cat > "$TMP_AR_POLICY" <<'EOF'
[
  {
    "name": "delete-untagged-images",
    "action": { "type": "Delete" },
    "condition": {
      "tagState": "untagged",
      "olderThan": "86400s"
    }
  },
  {
    "name": "keep-latest-2-versions",
    "action": { "type": "Keep" },
    "mostRecentVersions": {
      "keepCount": 2
    }
  }
]
EOF

gcloud artifacts repositories set-cleanup-policies "$REPO_NAME" \
  --project="$PROJECT_ID" \
  --location="$REGION" \
  --policy="$TMP_AR_POLICY"
rm -f "$TMP_AR_POLICY"
echo "Artifact Registry cleanup policy applied."

echo "=== 2/4 Setting GCS lifecycle rule on gs://${GCS_BUCKET} ==="
# Only targets timestamped job log artifacts (*_execution.log, *_run.inp, *_read.api.inp, *.out).
# Never touches saved mechanism files (execution.log, *.mech, *.sdf, *.thm, *.corrs, *_artifacts.zip, *.json).
TMP_GCS_LIFECYCLE="$(mktemp)"
cat > "$TMP_GCS_LIFECYCLE" <<'EOF'
{
  "rule": [
    {
      "action": { "type": "Delete" },
      "condition": {
        "age": 30,
        "matchesSuffix": [
          "_execution.log",
          "_run.inp",
          "_read.api.inp",
          ".out"
        ]
      }
    }
  ]
}
EOF

gcloud storage buckets update "gs://${GCS_BUCKET}" --lifecycle-file="$TMP_GCS_LIFECYCLE"
rm -f "$TMP_GCS_LIFECYCLE"
echo "GCS lifecycle policy applied."

echo "=== 3/4 Configuring Pub/Sub topic & €${BUDGET_AMOUNT_EUR} Monthly Budget (€5 / €10 / €15 / €20 alerts) ==="
gcloud services enable billingbudgets.googleapis.com pubsub.googleapis.com --project="$PROJECT_ID"

if ! gcloud pubsub topics describe "$PUBSUB_TOPIC" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud pubsub topics create "$PUBSUB_TOPIC" --project="$PROJECT_ID"
fi

BILLING_ACCOUNT="$(gcloud billing projects describe "$PROJECT_ID" --format='value(billingAccountName)' | sed 's|billingAccounts/||')"
if [[ -z "$BILLING_ACCOUNT" ]]; then
  echo "Warning: No billing account linked to project '$PROJECT_ID'; skipping budget creation." >&2
else
  echo "Detected Billing Account: $BILLING_ACCOUNT"
  EXISTING_BUDGET="$(gcloud billing budgets list --billing-account="$BILLING_ACCOUNT" --filter="displayName='REACTCloud Monthly Budget (€${BUDGET_AMOUNT_EUR})'" --format='value(name)' || true)"
  if [[ -n "$EXISTING_BUDGET" ]]; then
    echo "Budget already exists: $EXISTING_BUDGET"
  else
    gcloud billing budgets create \
      --billing-account="$BILLING_ACCOUNT" \
      --display-name="REACTCloud Monthly Budget (€${BUDGET_AMOUNT_EUR})" \
      --filter-projects="projects/${PROJECT_ID}" \
      --budget-amount="${BUDGET_AMOUNT_EUR}EUR" \
      --threshold-rule=percent=0.25 \
      --threshold-rule=percent=0.50 \
      --threshold-rule=percent=0.75 \
      --threshold-rule=percent=1.00 \
      --threshold-rule=percent=1.00,basis=forecasted-spend \
      --notifications-rule-pubsub-topic="projects/${PROJECT_ID}/topics/${PUBSUB_TOPIC}"
    echo "Monthly €${BUDGET_AMOUNT_EUR} budget created with 25% (€5), 50% (€10), 75% (€15), and 100% (€20) alerts."
  fi
fi

echo "=== 4/4 Graceful Read-Only Safety Pause Function ==="
if [[ "$DEPLOY_PAUSE_FUNCTION" == "true" ]]; then
  gcloud services enable cloudfunctions.googleapis.com eventarc.googleapis.com --project="$PROJECT_ID"
  gcloud functions deploy handleBudgetAlert \
    --gen2 \
    --runtime=nodejs20 \
    --region="$REGION" \
    --source="${SCRIPT_DIR}/budget-pause-function" \
    --entry-point=handleBudgetAlert \
    --trigger-topic="$PUBSUB_TOPIC" \
    --memory=256Mi \
    --max-instances=1 \
    --set-env-vars="GCP_PROJECT=${PROJECT_ID},PAUSE_THRESHOLD_RATIO=1.0"
  echo "Graceful read-only pause Cloud Function deployed."
else
  echo "Skipped pause function deploy (re-run with DEPLOY_PAUSE_FUNCTION=true to activate automatic €20 read-only pause)."
fi

echo ""
echo "Phase 1 GCP Cost Guardrails setup complete!"
