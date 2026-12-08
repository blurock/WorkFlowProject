/**
 * GDPR Compliance (Consent, Profile, Data Export, Self-Service Erasure) &
 * Admin User Account Deletion + Auth/Firestore/Storage Consistency Reconciliation Routes.
 */

const { LEGAL_VERSIONS } = require('./account-lifecycle');

function setupAccountRoutes(app, deps) {
  const {
    firestore,
    authenticateUser,
    requireAdmin,
    accountLifecycle,
    userProfileCache
  } = deps;

  /**
   * POST /api/account/consent
   * Records explicit acceptance of the current Privacy Policy & Terms of Service
   * (version + server timestamp) plus optional Affiliation & Purpose of Usage.
   */
  app.post('/api/account/consent', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const {
        acceptedPrivacy,
        acceptedTerms,
        affiliation,
        purpose
      } = req.body || {};

      if (!acceptedPrivacy || !acceptedTerms) {
        return res.status(400).json({
          ok: false,
          error: 'Both Privacy Policy and Terms of Service must be explicitly accepted.'
        });
      }

      const nowIso = new Date().toISOString();
      const consentRecord = {
        privacyVersion: LEGAL_VERSIONS.privacyVersion,
        termsVersion: LEGAL_VERSIONS.termsVersion,
        acceptedAt: nowIso
      };

      const patch = {
        consent: consentRecord,
        updatedAt: nowIso
      };
      if (affiliation !== undefined) {
        patch.affiliation = String(affiliation || '').trim().slice(0, 200);
      }
      if (purpose !== undefined) {
        patch.purpose = String(purpose || '').trim().slice(0, 200);
      }

      await firestore.collection('users').doc(uid).set(patch, { merge: true });
      if (userProfileCache) userProfileCache.delete(uid);

      return res.json({
        ok: true,
        consent: consentRecord,
        affiliation: patch.affiliation,
        purpose: patch.purpose
      });
    } catch (err) {
      console.error('[POST /api/account/consent Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * PATCH /api/account/profile
   * Self-service update for benign profile fields (affiliation, purpose).
   */
  app.patch('/api/account/profile', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const { affiliation, purpose } = req.body || {};
      const nowIso = new Date().toISOString();
      const patch = { updatedAt: nowIso };
      if (affiliation !== undefined) {
        patch.affiliation = String(affiliation || '').trim().slice(0, 200);
      }
      if (purpose !== undefined) {
        patch.purpose = String(purpose || '').trim().slice(0, 200);
      }
      await firestore.collection('users').doc(uid).set(patch, { merge: true });
      if (userProfileCache) userProfileCache.delete(uid);
      return res.json({ ok: true, affiliation: patch.affiliation, purpose: patch.purpose });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/account/export
   * GDPR Articles 15 & 20: Downloads a complete portable JSON bundle of the user's data.
   */
  app.get('/api/account/export', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const bundle = await accountLifecycle.exportUserData(uid, req.user);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `reactcloud-account-export-${uid}-${dateStr}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(JSON.stringify(bundle, null, 2));
    } catch (err) {
      console.error('[GET /api/account/export Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/account/delete-preview
   * Dry-run summary of what data will be permanently deleted for the signed-in user.
   */
  app.get('/api/account/delete-preview', authenticateUser, async (req, res) => {
    try {
      const preview = await accountLifecycle.previewAccountDeletion(req.user.uid);
      return res.json({ ok: true, preview });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * DELETE /api/account/me
   * GDPR Article 17 (Right to Erasure): Permanently deletes the signed-in user's
   * Cloud Storage files, Firestore tree, allocation requests, and Firebase Auth account.
   */
  app.delete('/api/account/me', authenticateUser, async (req, res) => {
    try {
      const uid = req.user.uid;
      const confirmText = String(req.body?.confirmText || req.query?.confirmText || '').trim();
      if (confirmText !== 'DELETE') {
        return res.status(400).json({
          ok: false,
          error: "Confirmation required: send confirmText='DELETE' to permanently erase your account."
        });
      }
      if (req.user.isAdmin || accountLifecycle.isProtectedUid(uid)) {
        return res.status(403).json({
          ok: false,
          error: 'Administrator and System Catalog accounts are protected from self-service erasure.'
        });
      }

      const summary = await accountLifecycle.deleteAccountCascade({
        uid,
        actingUid: uid,
        isSelfDelete: true,
        purgeAuth: true,
        purgeFirestore: true,
        purgeStorage: true
      });
      return res.json({ ok: true, summary });
    } catch (err) {
      const status = err.statusCode || 500;
      console.error('[DELETE /api/account/me Error]', err.message);
      return res.status(status).json({ ok: false, error: err.message });
    }
  });

  // ==========================================================================
  // Admin Account Deletion & Auth <-> Firestore <-> Storage Sync Reconciliation
  // ==========================================================================

  /**
   * GET /api/admin/users/:uid/delete-preview
   * Dry-run inspection of Auth, Firestore (including phantom subcollections), and GCS for any UID.
   */
  app.get('/api/admin/users/:uid/delete-preview', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params.uid || '').trim();
      const preview = await accountLifecycle.previewAccountDeletion(targetUid);
      return res.json({ ok: true, preview });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * DELETE /api/admin/users/:uid
   * Admin cascade deletion of a user account and/or inconsistent Firestore/Storage data.
   * Query/body option `scope`: 'all' (default) | 'orphaned_data' (keeps Auth, purges Firestore+Storage only)
   */
  app.delete('/api/admin/users/:uid', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params.uid || '').trim();
      const scope = String(req.query?.scope || req.body?.scope || 'all').trim().toLowerCase();
      const purgeAuth = scope !== 'orphaned_data';

      const summary = await accountLifecycle.deleteAccountCascade({
        uid: targetUid,
        actingUid: req.user.uid,
        isSelfDelete: false,
        purgeAuth,
        purgeFirestore: true,
        purgeStorage: true
      });
      return res.json({ ok: true, summary });
    } catch (err) {
      const status = err.statusCode || 500;
      console.error(`[DELETE /api/admin/users/${req.params.uid} Error]`, err.message);
      return res.status(status).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/admin/identity-consistency
   * Audits discrepancies across Firebase Auth, Firestore (`users/*` incl. phantom docs),
   * Cloud Storage (`users/<uid>/`), and duplicate email addresses across multiple Auth UIDs.
   */
  app.get('/api/admin/identity-consistency', authenticateUser, requireAdmin, async (_req, res) => {
    try {
      const audit = await accountLifecycle.auditIdentityConsistency();
      return res.json({ ok: true, audit });
    } catch (err) {
      console.error('[GET /api/admin/identity-consistency Error]', err.message);
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/admin/identity-consistency/reconcile
   * Reconciles inconsistent Auth / Firestore / Storage entries:
   *  - action: 'purge_inconsistent_data' (for an orphan UID missing from Auth)
   *  - action: 'delete_full_account' (deletes Auth + Firestore + Storage for a UID)
   *  - action: 'provision_firestore_profile' (creates Firestore doc for an auth_without_firestore UID)
   *  - action: 'purge_all_orphans' (batch-purges all non-protected orphan Firestore/Storage entries)
   */
  app.post('/api/admin/identity-consistency/reconcile', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const { action, uid } = req.body || {};
      const cleanAction = String(action || '').trim();

      if (cleanAction === 'purge_all_orphans') {
        const audit = await accountLifecycle.auditIdentityConsistency();
        const orphans = audit.inconsistentEntries.filter(e => e.status.startsWith('orphan_'));
        const results = [];
        for (const entry of orphans) {
          if (accountLifecycle.isProtectedUid(entry.uid)) continue;
          const summary = await accountLifecycle.deleteAccountCascade({
            uid: entry.uid,
            actingUid: req.user.uid,
            isSelfDelete: false,
            purgeAuth: false,
            purgeFirestore: true,
            purgeStorage: true
          });
          results.push(summary);
        }
        return res.json({ ok: true, action: cleanAction, purgedCount: results.length, results });
      }

      const targetUid = String(uid || '').trim();
      if (!targetUid) {
        return res.status(400).json({ ok: false, error: 'Missing target uid.' });
      }

      if (cleanAction === 'provision_firestore_profile') {
        const profile = await accountLifecycle.provisionFirestoreProfileFromAuth(targetUid, req.user.uid);
        return res.json({ ok: true, action: cleanAction, uid: targetUid, profile });
      }

      if (cleanAction === 'purge_inconsistent_data') {
        const summary = await accountLifecycle.deleteAccountCascade({
          uid: targetUid,
          actingUid: req.user.uid,
          isSelfDelete: false,
          purgeAuth: false,
          purgeFirestore: true,
          purgeStorage: true
        });
        return res.json({ ok: true, action: cleanAction, summary });
      }

      if (cleanAction === 'delete_full_account') {
        const summary = await accountLifecycle.deleteAccountCascade({
          uid: targetUid,
          actingUid: req.user.uid,
          isSelfDelete: false,
          purgeAuth: true,
          purgeFirestore: true,
          purgeStorage: true
        });
        return res.json({ ok: true, action: cleanAction, summary });
      }

      return res.status(400).json({
        ok: false,
        error: "Invalid action. Expected 'purge_inconsistent_data', 'delete_full_account', 'provision_firestore_profile', or 'purge_all_orphans'."
      });
    } catch (err) {
      const status = err.statusCode || 500;
      console.error('[POST /api/admin/identity-consistency/reconcile Error]', err.message);
      return res.status(status).json({ ok: false, error: err.message });
    }
  });
}

module.exports = {
  setupAccountRoutes
};
