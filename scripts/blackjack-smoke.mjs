const base = "http://127.0.0.1:4000";
let cookie = "";
async function req(path, options = {}, expected = 200) {
  const res = await fetch(base + path, { ...options, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
  if (res.status !== expected) throw new Error(`${path}: expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
await req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" }) });

const evidence = { hands: [], failures: [] };
try {
  for (let i = 0; i < 12; i += 1) {
    const start = await req("/api/games/blackjack-azure/start", { method: "POST", body: JSON.stringify({ stake: 10 }) }, 201);
    if (start.dealer.length !== 1) throw new Error("Hole card leaked on deal");
    if (start.player.length !== 2) throw new Error("Player was not dealt two cards");
    let settled = null;
    if (start.playerTotal < 17) {
      const hit = await req(`/api/games/blackjack-azure/${start.roundId}/hit`, { method: "POST" });
      if (hit.dealer.length !== 1 && hit.status === "open") throw new Error("Hole card leaked after hit");
      if (hit.status === "settled") settled = { ...hit, via: "hit" };
    }
    if (!settled) {
      const stand = await req(`/api/games/blackjack-azure/${start.roundId}/stand`, { method: "POST" });
      if (stand.status !== "settled") throw new Error("Stand did not settle the hand");
      if (stand.dealer.length < 2) throw new Error("Dealer hand not revealed");
      if (stand.dealerTotal < 17 && stand.result !== "bust" && stand.result !== "dealer_blackjack") {
        throw new Error(`Dealer stood below 17: ${stand.dealerTotal}`);
      }
      settled = { ...stand, via: "stand" };
    }
    evidence.hands.push({
      playerTotal: settled.playerTotal,
      dealerTotal: settled.dealerTotal,
      result: settled.result,
      payout: settled.payout,
      via: settled.via,
      balance: settled.balance
    });
    const replay = await req(`/api/games/blackjack-azure/${start.roundId}/stand`, { method: "POST" }, 409);
    if (!replay?.error && !replay?.message) throw new Error("Settled hand allowed a second stand");
  }

  // An abandoned hand is voided and its stake returned when a new hand starts.
  const first = await req("/api/games/blackjack-azure/start", { method: "POST", body: JSON.stringify({ stake: 10 }) }, 201);
  const afterFirst = first.balance;
  const second = await req("/api/games/blackjack-azure/start", { method: "POST", body: JSON.stringify({ stake: 10 }) }, 201);
  if (second.balance !== afterFirst) throw new Error(`Stale hand was not refunded: ${afterFirst} -> ${second.balance}`);
  await req(`/api/games/blackjack-azure/${second.roundId}/stand`, { method: "POST" });
  evidence.staleRefund = { afterFirst, afterSecond: second.balance };

  // Deterministic engine checks for natural blackjack, double, split and pushes.
  const engine = await import("../backend/src/services/gameEngine.js");
  const c = (rank, suit = "♠") => ({ rank, suit });
  const mk = (cards, bet, extra = {}) => ({ cards, bet, doubled: false, done: false, fromSplit: false, blackjackEligible: true, ...extra });
  const settleOne = (dealer, hand) => engine.settleBlackjackState({ shoe: [], dealer, hands: [hand], activeHand: 0 });
  const natural = settleOne([c(10), c(7)], mk([c(14), c(13)], 10));
  const doubled = settleOne([c(10), c(7)], mk([c(6), c(5), c(10)], 20, { doubled: true }));
  const split21 = settleOne([c(10), c(10)], mk([c(7), c(7), c(7)], 10, { fromSplit: true, blackjackEligible: false }));
  const vsDealerBj = settleOne([c(14), c(13)], mk([c(7), c(7), c(7)], 10, { fromSplit: true, blackjackEligible: false }));
  const push = settleOne([c(10), c(8)], mk([c(10), c(8)], 10));
  const allBust = settleOne([c(10), c(6)], mk([c(10), c(6), c(10)], 10));
  const acePairState = { shoe: [c(5), c(6), c(7), c(8)], dealer: [c(10), c(9)], hands: [mk([c(14), c(14)], 10)], activeHand: 0 };
  const acePairActions = engine.blackjackActions(acePairState);
  const fourHandState = { shoe: [], dealer: [c(10), c(9)], hands: [mk([c(5), c(5)], 10), mk([c(2), c(2)], 10, { fromSplit: true, blackjackEligible: false }), mk([c(3), c(3)], 10, { fromSplit: true, blackjackEligible: false }), mk([c(4), c(4)], 10, { fromSplit: true, blackjackEligible: false })], activeHand: 0 };
  const splitHandActions = engine.blackjackActions({ shoe: [], dealer: [c(10), c(9)], hands: [mk([c(5), c(9)], 10, { fromSplit: true, blackjackEligible: false })], activeHand: 0 });
  const unitChecks = {
    naturalBlackjackPays3to2: natural.hands[0].result === "blackjack" && natural.hands[0].payout === 25,
    doubledHandPaysDoubleStake: doubled.hands[0].result === "win" && doubled.hands[0].payout === 40,
    split21PaysEvenMoney: split21.hands[0].result === "win" && split21.hands[0].payout === 20,
    dealerBlackjackBeatsSplit21: vsDealerBj.hands[0].result === "dealer_blackjack" && vsDealerBj.hands[0].payout === 0,
    pushReturnsStake: push.hands[0].result === "push" && push.hands[0].payout === 10,
    allBustDealerDoesNotDraw: allBust.hands[0].result === "bust" && allBust.dealer.length === 2 && allBust.payout === 0,
    acesCanSplit: acePairActions.canSplit === true,
    maxFourHandsEnforced: engine.blackjackActions(fourHandState).canSplit === false,
    doubleAfterSplitAvailable: splitHandActions.canDouble === true
  };

  // API double down: find a hand offering double, double it and verify ledger maths.
  let doubleEvidence = null;
  for (let i = 0; i < 50 && !doubleEvidence; i += 1) {
    const start = await req("/api/games/blackjack-azure/start", { method: "POST", body: JSON.stringify({ stake: 10 }) }, 201);
    if (start.actions?.canDouble) {
      const before = Number(start.balance);
      const dbl = await req(`/api/games/blackjack-azure/${start.roundId}/double`, { method: "POST" });
      if (dbl.status !== "settled") throw new Error("Single-hand double did not settle the hand.");
      const hand = dbl.hands[0];
      if (!hand.doubled) throw new Error("Double flag missing on settled hand.");
      if (Math.abs(Number(hand.bet) - 20) > 0.01) throw new Error(`Doubled hand stake is ${hand.bet}, expected 20.`);
      if (Math.abs(Number(dbl.payout) - Number(hand.payout)) > 0.01) throw new Error("Round payout differs from hand payout.");
      if (Math.abs(Number(dbl.balance) - (before - 10 + Number(dbl.payout))) > 0.01) throw new Error(`Double balance mismatch: ${before} -> ${dbl.balance} payout ${dbl.payout}`);
      const again = await req(`/api/games/blackjack-azure/${start.roundId}/double`, { method: "POST" }, 409);
      if (!again?.error && !again?.message) throw new Error("Settled hand allowed a second double.");
      doubleEvidence = { playerTotal: hand.total, dealerTotal: dbl.dealerTotal, result: dbl.result, payout: dbl.payout };
    } else {
      await req(`/api/games/blackjack-azure/${start.roundId}/stand`, { method: "POST" });
    }
  }
  if (!doubleEvidence) throw new Error("Could not find a double-down hand in 50 deals.");

  // API split: find a pair, split it, play both hands to settlement and verify staking.
  let splitEvidence = null;
  for (let i = 0; i < 80 && !splitEvidence; i += 1) {
    const start = await req("/api/games/blackjack-azure/start", { method: "POST", body: JSON.stringify({ stake: 10 }) }, 201);
    if (start.actions?.canSplit) {
      const before = Number(start.balance);
      let result = await req(`/api/games/blackjack-azure/${start.roundId}/split`, { method: "POST" });
      if (!Array.isArray(result.hands) || result.hands.length !== 2) throw new Error("Split did not create two hands.");
      let guard = 0;
      while (result.status === "open" && guard < 6) {
        result = await req(`/api/games/blackjack-azure/${start.roundId}/stand`, { method: "POST" });
        guard += 1;
      }
      if (result.status !== "settled") throw new Error("Split hands did not settle.");
      const totalBet = result.hands.reduce((sum, hand) => sum + Number(hand.bet), 0);
      const payoutSum = Math.round(result.hands.reduce((sum, hand) => sum + Number(hand.payout), 0) * 100) / 100;
      if (Math.abs(totalBet - 20) > 0.01) throw new Error(`Split total stake is ${totalBet}, expected 20.`);
      if (Math.abs(Number(result.payout) - payoutSum) > 0.01) throw new Error("Split payout sum mismatch.");
      if (Math.abs(Number(result.balance) - (before - 10 + Number(result.payout))) > 0.01) throw new Error(`Split balance mismatch: ${before} -> ${result.balance}, payout ${result.payout}`);
      splitEvidence = { hands: result.hands.length, results: result.hands.map((hand) => hand.result), payout: result.payout };
    } else {
      await req(`/api/games/blackjack-azure/${start.roundId}/stand`, { method: "POST" });
    }
  }
  if (!splitEvidence) throw new Error("Could not find a splittable pair in 80 deals.");

  evidence.advanced = { unitChecks, double: doubleEvidence, split: splitEvidence };
  evidence.pass = evidence.failures.length === 0 && Object.values(unitChecks).every(Boolean) && Boolean(doubleEvidence) && Boolean(splitEvidence);
} catch (error) {
  evidence.pass = false;
  evidence.error = String(error);
}
console.log(JSON.stringify(evidence, null, 2));
if (!evidence.pass) process.exitCode = 1;
