import crypto from "node:crypto";
import express from "express";
import { query, withTransaction } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { checkDailyLimit, creditWin, debitStake, lockAccount } from "../services/wallet.js";
import { round2 } from "../services/gameEngine.js";
import { getPlatformSettings } from "../lib/settings.js";
import { getSelectionQuote } from "../services/sportsOdds.js";
import { quoteCashout } from "../services/sportsCashout.js";
import { appendAudit, requestMeta } from "../lib/audit.js";
import { broadcast } from "../ws.js";

const router = express.Router();

const LABELS = {
  home: "Home",
  draw: "Draw",
  away: "Away"
};

const MAX_SYSTEM_COMBINATIONS = 30;

const BET_SELECTION_SQL = `
  SELECT s.id, s.match_id AS "matchId", s.selection, s.market, s.selection_label AS "selectionLabel",
         s.odds, s.result,
         m.home_team AS "homeTeam", m.away_team AS "awayTeam", m.league, m.sport,
         m.status AS "matchStatus", m.minute AS "matchMinute", m.start_time AS "matchStartTime",
         m.score_home AS "scoreHome", m.score_away AS "scoreAway",
         m.result_home AS "resultHome", m.result_away AS "resultAway",
         m.source AS "matchSource", m.is_demo AS "matchIsDemo",
         m.odds_home AS "oddsHome", m.odds_draw AS "oddsDraw", m.odds_away AS "oddsAway"
  FROM bet_selections s JOIN matches m ON m.id = s.match_id
  WHERE s.bet_id = $1 ORDER BY s.id`;

