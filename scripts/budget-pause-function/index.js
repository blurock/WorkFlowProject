/**
 * GCP Billing Budget Pub/Sub Handler (Graceful Read-Only Safety Pause)
 *
 * Triggered by Cloud Billing Budget notifications on Pub/Sub topic `billing-budget-alerts`.
 * When actual monthly spend reaches >= 100% of the configured budget (e.g. €20),
 * sets Firestore `system_config/billing.readOnlyMode = true` so non-admin compute
 * jobs pause cleanly while read-only browsing, downloads, and Admin access remain online.
 */

const { Firestore } = require('@google-cloud/firestore');

const PROJECT_ID = process.env.GCP_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'blurock-database';
const PAUSE_THRESHOLD_RATIO = Number(process.env.PAUSE_THRESHOLD_RATIO || 1.0);
const firestore = new Firestore({ projectId: PROJECT_ID });

exports.handleBudgetAlert = async (pubsubMessage) => {
  const raw = pubsubMessage?.data
    ? Buffer.from(pubsubMessage.data, 'base64').toString('utf8')
    : '{}';

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    console.error('[BudgetPause] Invalid Pub/Sub JSON payload:', err.message);
    return;
  }

  const budgetName = payload.budgetDisplayName || 'Monthly Budget';
  const costAmount = Number(payload.costAmount || 0);
  const budgetAmount = Number(payload.budgetAmount || 0);
  const currency = payload.currencyCode || 'EUR';
  const ratio = budgetAmount > 0 ? costAmount / budgetAmount : 0;

  console.log(
    `[BudgetPause] Received alert for '${budgetName}': ${costAmount} / ${budgetAmount} ${currency} (${(ratio * 100).toFixed(1)}%)`
  );

  const nowIso = new Date().toISOString();
  const billingRef = firestore.doc('system_config/billing');

  await billingRef.set(
    {
      lastBudgetAlertAt: nowIso,
      lastCostAmount: costAmount,
      budgetLimitAmount: budgetAmount,
      currencyCode: currency
    },
    { merge: true }
  );

  if (budgetAmount > 0 && ratio >= PAUSE_THRESHOLD_RATIO) {
    const reason = `Compute jobs are temporarily paused: monthly spend reached ${costAmount.toFixed(2)} ${currency} (limit: ${budgetAmount.toFixed(2)} ${currency}). Read-only browsing and downloads remain available.`;
    await billingRef.set(
      {
        readOnlyMode: true,
        pausedReason: reason,
        pausedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: 'gcp-budget-pause-function'
      },
      { merge: true }
    );
    console.warn(`[BudgetPause] ENABLED readOnlyMode: ${reason}`);
  }
};
