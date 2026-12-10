#!/usr/bin/env node
/**
 * One-time cleanup utility for deprecated AnalysisSuite `analysis_db` Firestore
 * subcollections (`users/{nsUid}/analysis_db/...`) and GCS overflow blobs
 * (`users/{nsUid}/analysis-db-blobs/...`).
 *
 * Defaults to --dry-run (read-only inventory). Pass --apply to permanently delete.
 *
 * Usage:
 *   node ANALYSISCLOUD/orchestrator/scripts/purge-legacy-analysis-db.js           # dry-run
 *   node ANALYSISCLOUD/orchestrator/scripts/purge-legacy-analysis-db.js --apply   # delete
 */

const path = require('path');

function requireFromOrchestrator(pkgName) {
  const searchPaths = [
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '../../../REACTCLOUD/orchestrator')
  ];
  const resolved = require.resolve(pkgName, { paths: searchPaths });
  return require(resolved);
}

const { Firestore } = requireFromOrchestrator('@google-cloud/firestore');
const { Storage } = requireFromOrchestrator('@google-cloud/storage');

const APPLY = process.argv.includes('--apply');
const PROJECT_ID = process.env.GCP_PROJECT || 'blurock-database';
const BUCKET_NAME = process.env.GCS_BUCKET || `${PROJECT_ID}.appspot.com`;

async function main() {
  const firestore = new Firestore({ projectId: PROJECT_ID });
  const storage = new Storage({ projectId: PROJECT_ID });
  const bucket = storage.bucket(BUCKET_NAME);

  console.log(`[PurgeLegacyAnalysisDb] Project=${PROJECT_ID} Bucket=${BUCKET_NAME} Mode=${APPLY ? 'APPLY (DELETE)' : 'DRY-RUN'}`);

  const userRefs = await firestore.collection('users').listDocuments();
  let totalFirestoreItems = 0;
  let totalGcsBlobs = 0;

  for (const userRef of userRefs) {
    const uid = userRef.id;
    const analysisDbCol = userRef.collection('analysis_db');
    const rootRefs = await analysisDbCol.listDocuments();

    if (rootRefs.length > 0) {
      for (const rootRef of rootRefs) {
        const itemsCol = rootRef.collection('items');
        const itemRefs = await itemsCol.listDocuments();
        totalFirestoreItems += itemRefs.length;
        console.log(`  [Firestore] users/${uid}/analysis_db/${rootRef.id}: ${itemRefs.length} item(s)`);
        if (APPLY) {
          await firestore.recursiveDelete(rootRef);
        }
      }
    }

    // Check GCS overflow blobs under users/<uid>/analysis-db-blobs/
    const blobPrefix = `users/${uid}/analysis-db-blobs/`;
    const [files] = await bucket.getFiles({ prefix: blobPrefix }).catch(() => [[]]);
    if (files.length > 0) {
      totalGcsBlobs += files.length;
      console.log(`  [GCS]       ${blobPrefix}: ${files.length} blob(s)`);
      if (APPLY) {
        await bucket.deleteFiles({ prefix: blobPrefix });
      }
    }
  }

  console.log(`\n[Summary] Legacy analysis_db Firestore items: ${totalFirestoreItems}, GCS overflow blobs: ${totalGcsBlobs}`);
  if (!APPLY && (totalFirestoreItems > 0 || totalGcsBlobs > 0)) {
    console.log('Re-run with --apply to permanently delete these deprecated analysis_db artifacts.');
  } else if (APPLY) {
    console.log('Cleanup complete.');
  } else {
    console.log('Nothing to clean up.');
  }
}

main().catch((err) => {
  console.error('[PurgeLegacyAnalysisDb Error]', err);
  process.exit(1);
});
