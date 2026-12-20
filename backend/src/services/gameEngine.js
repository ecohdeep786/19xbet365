import { pickWeighted, randomFloat, randomInt } from "../lib/crypto.js";
import { getGameRule } from "./games/rules.js";
import { cryptoRng } from "./games/rng.js";
import { playSlot } from "./games/slotMath.js";
import { playVirtual } from "./games/virtualMath.js";
import {
  playBaccarat, playBingo, playElements, playFishing, playHoldem, playLotto, playRoulette,
  playSicBo, playToto, playWheel, playWheelBet
} from "./games/tables.js";
import { playKeno, playLimbo, playScratch, playTower } from "./games/instants.js";

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function crashPoint() {
  const u = randomFloat();
  const raw = u >= 0.98 ? 1.01 : 0.98 / (1 - u);
  return Math.min(1000, Math.max(1, Math.floor(raw * 100) / 100));
}

export function crashMultiplier(startedAt, at = Date.now()) {
  const elapsed = Math.max(0, at - new Date(startedAt).getTime());
  return Math.max(1, Math.floor(Math.exp(elapsed / 5200) * 100) / 100);
}

export function crashTimeFor(crashPointValue) {
  return Math.log(crashPointValue) * 5200;
}

function combination(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
  return result;
}

export function minesMultiplier(mines, revealed) {
  if (revealed <= 0) return 1;
  const safeWays = combination(25 - mines, revealed);
  const totalWays = combination(25, revealed);
  return Math.max(1, round2((totalWays / safeWays) * 0.97));
}

const WHEEL_SEGMENTS = [
  0, 1.5, 0, 1.2, 2, 0, 1.5, 0, 1.2, 3, 0, 1.5,
  1.2, 0, 0, 0, 1.5, 0, 1.2, 5, 0, 1.5, 1.2, 0
];

// Odds are calibrated so every pick in a set returns about 95-96% over time.
const VIRTUAL_ODDS = {
  "velocity-derby": [2.5, 4, 6, 9, 14, 25],
  "speed-derby": [3.2, 4.6, 6.2, 8.2, 11, 15.5, 21, 32],
  "virtual-football": [2.5, 4, 6, 9, 14, 25],
  "virtual-basketball": [2.5, 4, 6, 9, 14, 25],
  "virtual-tennis": [2.5, 4, 6, 9, 14, 25],
  "greyhound-sprint": [2.5, 4, 6, 9, 14, 25]
};

const SLOT_SYMBOLS = [
  ["star", 2, 60],
  ["seven", 4, 30],
  ["diamond", 7, 15],
  ["crown", 10, 8],
  ["bell", 14, 5],
  ["cherry", 18, 3],
  ["lemon", 22, 2]
];

const PAIR_PAYOUTS = { star: 2, seven: 1.5, diamond: 1, crown: 0.6, bell: 0.4, cherry: 0.3, lemon: 0.2 };

const PLINKO_TABLES = {
  8: {
    low: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29]
  },
  10: {
    low: [8.9, 3, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 3, 8.9],
    medium: [22, 5, 2, 1.4, 0.6, 0.4, 0.6, 1.4, 2, 5, 22],
    high: [76, 10, 3, 0.9, 0.3, 0.2, 0.3, 0.9, 3, 10, 76]
  },
  12: {
    low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170]
  }
};

const SUITS = ["♠", "♥", "♦", "♣"];

function drawCard() {
  return { rank: randomInt(2, 14), suit: SUITS[randomInt(0, SUITS.length - 1)] };
}

function baccaratTotal(cards) {
  return cards.reduce((sum, card) => sum + (card.rank === 14 ? 1 : card.rank >= 10 ? 0 : card.rank), 0) % 10;
}

