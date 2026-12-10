/**
 * Shared System / Personal Namespace Helpers for AnalysisCloud Orchestrator.
 */

const DEFAULT_SYSTEM_UID = process.env.REACT_SYSTEM_UID || 'UOqk0KtFtaXma5TGsi8Seh9RMbx1';

function getPersonalNamespaceUid(uid, systemUid = DEFAULT_SYSTEM_UID) {
  const clean = String(uid || '').trim();
  if (!clean) {
    const err = new Error('Authenticated user UID is required');
    err.statusCode = 401;
    throw err;
  }
  if (clean === systemUid) {
    return `${systemUid}_personal`;
  }
  return clean;
}

module.exports = {
  DEFAULT_SYSTEM_UID,
  getPersonalNamespaceUid
};
