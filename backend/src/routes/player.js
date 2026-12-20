import express from "express";
import { query, withTransaction } from "../db.js";
import { clearSession, requireAuth } from "../middleware/auth.js";
import { appendAudit, requestMeta } from "../lib/audit.js";
import { serializeGames } from "../lib/gameMapper.js";
import { lockAccount } from "../services/wallet.js";
import { serializeDeposit } from "../services/deposits.js";
import { quoteCashout } from "../services/sportsCashout.js";

const router = express.Router();

router.get("/overview", requireAuth, async (req, res, next) => {
  try {
    const accountId = req.account.id;
    const [bets, rounds, txns, recentRounds, notifications, favorites, limits, referrals, tickets] = await Promise.all([
      query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'open') AS open_count,
           COUNT(*) FILTER (WHERE status IN ('won','lost','void','cashed_out')) AS settled_count,
           COALESCE(SUM(stake),0) AS total_staked,
           COALESCE(SUM(payout),0) AS total_returned
         FROM bets WHERE account_id = $1`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*) AS total_rounds, COALESCE(SUM(bet),0) AS total_wagered,
                COALESCE(SUM(payout),0) AS total_won
         FROM game_rounds WHERE account_id = $1 AND status = 'settled'`,
        [accountId]
      ),
      query(
        `SELECT id, type, amount, balance_after, description, created_at
         FROM transactions WHERE account_id = $1 ORDER BY created_at DESC LIMIT 7`,
        [accountId]
      ),
      query(
        `SELECT gr.id, gr.game_id, g.name AS game_name, gr.bet, gr.payout, gr.status, gr.outcome, gr.created_at
         FROM game_rounds gr JOIN games g ON g.id = gr.game_id
         WHERE gr.account_id = $1 ORDER BY gr.created_at DESC LIMIT 6`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE read_at IS NULL) AS unread,
                COUNT(*) AS total FROM notifications WHERE account_id = $1 OR account_id IS NULL`,
        [accountId]
      ),
      query("SELECT COUNT(*) AS count FROM favorites WHERE account_id = $1", [accountId]),
      query("SELECT * FROM responsible_limits WHERE account_id = $1", [accountId]),
      query(
        `SELECT COUNT(*) AS invited,
                COUNT(*) FILTER (WHERE r.status = 'rewarded') AS rewarded
         FROM referrals r WHERE r.referrer_id = $1`,
        [accountId]
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE status IN ('open','pending')) AS open_count
         FROM support_tickets WHERE account_id = $1`,
        [accountId]
      )
    ]);
    const b = bets.rows[0];
    const r = rounds.rows[0];
    res.json({
      user: req.account,
      stats: {
        openBets: Number(b.open_count),
        settledBets: Number(b.settled_count),
        totalStaked: Number(b.total_staked),
        totalReturned: Number(b.total_returned),
        totalRounds: Number(r.total_rounds),
        totalWagered: Number(r.total_wagered),
        totalWon: Number(r.total_won),
        favorites: Number(favorites.rows[0].count),
        unreadNotifications: Number(notifications.rows[0].unread),
        totalNotifications: Number(notifications.rows[0].total),
        referrals: Number(referrals.rows[0].invited),
        rewardedReferrals: Number(referrals.rows[0].rewarded),
        openTickets: Number(tickets.rows[0].open_count)
      },
      recentTransactions: txns.rows.map((row) => ({ ...row, amount: Number(row.amount), balance_after: Number(row.balance_after) })),
      recentRounds: recentRounds.rows.map((row) => ({ ...row, bet: Number(row.bet), payout: Number(row.payout) })),
      limits: limits.rows[0] || null
    });
  } catch (error) {
    next(error);
  }
});