function blackjackTotal(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === 14) {
      total += 11;
      aces += 1;
    } else {
      total += Math.min(10, card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function baccaratValue(card) {
  return card.rank === 14 ? 1 : card.rank >= 10 ? 0 : card.rank;
}

function baccaratPlay() {
  const player = [drawCard(), drawCard()];
  const banker = [drawCard(), drawCard()];
  let playerTotal = baccaratTotal(player);
  let bankerTotal = baccaratTotal(banker);
  let playerThird = null;
  if (playerTotal < 8 && bankerTotal < 8) {
    if (playerTotal <= 5) {
      playerThird = drawCard();
      player.push(playerThird);
      playerTotal = baccaratTotal(player);
    }
    let bankerDraws = false;
    if (!playerThird) {
      bankerDraws = bankerTotal <= 5;
    } else {
      const third = baccaratValue(playerThird);
      if (bankerTotal <= 2) bankerDraws = true;
      else if (bankerTotal === 3) bankerDraws = third !== 8;
      else if (bankerTotal === 4) bankerDraws = third >= 2 && third <= 7;
      else if (bankerTotal === 5) bankerDraws = third >= 4 && third <= 7;
      else if (bankerTotal === 6) bankerDraws = third === 6 || third === 7;
    }
    if (bankerDraws) {
      banker.push(drawCard());
      bankerTotal = baccaratTotal(banker);
    }
  }
  const winner = playerTotal === bankerTotal ? "tie" : playerTotal > bankerTotal ? "player" : "banker";
  return { player, banker, playerTotal, bankerTotal, winner };
}

function makeShoe(decks = 6) {
  const cards = [];
  for (let deck = 0; deck < decks; deck += 1) {
    for (let rank = 2; rank <= 14; rank += 1) {
      for (const suit of SUITS) cards.push({ rank, suit });
    }
  }
  return shuffle(cards);
}

function blackjackError(message, code = "invalid_action") {
  return Object.assign(new Error(message), { status: 409, code });
}

function splitValue(card) {
  return card.rank === 14 ? 11 : Math.min(10, card.rank);
}

function makeBlackjackHand(cards, bet, fromSplit = false) {
  return {
    cards,
    bet: round2(bet),
    doubled: false,
    done: false,
    fromSplit,
    blackjackEligible: !fromSplit,
    autoStood: false
  };
}

export function createBlackjackRound(stake = 0) {
  const shoe = makeShoe();
  const player = [shoe.pop(), shoe.pop()];
  const dealer = [shoe.pop(), shoe.pop()];
  return { shoe, dealer, hands: [makeBlackjackHand(player, stake)], activeHand: 0 };
}

export function normalizeBlackjackState(state, baseStake = 0) {
  const source = state || {};
  const shoe = Array.isArray(source.shoe) ? source.shoe : [];
  const dealer = Array.isArray(source.dealer) ? source.dealer : [];
  if (Array.isArray(source.hands) && source.hands.length) {
    const hands = source.hands.map((hand, index) => ({
      cards: Array.isArray(hand.cards) ? hand.cards : [],
      bet: round2(Number(hand.bet ?? baseStake)),
      doubled: !!hand.doubled,
      done: !!hand.done,
      fromSplit: hand.fromSplit == null ? index > 0 : !!hand.fromSplit,
      blackjackEligible: hand.blackjackEligible == null ? index === 0 && !hand.fromSplit : !!hand.blackjackEligible,
      autoStood: !!hand.autoStood
    }));
    const activeHand = Math.min(Math.max(0, Number(source.activeHand) || 0), hands.length);
    return { shoe, dealer, hands, activeHand };
  }
  // Legacy open rounds stored a single { player, dealer, shoe } hand.
  return {
    shoe,
    dealer,
    hands: [makeBlackjackHand(Array.isArray(source.player) ? source.player : [], baseStake)],
    activeHand: 0
  };
}

export function blackjackHandTotal(cards) {
  return blackjackTotal(cards);
}

function advanceBlackjackHand(state) {
  while (state.activeHand < state.hands.length && state.hands[state.activeHand].done) {
    state.activeHand += 1;
  }
  return state.activeHand < state.hands.length ? state.activeHand : null;
}

export function blackjackActions(state) {
  const hand = state.hands[state.activeHand];
  if (!hand || hand.done) return { canHit: false, canStand: false, canDouble: false, canSplit: false };
  const total = blackjackTotal(hand.cards);
  const twoCards = hand.cards.length === 2;
  const natural = hand.blackjackEligible && twoCards && total === 21;
  return {
    canHit: total < 21,
    canStand: true,
    canDouble: twoCards && !hand.doubled && total < 21 && !natural,
    canSplit: twoCards && !hand.doubled && state.hands.length < 4
      && splitValue(hand.cards[0]) === splitValue(hand.cards[1])
  };
}

/** Draw one card to the active hand. Marks the hand done on 21 or bust. */
export function blackjackHit(state) {
  const hand = state.hands[state.activeHand];
  if (!hand || hand.done || blackjackTotal(hand.cards) >= 21) throw blackjackError("This hand cannot take another card.");
  hand.cards.push(state.shoe.pop());
  const total = blackjackTotal(hand.cards);
  if (total >= 21) {
    hand.done = true;
    hand.autoStood = total === 21;
  }
  return { state, finished: advanceBlackjackHand(state) === null };
}

/** Stand the active hand. Moves to the next split hand if one remains. */
export function blackjackStand(state) {
  const hand = state.hands[state.activeHand];
  if (!hand || hand.done) throw blackjackError("This hand is already finished.");
  hand.done = true;
  return { state, finished: advanceBlackjackHand(state) === null };
}

/** Double the active hand's stake, draw exactly one card and finish that hand. */
export function blackjackDouble(state) {
  const actions = blackjackActions(state);
  if (!actions.canDouble) throw blackjackError("Double down is not available for this hand.");
  const hand = state.hands[state.activeHand];
  const extraStake = round2(hand.bet);
  hand.bet = round2(hand.bet * 2);
  hand.doubled = true;
  hand.cards.push(state.shoe.pop());
  if (blackjackTotal(hand.cards) === 21) hand.autoStood = true;
  hand.done = true;
  return { state, extraStake, finished: advanceBlackjackHand(state) === null };
}

/** Split the active pair into two hands (up to four hands; split aces get one card each and stand). */
export function blackjackSplit(state) {
  const actions = blackjackActions(state);
  if (!actions.canSplit) throw blackjackError("Split is not available for this hand.");
  const hand = state.hands[state.activeHand];
  const extraStake = round2(hand.bet);
  const [first, second] = hand.cards;
  const splitAces = first.rank === 14 && second.rank === 14;
  hand.cards = [first, state.shoe.pop()];
  hand.fromSplit = true;
  hand.blackjackEligible = false;
  const newHand = makeBlackjackHand([second, state.shoe.pop()], extraStake, true);
  state.hands.splice(state.activeHand + 1, 0, newHand);
  if (splitAces) {
    hand.done = true;
    hand.autoStood = true;
    newHand.done = true;
    newHand.autoStood = true;
  }
  return { state, extraStake, finished: advanceBlackjackHand(state) === null };
}

/**
 * Dealer plays once (only if at least one hand is still live) and every hand
 * is settled independently. Each hand carries its own bet so doubled and split
 * hands pay correctly; natural blackjack pays 3:2 only on the original hand.
 */
export function settleBlackjackState(state) {
  const dealer = state.dealer;
  const liveHands = state.hands.filter((hand) => blackjackTotal(hand.cards) <= 21);
  if (liveHands.length > 0) {
    while (blackjackTotal(dealer) < 17) dealer.push(state.shoe.pop());
  }
  const dealerTotal = blackjackTotal(dealer);
  const dealerBlackjack = dealer.length === 2 && dealerTotal === 21;
  const hands = state.hands.map((hand, index) => {
    const total = blackjackTotal(hand.cards);
    const playerBlackjack = hand.blackjackEligible && hand.cards.length === 2 && total === 21;
    let result = "loss";
    let multiplier = 0;
    if (total > 21) result = "bust";
    else if (playerBlackjack && dealerBlackjack) { multiplier = 1; result = "push"; }
    else if (playerBlackjack) { multiplier = 2.5; result = "blackjack"; }
    else if (dealerBlackjack) result = "dealer_blackjack";
    else if (dealerTotal > 21 || total > dealerTotal) { multiplier = 2; result = "win"; }
    else if (total === dealerTotal) { multiplier = 1; result = "push"; }
    const bet = round2(Number(hand.bet) || 0);
    const payout = round2(bet * multiplier);
    return {
      index,
      cards: hand.cards,
      total,
      bet,
      doubled: !!hand.doubled,
      fromSplit: !!hand.fromSplit,
      blackjackEligible: !!hand.blackjackEligible,
      autoStood: !!hand.autoStood,
      result,
      multiplier,
      payout,
      win: multiplier > 1,
      push: multiplier === 1
    };
  });
  const totalBet = round2(hands.reduce((sum, hand) => sum + hand.bet, 0));
  const totalPayout = round2(hands.reduce((sum, hand) => sum + hand.payout, 0));
  const primary = hands[0];
  const result = hands.length === 1
    ? primary.result
    : totalPayout > totalBet ? "win" : totalPayout === totalBet ? "push" : "loss";
  return {
    player: primary.cards,
    dealer,
    playerTotal: primary.total,
    dealerTotal,
    playerBlackjack: primary.result === "blackjack",
    dealerBlackjack,
    hands,
    result,
    multiplier: totalBet > 0 ? round2(totalPayout / totalBet) : 0,
    totalBet,
    totalPayout,
    payout: totalPayout,
    win: totalPayout > totalBet,
    push: totalPayout === totalBet
  };
}

export function settleBlackjack(hand) {
  const state = normalizeBlackjackState(hand, Number(hand?.bet || 0));
  const outcome = settleBlackjackState(state);
  return {
    player: outcome.player,
    dealer: outcome.dealer,
    playerTotal: outcome.playerTotal,
    dealerTotal: outcome.dealerTotal,
    playerBlackjack: outcome.playerBlackjack,
    dealerBlackjack: outcome.dealerBlackjack,
    hands: outcome.hands,
    result: outcome.result,
    multiplier: outcome.multiplier,
    totalBet: outcome.totalBet,
    totalPayout: outcome.totalPayout,
    win: outcome.win,
    push: outcome.push
  };
}

const HAND_LABELS = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];

function evaluateFive(cards) {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const counts = ranks.reduce((acc, rank) => ({ ...acc, [rank]: (acc[rank] || 0) + 1 }), {});
  const groups = Object.entries(counts).map(([rank, count]) => [Number(rank), count]).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const unique = [...new Set(ranks)];
  let straightHigh = 0;
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) straightHigh = unique[0];
    else if (unique[0] === 14 && unique[1] === 5) straightHigh = 5;
  }
  if (flush && straightHigh) return { score: [8, straightHigh], label: "Straight flush" };
  if (groups[0][1] === 4) return { score: [7, groups[0][0], groups[1][0]], label: "Four of a kind" };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { score: [6, groups[0][0], groups[1][0]], label: "Full house" };
  if (flush) return { score: [5, ...ranks], label: "Flush" };
  if (straightHigh) return { score: [4, straightHigh], label: "Straight" };
  if (groups[0][1] === 3) return { score: [3, groups[0][0], ...groups.slice(1).map((g) => g[0])], label: "Three of a kind" };
  if (groups[0][1] === 2 && groups[1][1] === 2) return { score: [2, groups[0][0], groups[1][0], groups[2][0]], label: "Two pair" };
  if (groups[0][1] === 2) return { score: [1, groups[0][0], ...groups.slice(1).map((g) => g[0])], label: "Pair" };
  return { score: [0, ...ranks], label: "High card" };
}

