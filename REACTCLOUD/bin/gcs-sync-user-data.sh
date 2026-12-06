#!/bin/bash
# Helper script for user data file synchronization with Google Cloud Storage
# Uses Node.js + @google-cloud/storage (bundled in Cloud Run & local orchestrator)
# with optional fallback to gcloud/gsutil.
set -euo pipefail

ACTION="${1:-}"
LOCAL_PATH="${2:-}"
GCS_REL_PATH="${3:-}"

USER_ID="${REACT_USER_ID:-${REACT_USER_UID:-}}"
if [[ -z "$USER_ID" || "$USER_ID" == "user_default_local" ]]; then
    echo "ERROR: Valid authenticated REACT_USER_ID or REACT_USER_UID environment variable is required. ('user_default_local' is not permitted)." >&2
    exit 1
fi
BUCKET="${GCS_BUCKET:-blurock-database.appspot.com}"
PROJECT_ID="${GCP_PROJECT:-blurock-database}"
REACT_ROOT_DIR="${REACTROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

if [[ -z "$ACTION" || -z "$LOCAL_PATH" || -z "$GCS_REL_PATH" ]]; then
    echo "Usage: $0 <download|upload> <local_path> <gcs_relative_path>" >&2
    exit 1
fi

# Primary path: Node.js + @google-cloud/storage SDK (works in Cloud Run without gcloud/gsutil)
STORAGE_MOD="${REACT_ROOT_DIR}/orchestrator/node_modules/@google-cloud/storage"
if command -v node &>/dev/null && [[ -d "$STORAGE_MOD" ]]; then
    exec node - "$ACTION" "$LOCAL_PATH" "$GCS_REL_PATH" "$BUCKET" "$PROJECT_ID" "$STORAGE_MOD" <<'NODE_EOF'
const fs = require('fs');
const path = require('path');

const [action, localPath, rawGcsPath, bucketName, projectId, storageMod] = process.argv.slice(2);
const { Storage } = require(storageMod);

// Normalize relative segments like "users/uid/data/./file.mech" -> "users/uid/data/file.mech"
const cleanGcsPath = path.posix.normalize(String(rawGcsPath || '').replace(/^\/+/, ''));

(async () => {
  const storage = new Storage({ projectId });
  const bucket = storage.bucket(bucketName);

  if (action === 'download') {
    const file = bucket.file(cleanGcsPath);
    const [exists] = await file.exists();
    if (!exists) {
      process.exit(1);
    }
    const parentDir = path.dirname(localPath);
    if (parentDir && parentDir !== '.') {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    await file.download({ destination: localPath });
    process.exit(0);
  } else if (action === 'upload') {
    if (!fs.existsSync(localPath)) {
      process.exit(1);
    }
    await bucket.upload(localPath, { destination: cleanGcsPath });
    process.exit(0);
  } else {
    process.exit(1);
  }
})().catch(() => {
  // Match silent failure semantics of legacy `gcloud storage cp ... 2>/dev/null || exit 1`
  process.exit(1);
});
NODE_EOF
fi

# Fallback: gcloud / gsutil if available
GCS_URI="gs://${BUCKET}/${GCS_REL_PATH}"
if [[ "$ACTION" == "download" ]]; then
    if command -v gcloud &>/dev/null; then
        gcloud storage cp "$GCS_URI" "$LOCAL_PATH" 2>/dev/null || exit 1
    elif command -v gsutil &>/dev/null; then
        gsutil cp "$GCS_URI" "$LOCAL_PATH" 2>/dev/null || exit 1
    else
        exit 1
    fi
elif [[ "$ACTION" == "upload" ]]; then
    if command -v gcloud &>/dev/null; then
        gcloud storage cp "$LOCAL_PATH" "$GCS_URI" 2>/dev/null || exit 1
    elif command -v gsutil &>/dev/null; then
        gsutil cp "$LOCAL_PATH" "$GCS_URI" 2>/dev/null || exit 1
    else
        exit 1
    fi
fi