function combinations(items, size) {
  const output = [];
  const walk = (start, chosen) => {
    if (chosen.length === size) {
      output.push([...chosen]);
      return;
    }
    for (let index = start; index <= items.length - (size - chosen.length); index += 1) {
      chosen.push(items[index]);
      walk(index + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return output;
}

function chooseCount(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) {
    result = (result * (n - index + 1)) / index;
  }
  return Math.round(result);
}

function serializedBet(ticket) {
  return {
    id: ticket.id,
    type: ticket.type,
    stake: ticket.stake,
    totalOdds: ticket.totalOdds,
    potentialReturn: ticket.potentialReturn,
    selections: ticket.items,
    status: "open",
    systemSize: ticket.systemSize ?? null,
    systemLegs: ticket.systemLegs ?? null,
    placedAt: ticket.placedAt
  };
}

router.post("/", requireAuth, async (req, res, next) => {
  try {
    const selections = Array.isArray(req.body?.selections) ? req.body.selections : [];
    const stake = round2(Number(req.body?.stake));
    if (!selections.length || selections.length > 20) {
      throw Object.assign(new Error("Add between 1 and 20 selections to your bet slip."), { status: 400, code: "invalid_selections" });
    }
    if (!Number.isFinite(stake) || stake < 10) {
      throw Object.assign(new Error("The minimum stake is ₹10."), { status: 400, code: "invalid_stake" });
    }
    const riskSettings = await getPlatformSettings(["maxSportsStake", "maxSportsPayout"]);
    const maxStake = Number(riskSettings.maxSportsStake ?? 5000);
    const maxPayout = Number(riskSettings.maxSportsPayout ?? 50000);
    if (Number.isFinite(maxStake) && stake > maxStake) {
      throw Object.assign(new Error(`The maximum sports stake is ₹${maxStake.toLocaleString("en-IN")}.`), { status: 400, code: "stake_limit" });
    }

    let mode = String(req.body?.mode || (selections.length > 1 ? "acca" : "single"));
    if (!["single", "acca", "singles", "system"].includes(mode)) {
      throw Object.assign(new Error("Choose single, accumulator, multiple singles or system mode."), { status: 400, code: "unsupported_mode" });
    }
    if (selections.length === 1 && (mode === "acca" || mode === "singles" || mode === "system")) {
      throw Object.assign(new Error("Choose at least two selections for accumulator, multiple singles or system bets."), { status: 400, code: "invalid_mode" });
    }
    if (selections.length > 1 && mode === "single") mode = "acca";
    let systemSize = null;
    let systemLegs = null;
    if (mode === "system") {
      systemLegs = selections.length;
      systemSize = Number(req.body?.systemSize);
      if (selections.length < 3 || !Number.isInteger(systemSize) || systemSize < 2 || systemSize >= selections.length) {
        throw Object.assign(new Error("A system bet needs at least 3 selections and a system size between 2 and selections minus 1 (for example 2/3 or 3/4)."), { status: 400, code: "invalid_system" });
      }
      if (chooseCount(systemLegs, systemSize) > MAX_SYSTEM_COMBINATIONS) {
        throw Object.assign(new Error(`That system bet creates more than ${MAX_SYSTEM_COMBINATIONS} combination tickets. Reduce the selections or system size.`), { status: 400, code: "system_too_large" });
      }
    }

    const uniqueMatches = new Set(selections.map((item) => String(item.matchId)));
    if (uniqueMatches.size !== selections.length) {
      throw Object.assign(new Error("Each selection must be from a different fixture."), { status: 400, code: "duplicate_match" });
    }

    const result = await withTransaction(async (client) => {
      const matchIds = selections.map((item) => String(item.matchId));
      // Lock fixtures first in a stable order so settlement cannot finish a
      // market between validation and bet insertion.
      const matches = await client.query(
        `SELECT * FROM matches WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE`,
        [matchIds]
      );
      if (matches.rows.length !== matchIds.length) {
        throw Object.assign(new Error("One or more fixtures are unavailable."), { status: 400, code: "match_unavailable" });
      }
      const byId = new Map(matches.rows.map((row) => [row.id, row]));
      const prepared = selections.map((item) => {
        const match = byId.get(String(item.matchId));
        if (match.source === "espn") {
          throw Object.assign(new Error("Real live sport scores are for information only and are not priced for betting. Use 19X Sports events in the sportsbook."), { status: 400, code: "real_feed_not_priceable" });
        }
        if (match.status === "finished" || match.status === "suspended") {
          throw Object.assign(new Error(`${match.home_team} vs ${match.away_team} is not accepting bets.`), { status: 400, code: "market_closed" });
        }
        const quote = getSelectionQuote(match, item.selection);
        if (!quote) {
          throw Object.assign(new Error("That selection or market is not available for this fixture."), { status: 400, code: "invalid_selection" });
        }
        return {
          matchId: match.id,
          selection: quote.selection,
          market: quote.market,
          marketLabel: quote.marketLabel,
          selectionName: quote.name,
          odds: quote.odds,
          selectionLabel: quote.selectionLabel,
          homeTeam: match.home_team,
          awayTeam: match.away_team,
          league: match.league,
          sport: match.sport
        };
      });

      let ticketsPlan;
      if (mode === "singles") {
        ticketsPlan = prepared.map((item) => ({ type: "single", items: [item], systemSize: null, systemLegs: null }));
      } else if (mode === "system") {
        ticketsPlan = combinations(prepared, systemSize).map((items) => ({
          type: "system",
          items,
          systemSize,
          systemLegs
        }));
      } else if (prepared.length > 1) {
        ticketsPlan = [{ type: "acca", items: prepared, systemSize: null, systemLegs: null }];
      } else {
        ticketsPlan = [{ type: "single", items: prepared, systemSize: null, systemLegs: null }];
      }

      const pricedPlan = ticketsPlan.map((ticket) => {
        const totalOdds = round2(ticket.items.reduce((product, item) => product * item.odds, 1));
        const potentialReturn = round2(stake * totalOdds);
        if (Number.isFinite(maxPayout) && potentialReturn > maxPayout) {
          throw Object.assign(new Error(`The maximum potential return is ₹${maxPayout.toLocaleString("en-IN")}. Reduce the stake or remove selections.`), { status: 400, code: "payout_limit" });
        }
        return { ...ticket, totalOdds, potentialReturn };
      });
      const totalStake = round2(stake * pricedPlan.length);
      const totalPotentialReturn = round2(pricedPlan.reduce((sum, ticket) => sum + ticket.potentialReturn, 0));

      const account = await lockAccount(client, req.account.id);
      if (!account) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
      if (account.status !== "active") throw Object.assign(new Error("This account cannot place wagers right now."), { status: 403, code: "account_restricted" });
      if (Number(account.balance) < totalStake) {
        throw Object.assign(new Error(Number(account.balance) <= 0
          ? "Your wallet is empty. Add money via UPI QR before playing."
          : `Your wallet balance is too low for the total stake of ₹${totalStake.toFixed(2)}. Add money via UPI QR to top up.`), { status: 400, code: "insufficient_balance" });
      }
      await checkDailyLimit(client, req.account.id, totalStake);

      const placedAt = new Date().toISOString();
      const placed = [];
      let balance = Number(account.balance);
      for (const ticket of pricedPlan) {
        const betId = crypto.randomUUID();
        const description = ticket.type === "system"
          ? `Sports system ${ticket.systemSize}/${ticket.systemLegs} · ${ticket.items.length} selections`
          : ticket.type === "acca"
            ? `Sports accumulator · ${ticket.items.length} selections`
            : "Sports single · 1 selection";
        const debited = await debitStake(client, req.account.id, stake, description, "sports_bet", betId, null, { maxStake });
        balance = debited.balance;
        await client.query(
          `INSERT INTO bets (id, account_id, type, stake, total_odds, potential_return, status, system_size, system_legs)
           VALUES ($1,$2,$3,$4,$5,$6,'open',$7,$8)`,
          [betId, req.account.id, ticket.type, stake, ticket.totalOdds, ticket.potentialReturn, ticket.systemSize, ticket.systemLegs]
        );
        for (const item of ticket.items) {
          await client.query(
            `INSERT INTO bet_selections (bet_id, match_id, market, selection, selection_label, odds)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [betId, item.matchId, item.market, item.selection, item.selectionLabel, item.odds]
          );
        }
        placed.push({
          id: betId,
          type: ticket.type,
          stake,
          totalOdds: ticket.totalOdds,
          potentialReturn: ticket.potentialReturn,
          items: ticket.items,
          systemSize: ticket.systemSize,
          systemLegs: ticket.systemLegs,
          placedAt
        });
      }

      const title = placed.length > 1 ? "Bets placed" : "Bet placed";
      const body = placed.length === 1
        ? `${placed[0].type === "acca" ? "Accumulator" : placed[0].type === "system" ? `System ${placed[0].systemSize}/${placed[0].systemLegs}` : "Single"} · ₹${stake.toFixed(2)} at ${placed[0].totalOdds.toFixed(2)} total odds. Potential return ₹${placed[0].potentialReturn.toFixed(2)}.`
        : `${placed.length} bets placed${mode === "system" ? ` (${systemSize}/${systemLegs} system)` : " (multiple singles)"} · total stake ₹${totalStake.toFixed(2)} · potential return up to ₹${totalPotentialReturn.toFixed(2)}.`;
      await client.query(
        `INSERT INTO notifications (account_id, title, body, type, link)
         VALUES ($1,$2,$3,'game','/account/bets')`,
        [req.account.id, title, body]
      );
      return {
        tickets: placed.map((ticket) => ({
          ...ticket,
          placedAt
        })),
        balance,
        totalStake,
        totalPotentialReturn,
        message: placed.length === 1 ? "Bet placed." : `${placed.length} bets placed.`
      };
    });

    const responseBets = result.tickets.map(serializedBet);
    broadcast({ type: "bet.placed", accountId: req.account.id, betId: responseBets[0].id, stake, odds: result.totalPotentialReturn, count: responseBets.length });
    res.status(201).json({
      bet: responseBets[0],
      bets: responseBets,
      balance: result.balance,
      totalStake: result.totalStake,
      totalPotentialReturn: result.totalPotentialReturn,
      message: result.message
    });
  } catch (error) {
    next(error);
  }
});

async function loadOwnedBet(runner, betId, accountId, lock = false) {
  const betResult = await runner.query(
    `SELECT * FROM bets WHERE id = $1 AND account_id = $2${lock ? " FOR UPDATE" : ""}`,
    [betId, accountId]
  );
  const bet = betResult.rows[0];
  if (!bet) throw Object.assign(new Error("Bet not found."), { status: 404, code: "not_found" });
  const selections = await runner.query(BET_SELECTION_SQL, [betId]);
  return { bet, selections: selections.rows };
}

router.get("/:id/cashout", requireAuth, async (req, res, next) => {
  try {
    const { bet, selections } = await loadOwnedBet({ query }, req.params.id, req.account.id);
    const quote = quoteCashout(bet, selections);
    res.json({ betId: bet.id, status: bet.status, ...quote });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/cashout", requireAuth, async (req, res, next) => {
  try {
    const meta = requestMeta(req);
    const result = await withTransaction(async (client) => {
      const { bet, selections } = await loadOwnedBet(client, req.params.id, req.account.id, true);
      if (bet.status !== "open") {
        throw Object.assign(new Error("This bet has already been settled."), { status: 409, code: "bet_not_open" });
      }
      const quote = quoteCashout(bet, selections);
      if (!quote.available) {
        throw Object.assign(new Error(quote.reason || "Cash out is not available for this bet."), { status: 422, code: "cashout_unavailable" });
      }
      await client.query(
        `UPDATE bets SET status = 'cashed_out', payout = $1, cashout_value = $1, cashout_at = now(), settled_at = now() WHERE id = $2`,
        [quote.value, bet.id]
      );
      const credited = await creditWin(
        client,
        req.account.id,
        quote.value,
        `Sports cash out · ${bet.type === "acca" ? "accumulator" : bet.type === "system" ? "system" : "single"}`,
        "sports_bet",
        bet.id,
        "bet_cashout"
      );
      await client.query(
        `INSERT INTO notifications (account_id, title, body, type, link)
         VALUES ($1,$2,$3,'game','/account/bets')`,
        [req.account.id, "Bet cashed out", `You cashed out this bet early for ₹${quote.value.toFixed(2)}. The wallet was credited immediately.`]
      );
      await appendAudit(client, {
        actorId: req.account.id,
        action: "sportsbook.bet_cashed_out",
        entityType: "bet",
        entityId: bet.id,
        summary: `Sports bet cashed out early · ₹${quote.value.toFixed(2)}`,
        before: { status: "open" },
        after: { status: "cashed_out", payout: quote.value, potentialReturn: Number(bet.potential_return) },
        ip: meta.ip
      });
      return { betId: bet.id, value: quote.value, balance: credited.balance };
    });
    broadcast({ type: "bet.settled", accountId: req.account.id, betId: result.betId, status: "cashed_out", payout: result.value });
    res.json({
      betId: result.betId,
      status: "cashed_out",
      payout: result.value,
      balance: result.balance,
      message: `Cashed out for ₹${result.value.toFixed(2)}.`
    });
  } catch (error) {
    next(error);
  }
});

router.get("/labels", (req, res) => res.json({ labels: LABELS }));

export default router;