router.get("/transactions", requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const types = Array.isArray(req.query.type) ? req.query.type : req.query.type ? [req.query.type] : null;
    const params = [req.account.id, limit, offset];
    let typeFilter = "";
    if (types?.length) {
      params.push(types);
      typeFilter = ` AND type = ANY($${params.length})`;
    }
    const [rows, count] = await Promise.all([
      query(
        `SELECT id, type, amount, balance_after, description, reference_type, reference_id, created_at
         FROM transactions WHERE account_id = $1${typeFilter}
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        params
      ),
      query(`SELECT COUNT(*) FROM transactions WHERE account_id = $1${typeFilter}`, [req.account.id, ...(types?.length ? [types] : [])])
    ]);
    res.json({
      transactions: rows.rows.map((row) => ({ ...row, amount: Number(row.amount), balance_after: Number(row.balance_after) })),
      total: Number(count.rows[0].count)
    });
  } catch (error) {
    next(error);
  }
});

router.get("/bets", requireAuth, async (req, res, next) => {
  try {
    const status = ["open", "won", "lost", "void", "cashed_out"].includes(req.query.status) ? req.query.status : null;
    const params = [req.account.id];
    let filter = "";
    if (status) {
      params.push(status);
      filter = ` AND b.status = $${params.length}`;
    }
    const bets = await query(
      `SELECT b.*,
         COALESCE((SELECT json_agg(json_build_object(
           'id', s.id, 'matchId', s.match_id, 'selection', s.selection, 'market', s.market,
           'selectionLabel', s.selection_label, 'odds', s.odds, 'result', s.result,
           'homeTeam', m.home_team, 'awayTeam', m.away_team, 'league', m.league, 'sport', m.sport,
           'matchStatus', m.status, 'matchMinute', m.minute, 'matchStartTime', m.start_time,
           'scoreHome', m.score_home, 'scoreAway', m.score_away,
           'resultHome', m.result_home, 'resultAway', m.result_away,
           'matchSource', m.source, 'matchIsDemo', m.is_demo,
           'oddsHome', m.odds_home, 'oddsDraw', m.odds_draw, 'oddsAway', m.odds_away
         ) ORDER BY s.id) FROM bet_selections s JOIN matches m ON m.id = s.match_id WHERE s.bet_id = b.id), '[]'::json) AS selections
       FROM bets b WHERE b.account_id = $1${filter}
       ORDER BY b.placed_at DESC LIMIT 100`,
      params
    );
    res.json({
      bets: bets.rows.map((row) => {
        const normalized = {
          ...row,
          stake: Number(row.stake),
          total_odds: Number(row.total_odds),
          potential_return: Number(row.potential_return),
          payout: Number(row.payout),
          cashout_value: row.cashout_value == null ? null : Number(row.cashout_value)
        };
        return {
          ...normalized,
          selections: (row.selections || []).map((selection) => ({ ...selection, odds: Number(selection.odds) })),
          cashOut: row.status === "open" ? quoteCashout(normalized, row.selections || []) : null
        };
      })
    });
  } catch (error) {
    next(error);
  }
});

router.get("/rounds", requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const game = req.query.game ? String(req.query.game) : null;
    const params = [req.account.id, limit];
    let filter = "";
    if (game) { params.push(game); filter = ` AND gr.game_id = $${params.length}`; }
    const result = await query(
      `SELECT gr.id, gr.game_id, g.name AS game_name, g.category, gr.bet, gr.payout, gr.status, gr.outcome, gr.created_at, gr.settled_at
       FROM game_rounds gr JOIN games g ON g.id = gr.game_id
       WHERE gr.account_id = $1${filter}
       ORDER BY gr.created_at DESC LIMIT $2`,
      params
    );
    res.json({ rounds: result.rows.map((row) => ({ ...row, bet: Number(row.bet), payout: Number(row.payout) })) });
  } catch (error) {
    next(error);
  }
});

router.get("/notifications", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, title, body, type, link, read_at, created_at
       FROM notifications WHERE account_id = $1 OR account_id IS NULL
       ORDER BY created_at DESC LIMIT 60`,
      [req.account.id]
    );
    res.json({ notifications: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/:id/read", requireAuth, async (req, res, next) => {
  try {
    await query(
      "UPDATE notifications SET read_at = now() WHERE id = $1 AND (account_id = $2 OR account_id IS NULL)",
      [req.params.id, req.account.id]
    );
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/read-all", requireAuth, async (req, res, next) => {
  try {
    await query("UPDATE notifications SET read_at = now() WHERE (account_id = $1 OR account_id IS NULL) AND read_at IS NULL", [req.account.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/favorites", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT g.*, f.created_at AS favorited_at FROM favorites f JOIN games g ON g.id = f.game_id
       WHERE f.account_id = $1 AND g.status <> 'hidden' ORDER BY f.created_at DESC`,
      [req.account.id]
    );
    res.json({ games: serializeGames(result.rows) });
  } catch (error) {
    next(error);
  }
});

router.post("/favorites/:gameId", requireAuth, async (req, res, next) => {
  try {
    const game = await query("SELECT id FROM games WHERE id = $1 AND status <> 'hidden'", [req.params.gameId]);
    if (!game.rows[0]) throw Object.assign(new Error("Game not found."), { status: 404, code: "not_found" });
    await query("INSERT INTO favorites (account_id, game_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.account.id, req.params.gameId]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.delete("/favorites/:gameId", requireAuth, async (req, res, next) => {
  try {
    await query("DELETE FROM favorites WHERE account_id = $1 AND game_id = $2", [req.account.id, req.params.gameId]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/recent", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT g.*, rp.last_played_at FROM recent_plays rp JOIN games g ON g.id = rp.game_id
       WHERE rp.account_id = $1 ORDER BY rp.last_played_at DESC LIMIT 24`,
      [req.account.id]
    );
    res.json({ games: serializeGames(result.rows) });
  } catch (error) {
    next(error);
  }
});

function sessionStatus(req, row) {
  const session = req.account.session || {};
  const limits = row || {};
  const now = Date.now();
  const startedAt = session.startedAt || req.account.created_at || new Date().toISOString();
  const startedMs = new Date(startedAt).getTime();
  const sessionLimitMinutes = limits.session_limit_minutes == null ? null : Number(limits.session_limit_minutes);
  const realityCheckMinutes = limits.reality_check_minutes == null ? null : Number(limits.reality_check_minutes);
  const lastRealityCheckAt = limits.last_reality_check_at || session.lastRealityCheckAt || null;
  const realityAnchor = lastRealityCheckAt ? new Date(lastRealityCheckAt).getTime() : startedMs;
  const sessionLimitAt = sessionLimitMinutes > 0 ? new Date(startedMs + sessionLimitMinutes * 60_000).toISOString() : null;
  const realityCheckDueAt = realityCheckMinutes > 0 ? new Date(realityAnchor + realityCheckMinutes * 60_000).toISOString() : null;
  return {
    sessionStartedAt: startedAt,
    elapsedMinutes: Math.max(0, Math.floor((now - startedMs) / 60_000)),
    sessionLimitMinutes,
    sessionLimitAt,
    sessionLimitReached: Boolean(sessionLimitAt && now >= new Date(sessionLimitAt).getTime()),
    realityCheckMinutes,
    lastRealityCheckAt,
    realityCheckDueAt,
    realityCheckDue: Boolean(realityCheckDueAt && now >= new Date(realityCheckDueAt).getTime()),
    serverTime: new Date().toISOString()
  };
}

router.get("/session-status", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      "SELECT session_limit_minutes, reality_check_minutes, last_reality_check_at FROM responsible_limits WHERE account_id = $1",
      [req.account.id]
    );
    res.json({ session: sessionStatus(req, result.rows[0] || null) });
  } catch (error) {
    next(error);
  }
});

router.post("/reality-check", requireAuth, async (req, res, next) => {
  try {
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO responsible_limits (account_id, last_reality_check_at, updated_at)
         VALUES ($1, now(), now())
         ON CONFLICT (account_id) DO UPDATE SET last_reality_check_at = now(), updated_at = now()`,
        [req.account.id]
      );
      await appendAudit(client, {
        actorId: req.account.id,
        action: "responsible.reality_check_confirmed",
        entityType: "account",
        entityId: req.account.id,
        summary: "Player confirmed the scheduled reality check",
        ip: requestMeta(req).ip
      });
    });
    const result = await query(
      "SELECT session_limit_minutes, reality_check_minutes, last_reality_check_at FROM responsible_limits WHERE account_id = $1",
      [req.account.id]
    );
    res.json({ session: sessionStatus(req, result.rows[0] || null), message: "Thanks for checking in. Keep play comfortable." });
  } catch (error) {
    next(error);
  }
});

router.get("/responsible", requireAuth, async (req, res, next) => {
  try {
    const result = await query("SELECT * FROM responsible_limits WHERE account_id = $1", [req.account.id]);
    res.json({ limits: result.rows[0] || null });
  } catch (error) {
    next(error);
  }
});

router.patch("/responsible", requireAuth, async (req, res, next) => {
  try {
    const { dailyBetLimit, sessionLimitMinutes, realityCheckMinutes, coolOffHours, selfExcludeDays } = req.body || {};
    const duration = Number(coolOffHours) > 0 ? Math.min(168, Number(coolOffHours)) : 0;
    const exclusion = Number(selfExcludeDays) > 0 ? Math.min(365, Number(selfExcludeDays)) : 0;
    if (coolOffHours != null && Number(coolOffHours) < 0) throw Object.assign(new Error("Cool-off hours cannot be negative."), { status: 400, code: "invalid_limit" });
    if (selfExcludeDays != null && Number(selfExcludeDays) < 0) throw Object.assign(new Error("Self-exclusion days cannot be negative."), { status: 400, code: "invalid_limit" });
    await query(
      `INSERT INTO responsible_limits (account_id, daily_bet_limit, session_limit_minutes, reality_check_minutes, cool_off_until, self_exclusion_until, updated_at)
       VALUES ($1,$2,$3,$4,
         CASE WHEN $5 > 0 THEN now() + ($5 || ' hours')::interval ELSE NULL END,
         CASE WHEN $6 > 0 THEN now() + ($6 || ' days')::interval ELSE NULL END,
         now())
       ON CONFLICT (account_id) DO UPDATE SET
         daily_bet_limit = EXCLUDED.daily_bet_limit,
         session_limit_minutes = EXCLUDED.session_limit_minutes,
         reality_check_minutes = EXCLUDED.reality_check_minutes,
         cool_off_until = COALESCE(EXCLUDED.cool_off_until, responsible_limits.cool_off_until),
         self_exclusion_until = COALESCE(EXCLUDED.self_exclusion_until, responsible_limits.self_exclusion_until),
         updated_at = now()`,
      [
        req.account.id,
        dailyBetLimit ? Math.max(0, Number(dailyBetLimit)) : null,
        sessionLimitMinutes ? Math.max(0, Number(sessionLimitMinutes)) : null,
        realityCheckMinutes ? Math.max(0, Number(realityCheckMinutes)) : 60,
        duration,
        exclusion
      ]
    );
    await query(
      `INSERT INTO notifications (account_id, title, body, type, link)
       VALUES ($1,'Responsible-play settings updated','Your responsible-play limits have been saved. Session limits, reality checks, daily turnover caps, cool-offs and self-exclusion are enforced by the server.','security','/account/responsible')`,
      [req.account.id]
    );
    const result = await query("SELECT * FROM responsible_limits WHERE account_id = $1", [req.account.id]);
    res.json({ limits: result.rows[0], message: "Responsible-play settings updated." });
  } catch (error) {
    next(error);
  }
});

router.get("/referrals", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT r.id, r.status, r.created_at, a.display_name, a.created_at AS joined_at
       FROM referrals r JOIN accounts a ON a.id = r.referee_id
       WHERE r.referrer_id = $1 ORDER BY r.created_at DESC`,
      [req.account.id]
    );
    res.json({ code: req.account.referralCode, referrals: result.rows });
  } catch (error) {
    next(error);
  }
});

router.get("/support", requireAuth, async (req, res, next) => {
  try {
    const tickets = await query(
      `SELECT t.*, (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id AND m.is_internal = false) AS message_count,
              (SELECT created_at FROM support_messages m WHERE m.ticket_id = t.id ORDER BY created_at DESC LIMIT 1) AS last_message_at
       FROM support_tickets t WHERE t.account_id = $1 ORDER BY t.updated_at DESC`,
      [req.account.id]
    );
    res.json({ tickets: tickets.rows });
  } catch (error) {
    next(error);
  }
});

router.post("/support", requireAuth, async (req, res, next) => {
  try {
    const subject = String(req.body?.subject || "").trim().slice(0, 140);
    const body = String(req.body?.body || "").trim().slice(0, 4000);
    const category = String(req.body?.category || "general").slice(0, 30);
    if (subject.length < 4) throw Object.assign(new Error("Add a short subject."), { status: 400, code: "invalid_subject" });
    if (body.length < 10) throw Object.assign(new Error("Tell us a little more so we can help."), { status: 400, code: "invalid_message" });
    const result = await withTransaction(async (client) => {
      const ticket = await client.query(
        `INSERT INTO support_tickets (account_id, subject, category, priority) VALUES ($1,$2,$3,'normal') RETURNING *`,
        [req.account.id, subject, category]
      );
      await client.query(
        `INSERT INTO support_messages (ticket_id, sender_id, body) VALUES ($1,$2,$3)`,
        [ticket.rows[0].id, req.account.id, body]
      );
      await appendAudit(client, {
        actorId: req.account.id,
        action: "support.ticket_created",
        entityType: "support_ticket",
        entityId: ticket.rows[0].id,
        summary: `Support ticket opened: ${subject}`,
        ip: requestMeta(req).ip
      });
      return ticket.rows[0];
    });
    res.status(201).json({ ticket: result, message: "Ticket received. Our team will respond in the support centre." });
  } catch (error) {
    next(error);
  }
});

router.get("/support/:id", requireAuth, async (req, res, next) => {
  try {
    const ticket = await query("SELECT * FROM support_tickets WHERE id = $1 AND account_id = $2", [req.params.id, req.account.id]);
    if (!ticket.rows[0]) throw Object.assign(new Error("Ticket not found."), { status: 404, code: "not_found" });
    const messages = await query(
      `SELECT m.id, m.body, m.is_internal, m.created_at, a.display_name AS sender_name
       FROM support_messages m LEFT JOIN accounts a ON a.id = m.sender_id
       WHERE m.ticket_id = $1 AND m.is_internal = false ORDER BY m.created_at ASC`,
      [req.params.id]
    );
    res.json({ ticket: ticket.rows[0], messages: messages.rows });
  } catch (error) {
    next(error);
  }
});

router.post("/support/:id/messages", requireAuth, async (req, res, next) => {
  try {
    const body = String(req.body?.body || "").trim().slice(0, 4000);
    if (body.length < 2) throw Object.assign(new Error("Write a message first."), { status: 400, code: "invalid_message" });
    const ticket = await query("SELECT id, status FROM support_tickets WHERE id = $1 AND account_id = $2", [req.params.id, req.account.id]);
    if (!ticket.rows[0]) throw Object.assign(new Error("Ticket not found."), { status: 404, code: "not_found" });
    if (["closed"].includes(ticket.rows[0].status)) throw Object.assign(new Error("This ticket is closed. Open a new ticket for help."), { status: 400, code: "ticket_closed" });
    await query("INSERT INTO support_messages (ticket_id, sender_id, body) VALUES ($1,$2,$3)", [req.params.id, req.account.id, body]);
    await query("UPDATE support_tickets SET status = 'open', updated_at = now() WHERE id = $1", [req.params.id]);
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/export", requireAuth, async (req, res, next) => {
  try {
    const accountId = req.account.id;
    const { session: _session, ...accountSafe } = req.account;
    const [transactions, rounds, bets, deposits, withdrawals, fantasy, notifications, limits, referrals, verification, tickets, audit] = await Promise.all([
      query("SELECT id, type, amount, balance_after, description, reference_type, reference_id, created_at FROM transactions WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1000", [accountId]),
      query("SELECT id, game_id, bet, payout, status, outcome, created_at, settled_at FROM game_rounds WHERE account_id = $1 ORDER BY created_at DESC LIMIT 500", [accountId]),
      query(
        `SELECT b.id, b.type, b.stake, b.total_odds, b.potential_return, b.payout, b.status, b.placed_at, b.settled_at,
                COALESCE((SELECT json_agg(json_build_object('market', s.market, 'selection', s.selection, 'selectionLabel', s.selection_label, 'odds', s.odds, 'result', s.result))
                          FROM bet_selections s WHERE s.bet_id = b.id), '[]'::json) AS selections
         FROM bets b WHERE b.account_id = $1 ORDER BY b.placed_at DESC LIMIT 500`,
        [accountId]
      ),
      query("SELECT * FROM deposit_requests WHERE account_id = $1 ORDER BY created_at DESC LIMIT 500", [accountId]),
      query(
        `SELECT id, amount, method, destination_masked, status, requested_at, reviewed_at, paid_at, payment_reference, review_note
         FROM withdrawal_requests WHERE account_id = $1 ORDER BY requested_at DESC LIMIT 500`,
        [accountId]
      ),
      query(
        `SELECT fe.id, fe.contest_id, fc.name AS contest_name, fe.entry_fee, fe.status, fe.score, fe.rank, fe.payout, fe.created_at, fe.settled_at
         FROM fantasy_entries fe JOIN fantasy_contests fc ON fc.id = fe.contest_id
         WHERE fe.account_id = $1 ORDER BY fe.created_at DESC LIMIT 500`,
        [accountId]
      ),
      query("SELECT id, title, body, type, link, read_at, created_at FROM notifications WHERE account_id = $1 ORDER BY created_at DESC LIMIT 500", [accountId]),
      query("SELECT * FROM responsible_limits WHERE account_id = $1", [accountId]),
      query("SELECT id, status, created_at FROM referrals WHERE referee_id = $1 OR referrer_id = $1 ORDER BY created_at DESC LIMIT 200", [accountId]),
      query("SELECT id, legal_name, date_of_birth, country, address, document_type, document_reference, status, review_note, submitted_at, reviewed_at FROM account_verifications WHERE account_id = $1", [accountId]),
      query("SELECT id, subject, category, priority, status, created_at, updated_at FROM support_tickets WHERE account_id = $1 ORDER BY created_at DESC LIMIT 200", [accountId]),
      query("SELECT id, action, entity_type, entity_id, summary, created_at FROM audit_events WHERE actor_id = $1::uuid OR entity_id = $1::text ORDER BY created_at DESC LIMIT 500", [accountId])
    ]);
    await withTransaction(async (client) => {
      await appendAudit(client, {
        actorId: accountId,
        action: "account.data_exported",
        entityType: "account",
        entityId: accountId,
        summary: "Player downloaded a self-service copy of their account data",
        ip: requestMeta(req).ip
      });
    });
    const payload = {
      format: "19xbet365-data-export-v1",
      exportedAt: new Date().toISOString(),
      account: accountSafe,
      transactions: transactions.rows,
      gameRounds: rounds.rows,
      sportsBets: bets.rows,
      deposits: deposits.rows.map((row) => serializeDeposit(row)),
      withdrawals: withdrawals.rows,
      fantasyEntries: fantasy.rows,
      notifications: notifications.rows,
      responsibleLimits: limits.rows[0] || null,
      referrals: referrals.rows,
      verification: verification.rows[0] || null,
      supportTickets: tickets.rows,
      auditTrail: audit.rows
    };
    res.setHeader("Content-Disposition", `attachment; filename="19xbet365-data-export-${accountId.slice(0, 8)}.json"`);
    res.type("application/json").send(JSON.stringify(payload, null, 2));
  } catch (error) {
    next(error);
  }
});

router.post("/close", requireAuth, async (req, res, next) => {
  try {
    if (String(req.body?.confirm || "").trim().toUpperCase() !== "CLOSE MY ACCOUNT") {
      throw Object.assign(new Error('Type "CLOSE MY ACCOUNT" to confirm account closure.'), { status: 400, code: "confirmation_required" });
    }
    const accountId = req.account.id;
    await withTransaction(async (client) => {
      const account = await lockAccount(client, accountId);
      if (!account) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
      if (account.status === "closed") throw Object.assign(new Error("This account is already closed."), { status: 400, code: "already_closed" });
      const [openBets, openRounds, pendingDeposits, pendingWithdrawals, openFantasy] = await Promise.all([
        client.query("SELECT COUNT(*)::int AS count FROM bets WHERE account_id = $1 AND status = 'open'", [accountId]),
        client.query("SELECT COUNT(*)::int AS count FROM game_rounds WHERE account_id = $1 AND status = 'open'", [accountId]),
        client.query("SELECT COUNT(*)::int AS count FROM deposit_requests WHERE account_id = $1 AND status = 'pending'", [accountId]),
        client.query("SELECT COUNT(*)::int AS count FROM withdrawal_requests WHERE account_id = $1 AND status IN ('pending','approved')", [accountId]),
        client.query("SELECT COUNT(*)::int AS count FROM fantasy_entries WHERE account_id = $1 AND status = 'confirmed'", [accountId])
      ]);
      const balance = Number(account.balance);
      const blockers = [];
      if (balance > 0.005) blockers.push(`₹${balance.toFixed(2)} remaining (withdraw it first)`);
      if (openBets.rows[0].count > 0) blockers.push(`${openBets.rows[0].count} open sports bet(s)`);
      if (openRounds.rows[0].count > 0) blockers.push(`${openRounds.rows[0].count} open game round(s)`);
      if (pendingDeposits.rows[0].count > 0) blockers.push(`${pendingDeposits.rows[0].count} pending deposit order(s)`);
      if (pendingWithdrawals.rows[0].count > 0) blockers.push(`${pendingWithdrawals.rows[0].count} pending withdrawal request(s)`);
      if (openFantasy.rows[0].count > 0) blockers.push(`${openFantasy.rows[0].count} open fantasy entry(ies)`);
      if (blockers.length) {
        throw Object.assign(new Error(`Close your open items before closing the account: ${blockers.join(", ")}.`), {
          status: 409,
          code: "account_has_open_items",
          details: { balance, openBets: openBets.rows[0].count, openRounds: openRounds.rows[0].count, pendingDeposits: pendingDeposits.rows[0].count, pendingWithdrawals: pendingWithdrawals.rows[0].count, openFantasy: openFantasy.rows[0].count }
        });
      }
      await client.query("UPDATE accounts SET status = 'closed', updated_at = now() WHERE id = $1", [accountId]);
      await client.query("UPDATE sessions SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL", [accountId]);
      await appendAudit(client, {
        actorId: accountId,
        action: "account.closed",
        entityType: "account",
        entityId: accountId,
        summary: "Player closed their account via self-service",
        after: { balance, retainedRecords: "Financial ledger and audit records are retained for legal and compliance purposes." },
        ip: requestMeta(req).ip
      });
    });
    await clearSession(req, res);
    res.json({
      ok: true,
      message: "Your account is closed and all sessions are signed out. Financial ledger and audit records are retained for legal and compliance purposes."
    });
  } catch (error) {
    next(error);
  }
});

export default router;
