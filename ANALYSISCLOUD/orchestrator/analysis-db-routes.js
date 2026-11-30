/**
 * Express routes for AnalysisSuite Firebase Database IPC and UI browsing.
 *
 * IPC Endpoints (called by C++ Reaction.exe via 127.0.0.1 loopback):
 *   POST /api/analysis-db/open
 *   POST /api/analysis-db/store
 *   POST /api/analysis-db/fetch
 *   POST /api/analysis-db/exists
 *
 * Browser/UI Endpoints (Firebase Auth token):
 *   GET    /api/analysis-db/roots
 *   GET    /api/analysis-db/:dbRoot
 *   DELETE /api/analysis-db/:dbRoot/:key
 */

const express = require('express');
const { KNOWN_DB_ROOTS, normalizeScope } = require('./analysis-db-store');

function extractScope(req) {
  return normalizeScope(
    req.headers['x-analysis-db-scope'] ||
    req.body?.scope ||
    req.query?.scope ||
    'combined'
  );
}

function createAnalysisDbRouter({ store }) {
  const router = express.Router();

  router.post('/open', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const dbRoot = req.body?.dbRoot;
      const scope = extractScope(req);
      const result = await store.openDatabase({ uid, dbRoot, scope });
      res.json(result);
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/store', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const isAdmin = Boolean(req.user?.isAdmin);
      const scope = extractScope(req);
      const { dbRoot, key, dataType, mode, payloadBase64 } = req.body || {};
      const result = await store.storeElement({
        uid,
        isAdmin,
        scope,
        dbRoot,
        key,
        dataType,
        mode,
        payloadBase64
      });
      if (!result.ok && result.alreadyExists) {
        return res.status(409).json(result);
      }
      res.json(result);
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/fetch', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const scope = extractScope(req);
      const { dbRoot, key } = req.body || {};
      const result = await store.fetchElement({ uid, scope, dbRoot, key });
      // Do not serialize raw Buffer in JSON response
      const { payloadBuffer, ...safeResult } = result;
      res.json(safeResult);
    } catch (err) {
      res.status(err.statusCode || 500).json({ found: false, error: err.message });
    }
  });

  router.post('/exists', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const scope = extractScope(req);
      const { dbRoot, key } = req.body || {};
      const result = await store.elementExists({ uid, scope, dbRoot, key });
      res.json(result);
    } catch (err) {
      res.status(err.statusCode || 500).json({ exists: false, error: err.message });
    }
  });

  router.get('/roots', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const scope = extractScope(req);
      const roots = await Promise.all(
        KNOWN_DB_ROOTS.map(async (dbRoot) => {
          const items = await store.listItems({ uid, scope, dbRoot });
          return { dbRoot, count: items.length };
        })
      );
      res.json({ ok: true, scope, roots });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.get('/:dbRoot', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const scope = extractScope(req);
      const items = await store.listItems({ uid, scope, dbRoot: req.params.dbRoot });
      res.json({ ok: true, dbRoot: req.params.dbRoot, scope, count: items.length, items });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.delete('/:dbRoot/:key', async (req, res) => {
    try {
      const uid = req.user?.uid;
      const isAdmin = Boolean(req.user?.isAdmin);
      const scope = normalizeScope(req.headers['x-analysis-db-scope'] || req.query?.scope || 'personal');
      const result = await store.deleteItem({
        uid,
        isAdmin,
        scope,
        dbRoot: req.params.dbRoot,
        key: decodeURIComponent(req.params.key)
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  return router;
}

module.exports = { createAnalysisDbRouter };
