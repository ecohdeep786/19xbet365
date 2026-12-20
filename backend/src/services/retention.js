import { query } from "../db.js";
import { getPlatformSettings, settingNumber } from "../lib/settings.js";

const MIN_RETENTION_DAYS = 365;

export async function getRetentionPolicyDays(runner = null) {
  const settings = await getPlatformSettings(["auditRetentionDays"], runner);
  return Math.max(MIN_RETENTION_DAYS, Math.floor(settingNumber(settings.auditRetentionDays, 2555)));
}

/**
 * Applies the configured retention window to operational data that is safe to
 * prune. The append-only audit ledger itself is immutable and preserved, while
 * expired sessions, old login history and raw payment webhook payloads older
 * than the retention window are cleaned up.
 */
export async function enforceOperationalRetention() {
  const days = await getRetentionPolicyDays();
  const [login, events, sessions] = await Promise.all([
    query("DELETE FROM login_history WHERE created_at < now() - ($1 || ' days')::interval", [days]),
    query(
      `UPDATE qr_payment_events SET payload = '{}'::jsonb
       WHERE received_at < now() - ($1 || ' days')::interval AND payload <> '{}'::jsonb`,
      [days]
    ),
    query("DELETE FROM sessions WHERE expires_at < now() - interval '30 days'")
  ]);
  return {
    days,
    loginRowsPruned: login.rowCount || 0,
    payloadsRedacted: events.rowCount || 0,
    expiredSessionsPruned: sessions.rowCount || 0
  };
}

export async function getRetentionStatus() {
  const days = await getRetentionPolicyDays();
  const result = await query(
    `SELECT MIN(created_at) AS oldest_event_at,
            COUNT(*) FILTER (WHERE created_at < now() - ($1 || ' days')::interval)::int AS events_beyond_window,
            COUNT(*)::int AS total_events
     FROM audit_events`,
    [days]
  );
  const row = result.rows[0] || {};
  return {
    days,
    immutableLedger: true,
    policy: "Append-only audit ledger is preserved permanently; operational login history and raw payment payloads are pruned after the retention window.",
    oldestEventAt: row.oldest_event_at || null,
    eventsBeyondWindow: Number(row.events_beyond_window || 0),
    totalEvents: Number(row.total_events || 0)
  };
}
