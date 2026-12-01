/**
 * 3-Location Execution Log Writer for AnalysisCloud Orchestrator
 *
 * Strictly follows REACTCloudLoggingStrategy & AddExecutionLogJobType AND emits
 * the exact LogJobDocument schema expected by REACTCLOUD `/api/logs/list` and
 * REACTInterface `LoggingAdminComponent` (including `timestamp`, `executionLog`,
 * `files[]` with `gs://` paths, `totalSizeBytes`, `datePartition`, `isReadOnly`).
 */

const fs = require('fs');
const path = require('path');

function normalizeTaxonomyToken(raw, fallback = 'General') {
  const s = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 120);
  return s || fallback;
}

const ANALYSIS_JOB_CATALOG = {
  analysis_setup: {
    label: 'AnalysisSuite Setup Pipeline',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'templateName',
    targetField: 'stepName',
    signatureFormat: 'analysis_setup::<templateName>::<stepName>',
    extractTaxonomy: (ctx = {}) => {
      const subCategory = normalizeTaxonomyToken(ctx.templateName || ctx.saveRoot, 'StandardSetup');
      const targetName = normalizeTaxonomyToken(ctx.stepName || ctx.operationLabel, 'full-setup');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_setup::${subCategory}::${targetName}`
      };
    }
  },
  analysis_run_prg: {
    label: 'AnalysisSuite Program Run',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'projectName',
    targetField: 'operationLabel',
    signatureFormat: 'analysis_run_prg::<projectName>::<operationLabel>',
    extractTaxonomy: (ctx = {}) => {
      const subCategory = normalizeTaxonomyToken(ctx.projectName || ctx.projectId, 'Project');
      const targetName = normalizeTaxonomyToken(ctx.operationLabel || ctx.mode, 'run');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_run_prg::${subCategory}::${targetName}`
      };
    }
  },
  analysis_transfer_react: {
    label: 'Transfer to AnalysisSuite',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'objectType',
    targetField: 'targetName',
    signatureFormat: 'analysis_transfer_react::<objectType>::<targetName>',
    extractTaxonomy: (ctx = {}) => {
      const subCategory = normalizeTaxonomyToken(ctx.objectType, 'Mechanisms');
      const targetName = normalizeTaxonomyToken(ctx.targetName || ctx.rootName || ctx.projectName, 'transfer');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_transfer_react::${subCategory}::${targetName}`
      };
    }
  }
};

function resolveAnalysisTaxonomy(jobCategory, ctx = {}) {
  const entry = ANALYSIS_JOB_CATALOG[jobCategory] || ANALYSIS_JOB_CATALOG.analysis_run_prg;
  const resolved = entry.extractTaxonomy(ctx);
  return {
    jobCategory: ANALYSIS_JOB_CATALOG[jobCategory] ? jobCategory : 'analysis_run_prg',
    catalogLabel: entry.label,
    defaultAccessMode: entry.defaultAccessMode,
    ...resolved
  };
}

function inferFileType(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.log')) return 'log';
  if (lower.endsWith('.prg') || lower.endsWith('.inp')) return 'script';
  if (lower.endsWith('.mech')) return 'mech';
  if (lower.endsWith('.sdf')) return 'sdf';
  if (lower.endsWith('.thm')) return 'thm';
  if (lower.endsWith('.rxn')) return 'rxn';
  if (lower.endsWith('.corrs')) return 'corrs';
  return 'artifact';
}

function createAnalysisLogWriter({ firestore, storage, bucketName }) {
  async function persistJobLog({
    uid,
    userEmail = null,
    sessionId = 'default_session',
    jobId,
    jobCategory = 'analysis_run_prg',
    accessMode,
    status = 'SUCCESS',
    exitCode = 0,
    durationMs = 0,
    commandSummary = '',
    logText = '',
    taxonomyContext = {},
    inputFiles = [],
    outputFiles = [],
    extraMetadata = {}
  }) {
    const now = new Date();
    const isoNow = now.toISOString();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const day = String(now.getUTCDate()).padStart(2, '0');
    const datePartition = `${year}/${month}/${day}`;

    const taxonomy = resolveAnalysisTaxonomy(jobCategory, taxonomyContext);
    const resolvedAccessMode =
      accessMode === 'read-only' || accessMode === 'db-modifying'
        ? accessMode
        : taxonomy.defaultAccessMode;
    const isReadOnly = resolvedAccessMode === 'read-only';

    const rawGcsPrefix = `users/${uid}/logs/${resolvedAccessMode}/years/${year}/months/${month}/days/${day}/categories/${taxonomy.jobCategory}/jobs/${jobId}`;
    const gcsPrefix = bucketName ? `gs://${bucketName}/${rawGcsPrefix}` : null;
    const mirroredDocPath = `users/${uid}/logs/${resolvedAccessMode}/years/${year}/months/${month}/days/${day}/categories/${taxonomy.jobCategory}/jobs/${jobId}`;

    const fileManifest = [];
    const inputManifest = [];
    let executionLogEntry = null;

    if (storage && bucketName) {
      const bucket = storage.bucket(bucketName);

      // 1. Upload execution.log
      const execRelPath = `${rawGcsPrefix}/execution.log`;
      const execBuf = Buffer.from(String(logText || ''), 'utf8');
      try {
        await bucket.file(execRelPath).save(execBuf, {
          resumable: false,
          contentType: 'text/plain; charset=utf-8'
        });
        executionLogEntry = {
          filename: 'execution.log',
          gcsFilename: 'execution.log',
          fileType: 'log',
          sizeBytes: execBuf.length,
          gcsPath: `gs://${bucketName}/${execRelPath}`
        };
        fileManifest.push(executionLogEntry);
      } catch (err) {
        console.warn(`[AnalysisLog] Failed uploading execution.log: ${err.message}`);
      }

      // 2. Upload input files (e.g. transfer.prg, run.prg, *.inp, *.sdf, *.mech, *.rxn)
      for (const f of inputFiles) {
        if (!f || !f.name) continue;
        const base = path.basename(f.name);
        const rel = `${rawGcsPrefix}/inputs/${base}`;
        const buf = Buffer.isBuffer(f.content) ? f.content : Buffer.from(String(f.content || ''), 'utf8');
        try {
          await bucket.file(rel).save(buf, { resumable: false, contentType: 'text/plain; charset=utf-8' });
          const entry = {
            filename: base,
            gcsFilename: base,
            fileType: inferFileType(base),
            sizeBytes: buf.length,
            gcsPath: `gs://${bucketName}/${rel}`
          };
          inputManifest.push(entry);
          fileManifest.push(entry);
        } catch (err) {
          console.warn(`[AnalysisLog] Failed uploading input '${base}': ${err.message}`);
        }
      }

      // 3. Upload output artifact files
      for (const f of outputFiles) {
        if (!f || !f.name) continue;
        const base = path.basename(f.name);
        const rel = `${rawGcsPrefix}/artifacts/${base}`;
        let buf = null;
        if (f.buffer) {
          buf = Buffer.isBuffer(f.buffer) ? f.buffer : Buffer.from(f.buffer);
        } else if (f.localPath && fs.existsSync(f.localPath)) {
          buf = fs.readFileSync(f.localPath);
        }
        if (!buf) continue;
        try {
          await bucket.file(rel).save(buf, { resumable: false });
          fileManifest.push({
            filename: base,
            gcsFilename: base,
            fileType: inferFileType(base),
            sizeBytes: buf.length,
            gcsPath: `gs://${bucketName}/${rel}`
          });
        } catch (err) {
          console.warn(`[AnalysisLog] Failed uploading artifact '${base}': ${err.message}`);
        }
      }
    }

    const totalSizeBytes = fileManifest.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
    const artifactPaths = fileManifest.map((f) => f.gcsPath);

    const normalizedStatus =
      String(status || '').toUpperCase() === 'COMPLETED' || String(status || '').toUpperCase() === 'SUCCESS'
        ? 'SUCCESS'
        : String(status || '').toUpperCase() === 'FAILED' || String(status || '').toUpperCase() === 'ERROR'
          ? 'FAILED'
          : Number(exitCode) === 0
            ? 'SUCCESS'
            : 'FAILED';

    const docPayload = {
      jobId,
      sessionId: String(sessionId || 'default_session'),
      userId: String(uid),
      userEmail: userEmail || `${uid}@reactcloud.org`,
      service: 'analysiscloud',
      timestamp: isoNow,
      createdAt: isoNow,
      datePartition,
      year,
      month,
      day,
      accessMode: resolvedAccessMode,
      isReadOnly,
      jobCategory: taxonomy.jobCategory,
      taskCatalog: taxonomy.jobCategory,
      catalogLabel: taxonomy.catalogLabel,
      subCategory: taxonomy.subCategory,
      targetName: taxonomy.targetName,
      jobSignature: taxonomy.jobSignature,
      status: normalizedStatus,
      exitCode: Number(exitCode),
      durationMs: Number(durationMs) || 0,
      commandSummary: String(commandSummary || '').slice(0, 500),
      docPath: mirroredDocPath,
      gcsPrefix,
      rawGcsPrefix,
      totalSizeBytes,
      executionLog: executionLogEntry,
      inputFiles: inputManifest,
      files: fileManifest,
      artifacts: artifactPaths,
      ...extraMetadata
    };

    if (firestore) {
      // Mandatory 3-location write per REACTCloudLoggingStrategy
      await Promise.all([
        firestore.doc(mirroredDocPath).set(docPayload, { merge: true }),
        firestore.collection('users').doc(uid).collection('jobs').doc(jobId).set(docPayload, { merge: true }),
        firestore
          .collection('users')
          .doc(uid)
          .collection('sessions')
          .doc(String(sessionId || 'default_session'))
          .collection('jobs')
          .doc(jobId)
          .set(docPayload, { merge: true })
      ]);
    }

    return docPayload;
  }

  return {
    persistJobLog,
    ANALYSIS_JOB_CATALOG
  };
}

module.exports = {
  ANALYSIS_JOB_CATALOG,
  normalizeTaxonomyToken,
  resolveAnalysisTaxonomy,
  createAnalysisLogWriter
};
