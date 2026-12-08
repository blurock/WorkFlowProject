/**
 * User Quota, Higher Allocation Requests & Global Access Control Routes for REACTCLOUD
 */

const { VALID_TIERS } = require('./usage-metering');
const { LEGAL_VERSIONS } = require('./account-lifecycle');

function setupUserAdminRoutes(app, deps) {
  const {
    firestore,
    authenticateUser,
    requireAdmin,
    usageMetering,
    getBillingConfig,
    userProfileCache,
    accountLifecycle
  } = deps;

  /**
   * Counts prunable old read-only execution logs for the Log Pruning Prompt.
   * Reads flat job summaries under `users/{uid}/jobs` (matching POST /api/logs/prune).
   */
  async function getPrunableLogsSummary(uid, retentionDays = 2) {
    try {
      const cutoffMs = Date.now() - Math.max(1, Number(retentionDays || 2)) * 24 * 60 * 60 * 1000;
      const snap = await firestore
        .collection('users')
        .doc(uid)
        .collection('jobs')
        .limit(300)
        .get();
      let oldLogsCount = 0;
      let oldLogsBytes = 0;
      snap.forEach((doc) => {
        const d = doc.data() || {};
        // Only count read-only / test logs (never saved/persistent write jobs)
        const mode = String(d.accessMode || '').toLowerCase();
        if (mode !== 'read-only') return;
        const ts = Date.parse(d.timestamp || d.createdAt || d.updatedAt || '');
        if (!Number.isNaN(ts) && ts < cutoffMs) {
          oldLogsCount += 1;
          if (typeof d.totalBytes === 'number' && d.totalBytes > 0) {
            oldLogsBytes += d.totalBytes;
          } else {
            const files = Array.isArray(d.files) ? d.files : (Array.isArray(d.artifacts) ? d.artifacts : []);
            for (const f of files) {
              oldLogsBytes += Number(f.sizeBytes || f.size || 0);
            }
          }
        }
      });
      return {
        retentionDays,
        oldLogsCount,
        oldLogsBytes,
        oldLogsMB: Math.round((oldLogsBytes / (1024 * 1024)) * 100) / 100
      };
    } catch (_) {
      return { retentionDays, oldLogsCount: 0, oldLogsBytes: 0, oldLogsMB: 0 };
    }
  }

  /**
   * GET /api/usage/me
   * Returns current authenticated user's tier, effective quota, daily/monthly compute & RAM usage,
   * storage used, pending allocation request, and prunable old logs summary.
   */
  app.get('/api/usage/me', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const userSnap = await firestore.collection('users').doc(uid).get().catch(() => null);
      const userDoc = userSnap && userSnap.exists ? (userSnap.data() || {}) : {};
      const mergedProfile = { ...req.user, ...userDoc, isAdmin: Boolean(req.user.isAdmin) };
      const quota = usageMetering.resolveEffectiveQuota(mergedProfile);

      const [usage, billing, accessConfig, prunableLogs] = await Promise.all([
        usageMetering.getUserUsageSnapshot(uid),
        getBillingConfig ? getBillingConfig() : Promise.resolve({ readOnlyMode: false }),
        usageMetering.getAccessConfig(),
        getPrunableLogsSummary(uid, quota.readOnlyLogRetentionDays)
      ]);

      const consent = userDoc.consent || null;
      const needsConsent = !(
        consent &&
        consent.acceptedAt &&
        consent.privacyVersion === LEGAL_VERSIONS.privacyVersion &&
        consent.termsVersion === LEGAL_VERSIONS.termsVersion
      );

      return res.json({
        ok: true,
        uid,
        email: mergedProfile.email || '',
        displayName: mergedProfile.displayName || mergedProfile.name || uid,
        emailVerified: Boolean(req.user.emailVerified),
        affiliation: userDoc.affiliation || '',
        purpose: userDoc.purpose || '',
        consent,
        legalVersions: LEGAL_VERSIONS,
        needsConsent,
        isProtectedAccount: Boolean(req.user.isAdmin || (accountLifecycle && accountLifecycle.isProtectedUid(uid))),
        tier: quota.tier,
        quota,
        usage,
        storageUsedBytes: Number(userDoc.storageUsedBytes ?? req.user.storageUsedBytes ?? 0),
        allocationRequest: userDoc.allocationRequest || null,
        prunableLogs,
        billing: {
          readOnlyMode: Boolean(billing?.readOnlyMode),
          pausedReason: billing?.pausedReason || null
        },
        accessConfig: {
          requireEmailVerification: Boolean(accessConfig.requireEmailVerification)
        }
      });
    } catch (err) {
      console.error('[GET /api/usage/me Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/usage/request-allocation
   * Submits a Research / Contract higher-allocation request for Admin review.
   */
  app.post('/api/usage/request-allocation', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const {
        requestedTier = 'academic',
        affiliation = '',
        purpose = '',
        reason = ''
      } = req.body || {};

      const cleanTier = String(requestedTier || 'academic').trim().toLowerCase();
      if (cleanTier !== 'academic' && cleanTier !== 'contract') {
        return res.status(400).json({ ok: false, error: "requestedTier must be 'academic' or 'contract'." });
      }
      const cleanAffiliation = String(affiliation || '').trim().slice(0, 200);
      const cleanPurpose = String(purpose || '').trim().slice(0, 200);
      const cleanReason = String(reason || '').trim().slice(0, 1500);

      if (!cleanAffiliation || !cleanReason) {
        return res.status(400).json({ ok: false, error: 'Please provide both your Affiliation and Reason / Research description.' });
      }

      const nowIso = new Date().toISOString();
      const requestObj = {
        uid,
        email: req.user.email || '',
        displayName: req.user.displayName || req.user.name || uid,
        requestedTier: cleanTier,
        affiliation: cleanAffiliation,
        purpose: cleanPurpose,
        reason: cleanReason,
        status: 'pending',
        submittedAt: nowIso,
        decidedAt: null,
        decidedBy: null,
        adminNote: null
      };

      await Promise.all([
        firestore.collection('users').doc(uid).set({
          affiliation: cleanAffiliation,
          purpose: cleanPurpose,
          allocationRequest: requestObj,
          updatedAt: nowIso
        }, { merge: true }),
        firestore.collection('allocation_requests').doc(uid).set(requestObj)
      ]);

      if (userProfileCache) userProfileCache.delete(uid);

      return res.json({ ok: true, request: requestObj });
    } catch (err) {
      console.error('[POST /api/usage/request-allocation Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/admin/allocation-requests
   * Lists pending and recently decided higher-allocation requests.
   */
  app.get('/api/admin/allocation-requests', authenticateUser, requireAdmin, async (_req, res) => {
    try {
      const snap = await firestore.collection('allocation_requests').get();
      const requests = [];
      snap.forEach((doc) => {
        requests.push({ uid: doc.id, ...(doc.data() || {}) });
      });
      requests.sort((a, b) => {
        if ((a.status === 'pending') !== (b.status === 'pending')) {
          return a.status === 'pending' ? -1 : 1;
        }
        return String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''));
      });
      return res.json({ ok: true, requests });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/admin/allocation-requests/:uid/decide
   * Admin approves (assigning Academic or Contract tier + optional customQuota) or denies a request.
   */
  app.post('/api/admin/allocation-requests/:uid/decide', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params.uid || '').trim();
      const {
        decision,
        approvedTier,
        customQuota,
        contractNotes,
        contractExpiresAt,
        adminNote = ''
      } = req.body || {};

      if (!targetUid) {
        return res.status(400).json({ ok: false, error: 'Missing target UID.' });
      }
      if (decision !== 'approve' && decision !== 'deny') {
        return res.status(400).json({ ok: false, error: "decision must be 'approve' or 'deny'." });
      }

      const reqRef = firestore.collection('allocation_requests').doc(targetUid);
      const userRef = firestore.collection('users').doc(targetUid);
      const [reqSnap, userSnap] = await Promise.all([reqRef.get(), userRef.get()]);
      const existingReq = reqSnap.exists ? (reqSnap.data() || {}) : (userSnap.exists ? (userSnap.data()?.allocationRequest || {}) : {});

      const nowIso = new Date().toISOString();
      const finalTier = decision === 'approve'
        ? (VALID_TIERS.includes(String(approvedTier || existingReq.requestedTier || 'academic').toLowerCase())
            ? String(approvedTier || existingReq.requestedTier || 'academic').toLowerCase()
            : 'academic')
        : null;

      const updatedReq = {
        ...existingReq,
        uid: targetUid,
        status: decision === 'approve' ? 'approved' : 'denied',
        approvedTier: finalTier,
        adminNote: String(adminNote || '').slice(0, 500),
        decidedAt: nowIso,
        decidedBy: req.user.uid
      };

      const userPatch = {
        allocationRequest: updatedReq,
        updatedAt: nowIso,
        updatedBy: req.user.uid
      };

      if (decision === 'approve' && finalTier) {
        userPatch.tier = finalTier;
        if (customQuota !== undefined) userPatch.customQuota = customQuota;
        if (contractNotes !== undefined) userPatch.contractNotes = String(contractNotes || '').slice(0, 1000);
        if (contractExpiresAt !== undefined) userPatch.contractExpiresAt = contractExpiresAt || null;
      }

      await Promise.all([
        reqRef.set(updatedReq, { merge: true }),
        userRef.set(userPatch, { merge: true })
      ]);

      if (userProfileCache) userProfileCache.delete(targetUid);

      return res.json({ ok: true, uid: targetUid, decision, approvedTier: finalTier, request: updatedReq });
    } catch (err) {
      console.error('[POST /api/admin/allocation-requests/decide Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET & PUT /api/admin/access-config
   * Global cost & access controls (globalMonthlyComputeSec, requireAdminApprovalForNewUsers, requireEmailVerification)
   * plus current global monthly usage & billing readOnlyMode snapshot.
   */
  app.get('/api/admin/access-config', authenticateUser, requireAdmin, async (_req, res) => {
    try {
      const [accessConfig, globalUsage, billing] = await Promise.all([
        usageMetering.getAccessConfig(true),
        usageMetering.getGlobalMonthlyUsage(),
        getBillingConfig ? getBillingConfig(true) : Promise.resolve({ readOnlyMode: false })
      ]);
      return res.json({
        ok: true,
        accessConfig,
        globalUsage,
        billing,
        tierDefaults: usageMetering.TIER_DEFAULTS
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.put('/api/admin/access-config', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const updated = await usageMetering.updateAccessConfig(req.body || {}, req.user.uid);
      return res.json({ ok: true, accessConfig: updated });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });
}

module.exports = {
  setupUserAdminRoutes
};