function compareScores(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return 1;
    if ((a[i] || 0) < (b[i] || 0)) return -1;
  }
  return 0;
}

function bestSeven(cards) {
  let best = null;
  for (let a = 0; a < 3; a += 1) {
    for (let b = a + 1; b < 4; b += 1) {
      for (let c = b + 1; c < 5; c += 1) {
        for (let d = c + 1; d < 6; d += 1) {
          for (let e = d + 1; e < 7; e += 1) {
            const hand = evaluateFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareScores(hand.score, best.score) > 0) best = hand;
          }
        }
      }
    }
  }
  return best;
}

export function videoPokerScore(cards) {
  const best = evaluateFive(cards);
  const [category, high] = best.score;
  let multiplier = 0;
  let label = best.label;
  if (category === 8) multiplier = high === 14 ? 250 : 50;
  else if (category === 7) multiplier = 25;
  else if (category === 6) multiplier = 9;
  else if (category === 5) multiplier = 6;
  else if (category === 4) multiplier = 4;
  else if (category === 3) multiplier = 3;
  else if (category === 2) multiplier = 2;
  else if (category === 1) {
    const pairRank = best.score[1];
    if (pairRank >= 11) {
      multiplier = 1;
      label = "Jacks or better";
    } else {
      label = "Low pair";
    }
  }
  return { best, label, multiplier, win: multiplier > 0 };
}

export function createVideoPokerRound() {
  const deck = makeShoe(1);
  const hand = [deck.pop(), deck.pop(), deck.pop(), deck.pop(), deck.pop()];
  return { deck, hand };
}

