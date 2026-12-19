const SUITS = ["♠", "♥", "♦", "♣"];

export function shuffleDeck(values, rng) {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function makeShoe(decks = 8, rng) {
  const cards = [];
  for (let deck = 0; deck < decks; deck += 1) {
    for (let rank = 2; rank <= 14; rank += 1) {
      for (const suit of SUITS) cards.push({ rank, suit });
    }
  }
  return shuffleDeck(cards, rng);
}

export function evaluateFive(cards) {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const counts = ranks.reduce((acc, rank) => ({ ...acc, [rank]: (acc[rank] || 0) + 1 }), {});
  const groups = Object.entries(counts)
    .map(([rank, count]) => [Number(rank), count])
    .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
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
  if (groups[0][1] === 3) return { score: [3, groups[0][0], ...groups.slice(1).map((group) => group[0])], label: "Three of a kind" };
  if (groups[0][1] === 2 && groups[1][1] === 2) return { score: [2, groups[0][0], groups[1][0], groups[2][0]], label: "Two pair" };
  if (groups[0][1] === 2) return { score: [1, groups[0][0], ...groups.slice(1).map((group) => group[0])], label: "Pair" };
  return { score: [0, ...ranks], label: "High card" };
}

export function compareScores(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return 1;
    if ((a[i] || 0) < (b[i] || 0)) return -1;
  }
  return 0;
}

export function bestSeven(cards) {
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