export function drawVideoPoker(round, heldIndexes) {
  const held = [...new Set(Array.isArray(heldIndexes) ? heldIndexes.map(Number) : [])]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < 5);
  const hand = round.hand.map((card, index) => held.includes(index) ? card : round.deck.pop());
  const score = videoPokerScore(hand);
  return { hand, held, ...score };
}

export function playInstant(gameId, bet, params = {}) {
  const definition = getGameRule(gameId);
  if (definition) {
    const rules = definition.rules;
    switch (definition.engine) {
      case "slot": return playSlot(gameId, rules, cryptoRng);
      case "virtual": return playVirtual(gameId, rules, params, cryptoRng);
      case "roulette": return playRoulette(gameId, rules, params, cryptoRng);
      case "sicbo": return playSicBo(gameId, rules, params, cryptoRng);
      case "baccarat": return playBaccarat(gameId, rules, params, cryptoRng);
      case "holdem": return playHoldem(gameId, rules, params, cryptoRng);
      case "wheel": return playWheel(gameId, rules, params, cryptoRng);
      case "wheelbet": return playWheelBet(gameId, rules, params, cryptoRng);
      case "elements": return playElements(gameId, rules, params, cryptoRng);
      case "fishing": return playFishing(gameId, rules, params, cryptoRng);
      case "bingo": return playBingo(gameId, rules, params, cryptoRng);
      case "toto": return playToto(gameId, rules, params, cryptoRng);
      case "lotto": return playLotto(gameId, rules, params, cryptoRng);
      case "keno": return playKeno(gameId, rules, params, cryptoRng);
      case "limbo": return playLimbo(gameId, rules, params, cryptoRng);
      case "tower": return playTower(gameId, rules, params, cryptoRng);
      case "scratch": return playScratch(gameId, rules, params, cryptoRng);
      default:
        throw Object.assign(new Error("This game engine is not available."), { status: 500, code: "engine_unavailable" });
    }
  }
  switch (gameId) {
    case "dice-roll": {
      const target = Math.min(98, Math.max(2, Number(params.target ?? 50)));
      const direction = params.direction === "under" ? "under" : "over";
      const winChance = direction === "over" ? 100 - target : target;
      const multiplier = round2(Math.min(49.5, 99 / winChance));
      const roll = round2(randomFloat() * 100);
      const win = direction === "over" ? roll > target : roll < target;
      return {
        win,
        multiplier: win ? multiplier : 0,
        outcome: { game: "dice-roll", target, direction, roll, winChance, multiplier, win },
        summary: `Rolled ${roll.toFixed(2)} — ${win ? "win" : "no win"} at ${multiplier.toFixed(2)}x`
      };
    }
    case "coin-flip": {
      const pick = params.pick === "tails" ? "tails" : "heads";
      const result = randomInt(0, 1) === 0 ? "heads" : "tails";
      const win = result === pick;
      return {
        win,
        multiplier: win ? 1.96 : 0,
        outcome: { game: "coin-flip", pick, result, multiplier: 1.96, win },
        summary: `Coin landed ${result} — ${win ? "win" : "no win"}`
      };
    }
    case "dragon-tiger": {
      const pick = ["dragon", "tiger", "tie"].includes(params.pick) ? params.pick : "dragon";
      const dragon = drawStandardCard();
      const tiger = drawStandardCard();
      const result = dragon.rank === tiger.rank ? "tie" : dragon.rank > tiger.rank ? "dragon" : "tiger";
      const payouts = { dragon: 2.09, tiger: 2.09, tie: 12.55 };
      const win = result === pick;
      const multiplier = win ? payouts[pick] : 0;
      return {
        win,
        multiplier,
        outcome: { game: "dragon-tiger", pick, dragon, tiger, result, payouts, multiplier, win },
        summary: `${dragon.label}${dragon.suit} vs ${tiger.label}${tiger.suit} — ${result} wins${win ? " · winning pick" : ""}`
      };
    }
    case "andar-bahar": {
      const pick = params.pick === "bahar" ? "bahar" : "andar";
      const deck = shuffle(standardDeck());
      const joker = deck.pop();
      const dealt = [];
      let side = "andar";
      let winner = null;
      while (deck.length) {
        const card = deck.pop();
        dealt.push({ side, ...card });
        if (card.rank === joker.rank) { winner = side; break; }
        side = side === "andar" ? "bahar" : "andar";
      }
      const payouts = { andar: 1.87, bahar: 1.99 };
      const win = winner === pick;
      const multiplier = win ? payouts[pick] : 0;
      return {
        win,
        multiplier,
        outcome: { game: "andar-bahar", pick, joker, dealt: dealt.slice(0, 18), dealtCount: dealt.length, winner, payouts, multiplier, win },
        summary: `${joker.label}${joker.suit} joker — ${winner} matched first after ${dealt.length} card${dealt.length === 1 ? "" : "s"}${win ? " · winning pick" : ""}`
      };
    }
    case "teen-patti": {
      const pick = params.pick === "dealer" ? "dealer" : "player";
      const deck = shuffle(standardDeck());
      const player = [deck.pop(), deck.pop(), deck.pop()];
      const dealer = [deck.pop(), deck.pop(), deck.pop()];
      const playerHand = evaluateTeenPatti(player);
      const dealerHand = evaluateTeenPatti(dealer);
      const comparison = compareTeenPatti(playerHand, dealerHand);
      const push = comparison === 0;
      const winner = push ? "tie" : comparison > 0 ? "player" : "dealer";
      const payouts = { player: 1.93, dealer: 1.93 };
      const win = !push && winner === pick;
      const multiplier = push ? 1 : win ? payouts[pick] : 0;
      return {
        win,
        multiplier,
        outcome: {
          game: "teen-patti", pick, player, dealer, playerCategory: playerHand.label, dealerCategory: dealerHand.label,
          winner, push, payouts, multiplier, win
        },
        summary: push
          ? `Tie — ${playerHand.label} each · stake returned`
          : `${winner === "player" ? "Player" : "Dealer"} wins with ${winner === "player" ? playerHand.label : dealerHand.label}${win ? " · winning pick" : ""}`
      };
    }
    case "seven-up-down": {
      const pick = ["up", "down", "seven"].includes(params.pick) ? params.pick : "up";
      const dice = [randomInt(1, 6), randomInt(1, 6)];
      const sum = dice[0] + dice[1];
      const result = sum > 7 ? "up" : sum < 7 ? "down" : "seven";
      const payouts = { up: 2.31, down: 2.31, seven: 5.79 };
      const win = result === pick;
      const multiplier = win ? payouts[pick] : 0;
      return {
        win,
        multiplier,
        outcome: { game: "seven-up-down", pick, dice, sum, result, payouts, multiplier, win },
        summary: `Dice ${dice[0]} + ${dice[1]} = ${sum} — ${result === "seven" ? "7" : result === "up" ? "7 Up" : "7 Down"}${win ? " · winning pick" : ""}`
      };
    }
    case "wheel-of-astra":
    case "dream-wheel-live": {
      const index = randomInt(0, WHEEL_SEGMENTS.length - 1);
      const multiplier = WHEEL_SEGMENTS[index];
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, index, segments: WHEEL_SEGMENTS, multiplier, win: multiplier > 0 },
        summary: `Wheel stopped at ${multiplier.toFixed(2)}x`
      };
    }
    case "lucky-ten": {
      const pick = Math.min(9, Math.max(0, Number(params.pick ?? 7)));
      const drawn = randomInt(0, 9);
      const win = drawEquals(pick, drawn);
      return {
        win,
        multiplier: win ? 9 : 0,
        outcome: { game: "lucky-ten", pick, drawn, multiplier: 9, win },
        summary: `Draw: ${drawn} — ${win ? "your number hit" : "no match"}`
      };
    }
    case "hi-lo": {
      const current = randomInt(3, 13);
      const direction = params.direction === "lower" ? "lower" : "higher";
      const next = randomInt(2, 14);
      const winCount = direction === "higher" ? 14 - current : current - 2;
      const chance = winCount / 13;
      if (chance <= 0) throw Object.assign(new Error("This card has no valid higher/lower outcome. Start a new round."), { status: 400, code: "invalid_guess" });
      const multiplier = round2(Math.min(12, 0.97 / chance));
      const win = direction === "higher" ? next > current : next < current;
      return {
        win,
        multiplier: win ? multiplier : 0,
        outcome: { game: "hi-lo", current, next, direction, chance, multiplier, win },
        summary: `${cardName(current)} → ${cardName(next)} — ${win ? "correct call" : "incorrect call"}`
      };
    }
    case "plinko-drop": {
      const rows = [8, 10, 12].includes(Number(params.rows)) ? Number(params.rows) : 10;
      const risk = ["low", "medium", "high"].includes(params.risk) ? params.risk : "medium";
      const table = PLINKO_TABLES[rows][risk];
      const path = Array.from({ length: rows }, () => (randomInt(0, 1) === 0 ? "L" : "R"));
      const bucket = path.filter((step) => step === "R").length;
      const multiplier = table[bucket];
      return {
        win: multiplier > 1,
        multiplier,
        outcome: { game: "plinko-drop", rows, risk, path, bucket, multipliers: table, multiplier, win: multiplier > 1 },
        summary: `Landed in bucket ${bucket + 1} at ${multiplier.toFixed(2)}x`
      };
    }
    case "nova-fruits":
    case "neon-fortune":
    case "starlight-lines":
    case "golden-nova":
    case "mystic-temple":
    case "sakura-fortune":
    case "cyber-heist":
    case "dragons-vault":
    case "frost-queen":
    case "cairo-nights":
    case "jungle-spirit":
    case "aztec-eclipse":
    case "neon-reels":
    case "gilded-crown":
    case "titans-gate":
    case "lucky-lanterns":
    case "crystal-cavern":
    case "phoenix-fire": {
      const grid = Array.from({ length: 3 }, () =>
        Array.from({ length: 3 }, () => pickWeighted(SLOT_SYMBOLS.map(([symbol, weight]) => [symbol, weight])))
      );
      let totalMultiplier = 0;
      const lines = grid.map((row, index) => {
        const counts = row.reduce((acc, symbol) => ({ ...acc, [symbol]: (acc[symbol] || 0) + 1 }), {});
        let best = null;
        for (const [symbol, count] of Object.entries(counts)) {
          const triple = SLOT_SYMBOLS.find(([s]) => s === symbol)[2];
          if (count === 3) best = { symbol, kind: 3, payout: triple };
          else if (count === 2 && (!best || PAIR_PAYOUTS[symbol] > best.payout)) {
            best = { symbol, kind: 2, payout: PAIR_PAYOUTS[symbol] };
          }
        }
        if (best) totalMultiplier += best.payout;
        return { row: index, symbols: row, match: best };
      });
      totalMultiplier = round2(totalMultiplier);
      return {
        win: totalMultiplier > 0,
        multiplier: totalMultiplier,
        outcome: { game: gameId, grid, lines, multiplier: totalMultiplier, win: totalMultiplier > 0 },
        summary: totalMultiplier > 0 ? `Line win worth ${totalMultiplier.toFixed(2)}x` : "No winning line"
      };
    }
    case "virtual-football":
    case "virtual-basketball":
    case "virtual-tennis":
    case "greyhound-sprint":
    case "velocity-derby":
    case "speed-derby": {
      const odds = VIRTUAL_ODDS[gameId] || VIRTUAL_ODDS["velocity-derby"];
      const count = odds.length;
      const chosen = Math.min(count - 1, Math.max(0, Number(params.runner ?? 0)));
      const weights = odds.map((value, index) => [index, 1 / value]);
      const winner = pickWeighted(weights);
      const win = winner === chosen;
      const finishOrder = [winner, ...shuffle(Array.from({ length: count }, (_, i) => i).filter((i) => i !== winner))];
      return {
        win,
        multiplier: win ? odds[chosen] : 0,
        outcome: { game: gameId, chosen, winner, odds, finishOrder, multiplier: win ? odds[chosen] : 0, win },
        summary: `Competitor ${winner + 1} won — ${win ? "winning pick" : "no win"}`
      };
    }
    case "keno-blitz": {
      const picks = Array.isArray(params.picks) ? [...new Set(params.picks.map(Number).filter((n) => n >= 1 && n <= 10))].slice(0, 3) : [];
      if (picks.length !== 3) throw Object.assign(new Error("Pick three numbers from 1 to 10."), { status: 400, code: "invalid_picks" });
      const draw = shuffle(Array.from({ length: 10 }, (_, index) => index + 1)).slice(0, 3);
      const matches = picks.filter((pick) => draw.includes(pick)).length;
      const multiplier = matches === 3 ? 25 : matches === 2 ? 2.5 : matches === 1 ? 0.6 : 0;
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, picks, draw, matches, multiplier, win: multiplier > 0 },
        summary: `${matches} of 3 numbers matched — ${multiplier > 0 ? `${multiplier.toFixed(2)}x` : "no win"}`
      };
    }
    case "scratch-nova":
    case "scratch-gold":
    case "scratch-lucky": {
      const symbols = Array.from({ length: 9 }, () => pickWeighted(SLOT_SYMBOLS.map(([symbol, weight]) => [symbol, weight])));
      const counts = symbols.reduce((acc, symbol) => ({ ...acc, [symbol]: (acc[symbol] || 0) + 1 }), {});
      const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      const multiplier = best && best[1] >= 3 ? (best[0] === "star" ? 20 : best[0] === "seven" ? 5 : 1) : 0;
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, symbols, match: best?.[0] || null, multiplier, win: multiplier > 0 },
        summary: multiplier === 1 ? `Three ${best[0]} symbols — stake returned` : multiplier > 0 ? `Three ${best[0]} symbols — ${multiplier}x` : "No matching trio"
      };
    }
    case "limbo-velocity": {
      const target = Math.min(100, Math.max(1.2, round2(Number(params.target || 2))));
      const u = randomFloat();
      const result = Math.min(1000, Math.max(1, round2(0.99 / Math.max(0.000001, 1 - u))));
      const win = result >= target;
      return {
        win,
        multiplier: win ? target : 0,
        outcome: { game: gameId, target, result, multiplier: win ? target : 0, win },
        summary: `Limbo at ${result.toFixed(2)}x — ${win ? "target beaten" : "target missed"}`
      };
    }
    case "tower-climb": {
      const steps = Math.min(5, Math.max(1, Number(params.steps || 3)));
      const chance = Math.pow(0.72, steps);
      const win = randomFloat() < chance;
      const multiplier = round2(0.97 / chance);
      return {
        win,
        multiplier: win ? multiplier : 0,
        outcome: { game: gameId, steps, chance: round2(chance), multiplier: win ? multiplier : 0, win },
        summary: win ? `Cleared ${steps} floors at ${multiplier.toFixed(2)}x` : `Tower collapsed on floor ${steps}`
      };
    }
    case "astra-roulette-live": {
      const bet = ["red", "black", "even", "odd", "high", "low"].includes(params.bet) ? params.bet : "red";
      const number = randomInt(0, 36);
      const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
      const color = number === 0 ? "green" : reds.has(number) ? "red" : "black";
      const win = number !== 0 && (
        (bet === "red" && color === "red") || (bet === "black" && color === "black") ||
        (bet === "even" && number % 2 === 0) || (bet === "odd" && number % 2 === 1) ||
        (bet === "high" && number >= 19) || (bet === "low" && number <= 18)
      );
      return {
        win,
        multiplier: win ? 2 : 0,
        outcome: { game: gameId, number, color, bet, multiplier: win ? 2 : 0, win },
        summary: `Roulette ${number} ${color} — ${win ? "winning bet" : "no win"}`
      };
    }
    case "baccarat-royale":
    case "speed-baccarat": {
      const bet = ["player", "banker", "tie"].includes(params.bet) ? params.bet : "player";
      const round = baccaratPlay();
      const win = round.winner === bet && round.winner !== "tie";
      const push = round.winner === "tie" && bet !== "tie";
      const multiplier = win ? (bet === "tie" ? 9 : bet === "banker" ? 1.95 : 2) : push ? 1 : 0;
      return {
        win,
        multiplier,
        outcome: { game: gameId, bet, ...round, multiplier, win, push },
        summary: `Player ${round.playerTotal} · Banker ${round.bankerTotal} — ${push ? "tie, stake pushed" : win ? "winning bet" : `${round.winner} won`}`
      };
    }
    case "sicbo-nova": {
      const bet = ["big", "small", "odd", "even"].includes(params.bet) ? params.bet : "big";
      const dice = [randomInt(1, 6), randomInt(1, 6), randomInt(1, 6)];
      const total = dice.reduce((sum, value) => sum + value, 0);
      const triple = dice[0] === dice[1] && dice[1] === dice[2];
      const win = !triple && (
        (bet === "big" && total >= 11) || (bet === "small" && total <= 10) ||
        (bet === "odd" && total % 2 === 1) || (bet === "even" && total % 2 === 0)
      );
      return {
        win,
        multiplier: win ? 2 : 0,
        outcome: { game: gameId, dice, total, bet, triple, multiplier: win ? 2 : 0, win },
        summary: `Sic Bo ${dice.join("+")} = ${total} — ${win ? "winning bet" : triple ? "triple loses" : "no win"}`
      };
    }
    case "blackjack-azure": {
      const player = [drawCard(), drawCard()];
      const dealer = [drawCard(), drawCard()];
      while (blackjackTotal(dealer) < 17) dealer.push(drawCard());
      const playerTotal = blackjackTotal(player);
      const dealerTotal = blackjackTotal(dealer);
      const playerBlackjack = playerTotal === 21 && player.length === 2;
      const dealerBlackjack = dealerTotal === 21 && dealer.length === 2;
      let multiplier = 0;
      let result = "loss";
      if (playerTotal > 21) result = "bust";
      else if (playerBlackjack && dealerBlackjack) { multiplier = 1; result = "push"; }
      else if (playerBlackjack) { multiplier = 2.5; result = "blackjack"; }
      else if (dealerBlackjack) result = "dealer_blackjack";
      else if (dealerTotal > 21 || playerTotal > dealerTotal) { multiplier = 2; result = "win"; }
      else if (playerTotal === dealerTotal) { multiplier = 1; result = "push"; }
      return {
        win: multiplier > 1,
        multiplier,
        outcome: { game: gameId, player, dealer, playerTotal, dealerTotal, result, multiplier, win: multiplier > 1, push: multiplier === 1 },
        summary: `Player ${playerTotal} · Dealer ${dealerTotal} — ${result.replace("_", " ")}`
      };
    }
    case "holdem-prime": {
      const player = [drawCard(), drawCard()];
      const dealer = [drawCard(), drawCard()];
      const board = [drawCard(), drawCard(), drawCard(), drawCard(), drawCard()];
      const playerBest = bestSeven([...player, ...board]);
      const dealerBest = bestSeven([...dealer, ...board]);
      const comparison = compareScores(playerBest.score, dealerBest.score);
      const multiplier = comparison > 0 ? 1.95 : comparison === 0 ? 1 : 0;
      return {
        win: comparison > 0,
        multiplier,
        outcome: { game: gameId, player, dealer, board, playerHand: playerBest.label, dealerHand: dealerBest.label, result: comparison > 0 ? "win" : comparison === 0 ? "push" : "loss", multiplier, win: comparison > 0, push: comparison === 0 },
        summary: `${playerBest.label} vs ${dealerBest.label} — ${comparison > 0 ? "win" : comparison === 0 ? "push" : "dealer wins"}`
      };
    }
    case "bingo-bonanza":
    case "bingo-neon": {
      const ticket = shuffle(Array.from({ length: 30 }, (_, index) => index + 1)).slice(0, 9);
      const grid = [ticket.slice(0, 3), ticket.slice(3, 6), ticket.slice(6, 9)];
      const draw = shuffle(Array.from({ length: 30 }, (_, index) => index + 1)).slice(0, 12);
      const marked = new Set(draw);
      const rowLines = grid.filter((row) => row.every((number) => marked.has(number))).length;
      const colLines = [0, 1, 2].filter((column) => grid.every((row) => marked.has(row[column]))).length;
      const diagLines = (grid.every((row, index) => marked.has(row[index])) ? 1 : 0)
        + (grid.every((row, index) => marked.has(row[2 - index])) ? 1 : 0);
      const lines = rowLines + colLines + diagLines;
      const fullHouse = grid.flat().every((number) => marked.has(number));
      const multiplier = fullHouse ? 5000 : lines >= 2 ? 4 : lines === 1 ? 1.5 : 0;
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, grid, draw, marked: [...marked], lines, fullHouse, multiplier, win: multiplier > 0 },
        summary: fullHouse ? "Full house — 5,000x" : lines > 0 ? `${lines} bingo line${lines === 1 ? "" : "s"} — ${multiplier}x` : "No completed line"
      };
    }
    case "tv-wheelbet": {
      const bet = ["red", "black", "green"].includes(params.bet) ? params.bet : "red";
      const number = randomInt(0, 36);
      const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
      const color = number === 0 ? "green" : reds.has(number) ? "red" : "black";
      const win = bet === "green" ? number === 0 : number !== 0 && color === bet;
      const multiplier = win ? (bet === "green" ? 36 : 2) : 0;
      return {
        win,
        multiplier,
        outcome: { game: gameId, bet, number, color, multiplier, win },
        summary: `Wheel ${number} ${color} — ${win ? "winning call" : "no win"}`
      };
    }
    case "war-of-elements": {
      const elements = [
        { key: "fire", label: "Fire", payout: 1.8 },
        { key: "water", label: "Water", payout: 3.5 },
        { key: "earth", label: "Earth", payout: 7 },
        { key: "air", label: "Air", payout: 25 }
      ];
      const pick = Math.min(3, Math.max(0, Number(params.element ?? 0)));
      const winner = pickWeighted(elements.map((element, index) => [index, 1 / element.payout]));
      const win = winner === pick;
      const multiplier = win ? elements[pick].payout : 0;
      return {
        win,
        multiplier,
        outcome: { game: gameId, pick, winner, elements, multiplier, win },
        summary: `${elements[winner].label} won — ${win ? `${multiplier.toFixed(2)}x` : "no win"}`
      };
    }
    case "toto-fifteen": {
      const picks = Array.isArray(params.picks) ? params.picks.map(Number) : [];
      if (picks.length !== 15 || picks.some((pick) => ![0, 1, 2].includes(pick))) {
        throw Object.assign(new Error("Choose home, draw or away for all 15 fixtures."), { status: 400, code: "invalid_toto_picks" });
      }
      const results = Array.from({ length: 15 }, () => randomInt(0, 2));
      const correct = picks.reduce((total, pick, index) => total + (pick === results[index] ? 1 : 0), 0);
      const payouts = { 15: 120000, 14: 5000, 13: 800, 12: 150, 11: 35, 10: 12, 9: 5, 8: 2.5, 7: 1.5, 6: 1 };
      const multiplier = payouts[correct] || 0;
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, picks, results, correct, multiplier, win: multiplier > 0 },
        summary: `${correct} of 15 correct — ${multiplier > 0 ? `${multiplier.toFixed(2)}x` : "no prize"}`
      };
    }
    case "lotto-636": {
      const picks = Array.isArray(params.picks) ? [...new Set(params.picks.map(Number).filter((number) => number >= 1 && number <= 36))] : [];
      if (picks.length !== 6) throw Object.assign(new Error("Pick six different numbers from 1 to 36."), { status: 400, code: "invalid_lotto_picks" });
      const draw = shuffle(Array.from({ length: 36 }, (_, index) => index + 1)).slice(0, 6);
      const matches = picks.filter((number) => draw.includes(number)).length;
      const payouts = { 6: 50000, 5: 1000, 4: 50, 3: 5, 2: 1.5 };
      const multiplier = payouts[matches] || 0;
      return {
        win: multiplier > 0,
        multiplier,
        outcome: { game: gameId, picks, draw, matches, multiplier, win: multiplier > 0 },
        summary: `${matches} of 6 matched — ${multiplier > 0 ? `${multiplier}x` : "no prize"}`
      };
    }
    case "reef-hunter": {
      const targets = [
        { key: "sardine", label: "Sardine", payout: 2 },
        { key: "clownfish", label: "Clownfish", payout: 4 },
        { key: "turtle", label: "Sea Turtle", payout: 7 },
        { key: "ray", label: "Manta Ray", payout: 12 },
        { key: "shark", label: "Reef Shark", payout: 25 },
        { key: "golden", label: "Golden Marlin", payout: 50 }
      ];
      const pick = Math.min(targets.length - 1, Math.max(0, Number(params.target ?? 0)));
      const winner = pickWeighted(targets.map((target, index) => [index, 1 / target.payout]));
      const win = winner === pick;
      const multiplier = win ? targets[pick].payout : 0;
      return {
        win,
        multiplier,
        outcome: { game: gameId, pick, winner, targets, multiplier, win },
        summary: `${targets[winner].label} caught — ${win ? `${multiplier}x` : "no catch"}`
      };
    }
    case "shadow-hunt": {
      const targets = [
        { key: "rabbit", label: "Rabbit", payout: 2 },
        { key: "fox", label: "Fox", payout: 4 },
        { key: "boar", label: "Boar", payout: 7 },
        { key: "stag", label: "Stag", payout: 12 },
        { key: "wolf", label: "Wolf", payout: 25 },
        { key: "eagle", label: "Golden Eagle", payout: 50 }
      ];
      const pick = Math.min(targets.length - 1, Math.max(0, Number(params.target ?? 0)));
      const winner = pickWeighted(targets.map((target, index) => [index, 1 / target.payout]));
      const win = winner === pick;
      const multiplier = win ? targets[pick].payout : 0;
      return {
        win,
        multiplier,
        outcome: { game: gameId, pick, winner, targets, multiplier, win },
        summary: `${targets[winner].label} tracked — ${win ? `${multiplier}x` : "no catch"}`
      };
    }
    default:
      throw Object.assign(new Error("This game does not have an active play engine."), { status: 400, code: "game_not_playable" });
  }
}

function drawEquals(a, b) {
  return a === b;
}

function shuffle(values) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function cardName(rank) {
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  if (rank === 14) return "A";
  return String(rank);
}

const STANDARD_SUITS = ["\u2660", "\u2665", "\u2666", "\u2663"];

function standardDeck() {
  const deck = [];
  for (let rank = 2; rank <= 14; rank += 1) {
    for (const suit of STANDARD_SUITS) deck.push({ rank, label: cardName(rank), suit });
  }
  return deck;
}

function drawStandardCard() {
  const rank = randomInt(2, 14);
  const suit = STANDARD_SUITS[randomInt(0, STANDARD_SUITS.length - 1)];
  return { rank, label: cardName(rank), suit };
}

function evaluateTeenPatti(cards) {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const flush = cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;
  const trail = ranks[0] === ranks[1] && ranks[1] === ranks[2];
  let straight = false;
  let high = ranks[0];
  if (ranks[0] === ranks[1] + 1 && ranks[1] === ranks[2] + 1) straight = true;
  if (ranks[0] === 14 && ranks[1] === 3 && ranks[2] === 2) { straight = true; high = 3; }
  if (trail) return { category: 6, label: "Trail", tie: [ranks[0]] };
  if (straight && flush) return { category: 5, label: "Pure sequence", tie: [high] };
  if (straight) return { category: 4, label: "Sequence", tie: [high] };
  if (flush) return { category: 3, label: "Colour", tie: ranks };
  const pairRank = ranks[0] === ranks[1] ? ranks[0] : ranks[1] === ranks[2] ? ranks[1] : null;
  if (pairRank !== null) {
    const kicker = ranks[0] === ranks[1] ? ranks[2] : ranks[0];
    return { category: 2, label: "Pair", tie: [pairRank, kicker] };
  }
  return { category: 1, label: "High card", tie: ranks };
}

function compareTeenPatti(a, b) {
  if (a.category !== b.category) return a.category - b.category;
  const length = Math.max(a.tie.length, b.tie.length);
  for (let index = 0; index < length; index += 1) {
    const left = a.tie[index] || 0;
    const right = b.tie[index] || 0;
    if (left !== right) return left - right;
  }
  return 0;
}

export { WHEEL_SEGMENTS, SLOT_SYMBOLS, PLINKO_TABLES };
