/**
 * Raw engine definitions for all 19X Originals.
 *
 * `scripts/calibrate-games.mjs` simulates these definitions, calibrates slot
 * paytables and virtual-sports odds to their target RTP, and writes the
 * resolved rules to `shared/game-rules.json`. The backend executes those
 * rules; the frontend renders its betting controls from the same payload.
 */

// ---------------------------------------------------------------------------
// Payline patterns (row index per reel, top = 0)
// ---------------------------------------------------------------------------
const LINES_3x3_5 = [
  [1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]
];
const LINES_4x3_12 = [
  [1, 1, 1, 1], [0, 0, 0, 0], [2, 2, 2, 2], [0, 1, 2, 1],
  [2, 1, 0, 1], [0, 0, 1, 0], [2, 2, 1, 2], [1, 0, 0, 1],
  [1, 2, 2, 1], [0, 1, 1, 2], [2, 1, 1, 0], [1, 0, 2, 1]
];
const LINES_5x3_10 = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2], [0, 0, 1, 0, 0], [2, 2, 1, 2, 2], [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1], [0, 1, 1, 1, 0]
];
const LINES_5x3_15 = [
  ...LINES_5x3_10,
  [0, 0, 1, 1, 1], [2, 2, 1, 1, 1], [1, 1, 0, 0, 1], [1, 1, 2, 2, 1], [0, 1, 0, 1, 0]
];
const LINES_5x3_20 = [
  ...LINES_5x3_15,
  [2, 1, 2, 1, 2], [0, 1, 2, 1, 2], [2, 1, 0, 1, 0], [1, 0, 1, 0, 1], [1, 2, 1, 2, 1]
];
const LINES_5x3_25 = [
  ...LINES_5x3_20,
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [1, 1, 1, 0, 1]
];

// Symbol helper: pays are relative multipliers for 3 / 4 / 5 of a kind.
// `p3` is required; `p4`/`p5` are used when the reel count allows them.
const S = (key, label, glyph, weight, p3, p4, p5, tone, extra = {}) => ({
  key, label, glyph, weight, p3, p4, p5, tone, ...extra
});
const WILD = (key, label, glyph, weight, p3, p4, p5, tone) => S(key, label, glyph, weight, p3, p4, p5, tone, { wild: true });
const SCATTER = (key, label, glyph, weight, tone) => S(key, label, glyph, weight, 0, 0, 0, tone, { scatter: true });

function slot(def) {
  const { name, reels, lines, symbols, feature, rtp, volatility, tagline } = def;
  const builtSymbols = symbols.map((symbol) => ({
    key: symbol.key,
    label: symbol.label,
    glyph: symbol.glyph,
    weight: symbol.weight,
    tone: symbol.tone,
    wild: !!symbol.wild,
    scatter: !!symbol.scatter,
    pays: symbol.scatter
      ? []
      : (reels === 3 ? [symbol.p3] : reels === 4 ? [symbol.p3, symbol.p4] : [symbol.p3, symbol.p4, symbol.p5])
  }));
  return {
    engine: "slot",
    targetRtp: rtp,
    meta: { volatility, tagline },
    raw: {
      name,
      reels,
      rows: 3,
      lines,
      symbols: builtSymbols,
      wild: builtSymbols.find((symbol) => symbol.wild)?.key || null,
      scatter: builtSymbols.find((symbol) => symbol.scatter)?.key || null,
      freeSpins: feature || null
    }
  };
}

// ---------------------------------------------------------------------------
// Slots (18 distinct reel strips, paylines and bonus features)
// ---------------------------------------------------------------------------
const slotDefinitions = {
  "nova-fruits": slot({
    name: "Nova Fruits", reels: 3, lines: LINES_3x3_5, rtp: 96.0, volatility: "Medium",
    tagline: "Classic fruit energy with five paylines and a Nova Star wild.",
    symbols: [
      S("cherry", "Cherry", "Cherry", 24, 0.8, 0, 0, "red"),
      S("lemon", "Lemon", "Citrus", 22, 0.6, 0, 0, "gold"),
      S("bell", "Bell", "Bell", 18, 1.5, 0, 0, "orange"),
      S("diamond", "Diamond", "Gem", 14, 3, 0, 0, "teal"),
      S("crown", "Crown", "Crown", 10, 5, 0, 0, "gold"),
      S("seven", "Lucky 7", "seven", 6, 10, 0, 0, "red"),
      WILD("star", "Nova Star", "Star", 2, 25, 0, 0, "gold")
    ]
  }),
  "neon-fortune": slot({
    name: "Neon Fortune", reels: 5, lines: LINES_5x3_10, rtp: 95.9, volatility: "High",
    tagline: "A neon-lit five-reel city with ten paylines and eight free spins.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("seven", "Neon 7", "seven", 5, 4, 20, 80, "pink"),
      S("gem", "Cyan Gem", "Gem", 12, 1.5, 8, 30, "teal"),
      S("heart", "Pink Heart", "Heart", 14, 1, 5, 20, "pink"),
      S("music", "Club Beat", "Music", 18, 0.6, 3, 12, "purple"),
      S("bolt", "Volt", "Zap", 18, 0.4, 2, 8, "gold"),
      S("coin", "Neon Coin", "Coins", 16, 0.3, 1.5, 6, "blue"),
      SCATTER("bonus", "Bonus Spin", "Sparkles", 4, "purple"),
      WILD("wild", "Neon Wild", "Star", 3, 5, 25, 100, "teal")
    ]
  }),
  "starlight-lines": slot({
    name: "Starlight Lines", reels: 5, lines: LINES_5x3_25, rtp: 96.1, volatility: "Medium",
    tagline: "Twenty-five paylines across a starlit five-reel sky.",
    feature: { trigger: 3, spins: 10, multiplier: 2 },
    symbols: [
      S("sun", "Star Core", "Sun", 5, 3, 14, 60, "gold"),
      S("moon", "Crescent Moon", "Moon", 12, 1.2, 6, 24, "blue"),
      S("rocket", "Comet", "Rocket", 14, 0.8, 4, 16, "red"),
      S("gem", "Nebula Gem", "Gem", 16, 0.5, 2.5, 10, "purple"),
      S("sparkles", "Stardust", "Sparkles", 18, 0.3, 1.5, 6, "teal"),
      S("coin", "Orbit Coin", "Coins", 18, 0.2, 1, 4, "gold"),
      SCATTER("bonus", "Galaxy Bonus", "Eye", 4, "purple"),
      WILD("wild", "Shooting Star", "Star", 3, 4, 20, 90, "gold")
    ]
  }),
  "golden-nova": slot({
    name: "Golden Nova", reels: 5, lines: LINES_5x3_15, rtp: 95.8, volatility: "High",
    tagline: "Fifteen gilded paylines, a blazing wild and eight bonus spins.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("sun", "Golden Sun", "Sun", 4, 6, 30, 120, "gold"),
      S("banknote", "Gold Bar", "Banknote", 8, 2.5, 12, 50, "gold"),
      S("crown", "Royal Crown", "Crown", 12, 1.2, 6, 24, "orange"),
      S("gem", "Nova Gem", "Gem", 16, 0.6, 3, 12, "red"),
      S("bell", "Gold Bell", "Bell", 16, 0.5, 2.5, 10, "gold"),
      S("coin", "Nova Coin", "Coins", 20, 0.3, 1.5, 6, "gold"),
      SCATTER("bonus", "Nova Star", "Sparkles", 4, "orange"),
      WILD("wild", "Flaming Crown", "Flame", 3, 5, 25, 100, "red")
    ]
  }),
  "mystic-temple": slot({
    name: "Mystic Temple", reels: 5, lines: LINES_5x3_20, rtp: 96.3, volatility: "Medium",
    tagline: "Twenty temple paylines, firefly scatters and a spirit wild.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("eye", "Temple Eye", "Eye", 6, 4, 18, 75, "teal"),
      S("mask", "Golden Idol", "VenetianMask", 10, 2, 10, 40, "gold"),
      S("sparkles", "Firefly", "Sparkles", 14, 1, 5, 20, "lime"),
      S("scroll", "Ancient Scroll", "ScrollText", 16, 0.7, 3.5, 14, "orange"),
      S("leaf", "Jade Leaf", "Leaf", 18, 0.4, 2, 8, "green"),
      S("shield", "Stone Shield", "Shield", 18, 0.3, 1.5, 6, "silver"),
      SCATTER("bonus", "Torch", "Flame", 4, "orange"),
      WILD("wild", "Temple Spirit", "Ghost", 3, 5, 25, 100, "teal")
    ]
  }),
  "sakura-fortune": slot({
    name: "Sakura Fortune", reels: 4, lines: LINES_4x3_12, rtp: 96.0, volatility: "Medium",
    tagline: "Twelve blossom-lined paylines on four reels with ten free spins.",
    feature: { trigger: 3, spins: 10, multiplier: 2 },
    symbols: [
      S("sakura", "Sakura Bloom", "Flower2", 6, 5, 25, 0, "pink"),
      S("koi", "Koi", "Fish", 12, 2, 12, 0, "orange"),
      S("fan", "Fortune Fan", "Feather", 14, 1.2, 7, 0, "purple"),
      S("temple", "Shrine", "Landmark", 16, 0.7, 4, 0, "red"),
      S("tea", "Tea Cup", "Coffee", 18, 0.4, 2, 0, "green"),
      S("bell", "Wind Bell", "Bell", 18, 0.3, 1.5, 0, "gold"),
      SCATTER("bonus", "Blossom", "Leaf", 4, "pink"),
      WILD("wild", "Gold Fan", "Sparkles", 3, 5, 30, 0, "gold")
    ]
  }),
  "cyber-heist": slot({
    name: "Cyber Heist", reels: 5, lines: LINES_5x3_20, rtp: 95.7, volatility: "High",
    tagline: "Crack twenty encrypted lines and trigger the alarm free spins.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("eye", "Cyber Eye", "Eye", 5, 5, 22, 90, "teal"),
      S("chip", "Data Chip", "Hexagon", 10, 2, 10, 40, "blue"),
      S("key", "Laser Key", "KeyRound", 14, 1, 5, 20, "lime"),
      S("coin", "Credit Chip", "Coins", 16, 0.6, 3, 12, "gold"),
      S("drone", "Drone", "Rocket", 18, 0.4, 2, 8, "pink"),
      S("shield", "Firewall", "Shield", 18, 0.3, 1.5, 6, "silver"),
      SCATTER("bonus", "Alarm", "Zap", 4, "red"),
      WILD("wild", "Hacker Mask", "VenetianMask", 3, 5, 25, 110, "teal")
    ]
  }),
  "dragons-vault": slot({
    name: "Dragon's Vault", reels: 5, lines: LINES_5x3_15, rtp: 96.2, volatility: "High",
    tagline: "Fifteen dragon paylines with a 3x multiplier across six free spins.",
    feature: { trigger: 3, spins: 6, multiplier: 3 },
    symbols: [
      S("eye", "Dragon Eye", "Eye", 6, 4, 20, 80, "red"),
      S("coin", "Gold Hoard", "Coins", 10, 2, 10, 40, "gold"),
      S("gem", "Ruby", "Gem", 12, 1.4, 7, 28, "red"),
      S("flame", "Flame", "Flame", 16, 0.8, 4, 16, "orange"),
      S("shield", "Dragon Scale", "Shield", 16, 0.5, 2.5, 10, "green"),
      S("crown", "Crown", "Crown", 10, 2, 10, 40, "gold"),
      SCATTER("bonus", "Skull", "Skull", 4, "silver"),
      WILD("wild", "Dragon", "Bird", 3, 5, 25, 110, "red")
    ]
  }),
  "frost-queen": slot({
    name: "Frost Queen", reels: 5, lines: LINES_5x3_20, rtp: 96.4, volatility: "Medium",
    tagline: "Twenty icy lines and eight frozen free spins at 2x.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("scepter", "Ice Scepter", "Wand2", 6, 5, 22, 90, "blue"),
      S("snowflake", "Snowflake", "Snowflake", 10, 2.2, 11, 45, "teal"),
      S("gem", "Frozen Gem", "Gem", 14, 1.2, 6, 25, "purple"),
      S("feather", "Ice Feather", "Feather", 16, 0.7, 3.5, 14, "silver"),
      S("bell", "Frost Bell", "Bell", 16, 0.5, 2.5, 10, "blue"),
      S("drops", "Ice Shard", "Droplets", 18, 0.3, 1.5, 6, "teal"),
      SCATTER("bonus", "Frozen Moon", "Moon", 4, "blue"),
      WILD("wild", "Frost Queen", "Sparkles", 3, 5, 25, 100, "teal")
    ]
  }),
  "cairo-nights": slot({
    name: "Cairo Nights", reels: 5, lines: LINES_5x3_10, rtp: 95.8, volatility: "Medium",
    tagline: "Ten desert paylines with a Genie wild and five bonus spins.",
    feature: { trigger: 3, spins: 5, multiplier: 2 },
    symbols: [
      S("sun", "Desert Sun", "Sun", 6, 4, 18, 70, "orange"),
      S("pyramid", "Pyramid", "Landmark", 10, 2, 10, 40, "gold"),
      S("scarab", "Scarab", "Bug", 14, 1, 5, 20, "teal"),
      S("coin", "Gold Coin", "Coins", 16, 0.6, 3, 12, "gold"),
      S("scroll", "Papyrus", "ScrollText", 18, 0.4, 2, 8, "orange"),
      S("moon", "Desert Moon", "Moon", 16, 0.5, 2.5, 10, "blue"),
      SCATTER("bonus", "Lotus", "Flower2", 4, "pink"),
      WILD("wild", "Genie", "Sparkles", 3, 5, 25, 100, "gold")
    ]
  }),
  "jungle-spirit": slot({
    name: "Jungle Spirit", reels: 4, lines: LINES_4x3_12, rtp: 96.1, volatility: "Medium",
    tagline: "Twelve canopy paylines with a spirit wild and seven free spins.",
    feature: { trigger: 3, spins: 7, multiplier: 2 },
    symbols: [
      S("cat", "Panther", "Cat", 8, 3, 18, 0, "gold"),
      S("bird", "Parrot", "Bird", 12, 2, 10, 0, "red"),
      S("leaf", "Jungle Leaf", "Leaf", 14, 1.2, 6, 0, "green"),
      S("flower", "Rare Flower", "Flower2", 14, 1, 5, 0, "pink"),
      S("tree", "Palm Tree", "TreePalm", 16, 0.7, 4, 0, "green"),
      S("paw", "Paw Print", "PawPrint", 16, 0.5, 2.5, 0, "orange"),
      SCATTER("bonus", "Spirit Mask", "VenetianMask", 4, "teal"),
      WILD("wild", "Jungle Spirit", "Sparkles", 3, 5, 30, 0, "lime")
    ]
  }),
  "aztec-eclipse": slot({
    name: "Aztec Eclipse", reels: 5, lines: LINES_5x3_25, rtp: 96.2, volatility: "High",
    tagline: "Twenty-five eclipse paylines and six 2x free spins.",
    feature: { trigger: 3, spins: 6, multiplier: 2 },
    symbols: [
      S("sun", "Sun Stone", "Sun", 5, 5, 25, 100, "gold"),
      S("moon", "Eclipse", "Moon", 8, 2.5, 12, 50, "purple"),
      S("cat", "Jaguar", "Cat", 12, 1.5, 8, 30, "orange"),
      S("temple", "Idol", "Landmark", 14, 1, 5, 20, "gold"),
      S("mask", "Gold Mask", "VenetianMask", 16, 0.6, 3, 12, "teal"),
      S("gem", "Jade", "Gem", 16, 0.4, 2, 8, "green"),
      SCATTER("bonus", "Eclipse Disc", "CircleDot", 4, "gold"),
      WILD("wild", "Quetzal", "Bird", 3, 6, 30, 120, "green")
    ]
  }),
  "neon-reels": slot({
    name: "Neon Reels", reels: 3, lines: LINES_3x3_5, rtp: 96.0, volatility: "Low",
    tagline: "A fast three-reel, five-line hit with frequent neon payouts.",
    symbols: [
      S("star", "Neon Star", "Star", 6, 6, 0, 0, "pink"),
      S("seven", "Neon 7", "seven", 8, 4, 0, 0, "teal"),
      S("gem", "Neon Gem", "Gem", 14, 2, 0, 0, "purple"),
      S("bell", "Neon Bell", "Bell", 18, 1.2, 0, 0, "gold"),
      S("cherry", "Neon Cherry", "Cherry", 22, 0.8, 0, 0, "red"),
      S("lemon", "Neon Lemon", "Citrus", 24, 0.6, 0, 0, "lime"),
      WILD("wild", "Wild Cube", "Hexagon", 3, 18, 0, 0, "teal")
    ]
  }),
  "gilded-crown": slot({
    name: "Gilded Crown", reels: 5, lines: LINES_5x3_15, rtp: 96.3, volatility: "Medium",
    tagline: "Fifteen royal lines, a gilded joker and ten free spins.",
    feature: { trigger: 3, spins: 10, multiplier: 2 },
    symbols: [
      S("crown", "Royal Crown", "Crown", 6, 5, 25, 100, "gold"),
      S("scepter", "Gold Scepter", "Wand2", 10, 2.4, 12, 50, "gold"),
      S("gem", "Ruby Ring", "Gem", 12, 1.6, 8, 32, "red"),
      S("trophy", "Golden Goblet", "Trophy", 14, 1, 5, 20, "gold"),
      S("bell", "Royal Bell", "Bell", 16, 0.6, 3, 12, "orange"),
      S("coin", "Gold Coin", "Coins", 18, 0.4, 2, 8, "gold"),
      SCATTER("bonus", "Gilded Rose", "Flower2", 4, "red"),
      WILD("wild", "Gilded Joker", "Sparkles", 3, 5, 25, 110, "gold")
    ]
  }),
  "titans-gate": slot({
    name: "Titan's Gate", reels: 5, lines: LINES_5x3_20, rtp: 95.6, volatility: "High",
    tagline: "Twenty titan paylines and eight free spins at a 3x multiplier.",
    feature: { trigger: 3, spins: 8, multiplier: 3 },
    symbols: [
      S("eye", "Titan Eye", "Eye", 5, 6, 30, 120, "teal"),
      S("bolt", "Thunder", "Zap", 10, 2.4, 12, 50, "gold"),
      S("sword", "Storm Sword", "Sword", 12, 1.5, 8, 30, "silver"),
      S("shield", "Colossus Shield", "Shield", 14, 1, 5, 20, "blue"),
      S("crown", "Marble Crown", "Crown", 16, 0.6, 3, 12, "silver"),
      S("coin", "Ancient Coin", "Coins", 16, 0.4, 2, 8, "gold"),
      SCATTER("bonus", "Gate Rune", "Hexagon", 4, "teal"),
      WILD("wild", "Titan's Wrath", "Flame", 3, 6, 30, 130, "red")
    ]
  }),
  "lucky-lanterns": slot({
    name: "Lucky Lanterns", reels: 4, lines: LINES_4x3_12, rtp: 96.2, volatility: "Medium",
    tagline: "Twelve festival paylines with six 2x lantern free spins.",
    feature: { trigger: 3, spins: 6, multiplier: 2 },
    symbols: [
      S("lantern", "Red Lantern", "Lamp", 6, 4, 24, 0, "red"),
      S("sun", "Gold Lantern", "Sun", 10, 2, 12, 0, "gold"),
      S("bomb", "Firecracker", "Bomb", 14, 1.2, 7, 0, "orange"),
      S("heart", "Luck Knot", "Heart", 16, 0.8, 4, 0, "red"),
      S("coin", "Jade Coin", "Coins", 18, 0.5, 2.5, 0, "green"),
      S("flower", "Blossom", "Flower2", 16, 0.6, 3, 0, "pink"),
      SCATTER("bonus", "Festival Drum", "Music", 4, "red"),
      WILD("wild", "Lucky Dragon", "Flame", 3, 5, 30, 0, "gold")
    ]
  }),
  "crystal-cavern": slot({
    name: "Crystal Cavern", reels: 5, lines: LINES_5x3_10, rtp: 96.3, volatility: "Medium",
    tagline: "Ten glowing paylines and five crystal free spins.",
    feature: { trigger: 3, spins: 5, multiplier: 2 },
    symbols: [
      S("crown", "Crystal Crown", "Crown", 5, 5, 25, 100, "teal"),
      S("gem", "Amethyst", "Gem", 12, 1.8, 9, 36, "purple"),
      S("shell", "Cave Pearl", "Shell", 14, 1.2, 6, 24, "silver"),
      S("shard", "Crystal Shard", "Hexagon", 16, 0.8, 4, 16, "blue"),
      S("sparkles", "Glowworm", "Sparkles", 18, 0.5, 2.5, 10, "lime"),
      S("hammer", "Miner's Pick", "Hammer", 18, 0.3, 1.5, 6, "orange"),
      SCATTER("bonus", "Cave Diamond", "Diamond", 4, "teal"),
      WILD("wild", "Crystal Heart", "Heart", 3, 5, 25, 100, "teal")
    ]
  }),
  "phoenix-fire": slot({
    name: "Phoenix Fire", reels: 5, lines: LINES_5x3_20, rtp: 95.9, volatility: "High",
    tagline: "Twenty fiery paylines, a phoenix wild and eight 2x free spins.",
    feature: { trigger: 3, spins: 8, multiplier: 2 },
    symbols: [
      S("egg", "Phoenix Egg", "Egg", 8, 3, 15, 60, "orange"),
      S("feather", "Flame Feather", "Feather", 12, 1.8, 9, 36, "red"),
      S("gem", "Ember Gem", "Gem", 14, 1.2, 6, 24, "orange"),
      S("crown", "Fire Crown", "Crown", 12, 2, 10, 40, "gold"),
      S("flame", "Flame", "Flame", 16, 0.8, 4, 16, "red"),
      S("coin", "Ash Coin", "Coins", 18, 0.5, 2.5, 10, "silver"),
      SCATTER("bonus", "Sun Emblem", "Sun", 4, "gold"),
      WILD("wild", "Phoenix", "Bird", 3, 6, 30, 130, "red")
    ]
  })
};

// ---------------------------------------------------------------------------
// Virtual sports
// ---------------------------------------------------------------------------
const race = ({ sport, eventName, tagline, volatility, runners }) => ({
  engine: "virtual",
  meta: { volatility, tagline },
  raw: {
    kind: "race",
    sport,
    eventName,
    runners: runners.map(([name, odds], index) => ({ id: index, name, odds }))
  }
});

const match = ({ sport, tagline, volatility, fixtures }) => ({
  engine: "virtual",
  meta: { volatility, tagline },
  raw: {
    kind: "match",
    sport,
    markets: sport === "football" ? ["home", "draw", "away"] : ["home", "away"],
    fixtures
  }
});

const virtualDefinitions = {
  "velocity-derby": race({
    sport: "horse racing", eventName: "Velocity Derby", volatility: "Medium",
    tagline: "Six runners. One finish line. Pick your champion.",
    runners: [["Nova Bolt", 2.5], ["Atlas Wind", 4], ["Kestrel", 6], ["Orion Dash", 9], ["Vega Storm", 14], ["Comet Trail", 25]]
  }),
  "speed-derby": race({
    sport: "speedway", eventName: "Speed Derby", volatility: "High",
    tagline: "Eight lanes. One electric finish.",
    runners: [["Nova Bolt", 3.2], ["Atlas Wind", 4.6], ["Kestrel", 6.2], ["Orion Dash", 8.2], ["Vega Storm", 11], ["Comet Trail", 15.5], ["Lyra Swift", 21], ["Nyx Runner", 32]]
  }),
  "greyhound-sprint": race({
    sport: "greyhound racing", eventName: "Greyhound Sprint", volatility: "High",
    tagline: "Six hounds. One short dash.",
    runners: [["Rapid Ember", 2.5], ["Silver Arrow", 4], ["Night Comet", 6], ["Copper Belle", 9], ["Storm Chaser", 14], ["Blue Rocket", 25]]
  }),
  "virtual-football": match({
    sport: "football", volatility: "Medium",
    tagline: "Three virtual fixtures with home, draw and away markets.",
    fixtures: [
      { id: "vf1", league: "Virtual Premier", kickoff: "Matchday 12", home: { name: "Northbridge FC", strength: 1.30 }, away: { name: "Real Valera", strength: 1.14 } },
      { id: "vf2", league: "Virtual Premier", kickoff: "Matchday 12", home: { name: "Harbour City", strength: 1.18 }, away: { name: "Atlas United", strength: 1.00 } },
      { id: "vf3", league: "Virtual Premier", kickoff: "Matchday 12", home: { name: "Kingsport United", strength: 1.06 }, away: { name: "Westgate Athletic", strength: 0.94 } }
    ]
  }),
  "virtual-basketball": match({
    sport: "basketball", volatility: "Medium",
    tagline: "Three virtual courts. Back a winner and watch the points stack up.",
    fixtures: [
      { id: "vb1", league: "Virtual Hoops", kickoff: "Game 7", home: { name: "Coastal Hawks", strength: 1.16 }, away: { name: "Metro Kings", strength: 1.04 } },
      { id: "vb2", league: "Virtual Hoops", kickoff: "Game 7", home: { name: "Desert Suns", strength: 1.10 }, away: { name: "Northern Giants", strength: 0.98 } },
      { id: "vb3", league: "Virtual Hoops", kickoff: "Game 7", home: { name: "Capital Storm", strength: 1.04 }, away: { name: "Lake City Five", strength: 0.96 } }
    ]
  }),
  "virtual-tennis": match({
    sport: "tennis", volatility: "Medium",
    tagline: "Three best-of-three virtual ties. Back a player to win.",
    fixtures: [
      { id: "vt1", league: "Virtual Open", kickoff: "Quarter-final", home: { name: "A. Petrov", strength: 1.28 }, away: { name: "M. Silva", strength: 1.00 } },
      { id: "vt2", league: "Virtual Open", kickoff: "Quarter-final", home: { name: "K. Tanaka", strength: 1.14 }, away: { name: "L. Moreau", strength: 0.96 } },
      { id: "vt3", league: "Virtual Open", kickoff: "Quarter-final", home: { name: "R. Okafor", strength: 1.08 }, away: { name: "S. Novak", strength: 0.98 } }
    ]
  })
};

// ---------------------------------------------------------------------------
// RNG table games and wheel games
// ---------------------------------------------------------------------------
const RED_NUMBERS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const RED_SET = new Set(RED_NUMBERS);

const SICBO_TOTAL_COUNTS = { 4: 3, 5: 6, 6: 10, 7: 15, 8: 21, 9: 25, 10: 27, 11: 27, 12: 25, 13: 21, 14: 15, 15: 10, 16: 6, 17: 3 };
const SICBO_TARGET = 0.965;
const sicboTotalPayout = (total) => Math.round((SICBO_TARGET * 216 / SICBO_TOTAL_COUNTS[total]) * 100) / 100;
const SICBO_BETS = [
  { id: "big", label: "Big 11-17", payout: 2, group: "even" },
  { id: "small", label: "Small 4-10", payout: 2, group: "even" },
  { id: "odd", label: "Odd", payout: 2, group: "even" },
  { id: "even", label: "Even", payout: 2, group: "even" },
  { id: "any_triple", label: "Any Triple", payout: Math.round((0.965 * 36) * 100) / 100, group: "triple" },
  ...Object.keys(SICBO_TOTAL_COUNTS).map((total) => ({ id: `total_${total}`, label: `Total ${total}`, payout: sicboTotalPayout(Number(total)), group: "total" })),
  ...[1, 2, 3, 4, 5, 6].map((number) => ({ id: `triple_${number}`, label: `Triple ${number}`, payout: Math.round((0.965 * 216) * 100) / 100, group: "triple" })),
  ...[1, 2, 3, 4, 5, 6].map((number) => ({ id: `single_${number}`, label: `Single ${number}`, payout: Math.round((SICBO_TARGET * 216 / 91) * 100) / 100, group: "single" }))
];

const DREAM_WHEEL_SEGMENTS = [
  0, 1.5, 0, 1.2, 0, 0, 2, 0, 0, 1.2, 0, 3, 0, 0, 1.5, 0, 0, 10, 0, 1.2, 0, 0, 1.5, 0
];
const ASTRA_WHEEL_SEGMENTS = [
  0, 1.5, 0, 1.2, 2, 0, 1.5, 0, 1.2, 3, 0, 1.5, 1.2, 0, 0, 0, 1.5, 0, 1.2, 5, 0, 1.5, 1.2, 0
];

const tableDefinitions = {
  "wheel-of-astra": {
    engine: "wheel",
    meta: { volatility: "High", tagline: "One spin. Twenty-four sectors. Endless possibility." },
    raw: { kind: "wheel", segments: ASTRA_WHEEL_SEGMENTS }
  },
  "dream-wheel-live": {
    engine: "wheel",
    meta: { volatility: "High", tagline: "A game-show wheel with a 10x top segment and 24 pockets." },
    raw: { kind: "wheel", segments: DREAM_WHEEL_SEGMENTS }
  },
  "astra-roulette-live": {
    engine: "roulette",
    meta: { volatility: "Low", tagline: "A single-zero European wheel with inside and outside bets." },
    raw: {
      kind: "roulette",
      reds: RED_NUMBERS,
      payouts: { red: 2, black: 2, odd: 2, even: 2, low: 2, high: 2, dozen: 3, column: 3, straight: 36 }
    }
  },
  "sicbo-nova": {
    engine: "sicbo",
    meta: { volatility: "Medium", tagline: "Three dice, eighteen total bets and calibrated triple payouts." },
    raw: { kind: "sicbo", bets: SICBO_BETS }
  },
  "baccarat-royale": {
    engine: "baccarat",
    meta: { volatility: "Low", tagline: "Classic eight-deck baccarat with player, banker, tie and pair side bets." },
    raw: { kind: "baccarat", decks: 8, bets: { player: 2, banker: 1.95, tie: 9, playerPair: 12, bankerPair: 12 } }
  },
  "speed-baccarat": {
    engine: "baccarat",
    meta: { volatility: "Low", tagline: "A faster eight-deck baccarat table with pair side bets." },
    raw: { kind: "baccarat", decks: 8, bets: { player: 2, banker: 1.95, tie: 9, playerPair: 12, bankerPair: 12 } }
  },
  "holdem-prime": {
    engine: "holdem",
    meta: { volatility: "Medium", tagline: "Player versus dealer Texas Hold'em with a shared five-card board." },
    raw: { kind: "holdem", antePayout: 1.95 }
  }
};

// ---------------------------------------------------------------------------
// Instant games
// ---------------------------------------------------------------------------
const instantDefinitions = {
  "keno-blitz": {
    engine: "keno",
    meta: { volatility: "Medium", tagline: "Pick three of ten. Three balls are drawn. Match to win." },
    raw: { kind: "keno", pickCount: 3, drawCount: 3, pool: 10, payouts: { 3: 25, 2: 2.5, 1: 0.6 } }
  },
  "limbo-velocity": {
    engine: "limbo",
    meta: { volatility: "High", tagline: "Set a target multiplier up to 100x and beat the draw." },
    raw: { kind: "limbo", minTarget: 1.2, maxTarget: 100, houseEdge: 0.99 }
  },
  "tower-climb": {
    engine: "tower",
    meta: { volatility: "Medium", tagline: "Choose how many floors to climb. One risk multiplier for the whole climb." },
    raw: { kind: "tower", floors: 5, survivalPerFloor: 0.72, houseEdge: 0.97 }
  },
  "scratch-nova": {
    engine: "scratch", targetRtp: 95.5,
    meta: { volatility: "Low", tagline: "Scratch a nine-cell card and reveal a constellation of matching stars." },
    raw: {
      kind: "scratch",
      cells: 9,
      minimumMatches: 3,
      symbols: [
        { key: "star", label: "Nova Star", glyph: "Star", weight: 4, tone: "gold", payout: 20 },
        { key: "seven", label: "Lucky 7", glyph: "seven", weight: 7, tone: "red", payout: 5 },
        { key: "gem", label: "Nova Gem", glyph: "Gem", weight: 13, tone: "teal", payout: 1 },
        { key: "cherry", label: "Cherry", glyph: "Cherry", weight: 22, tone: "red", payout: 0 },
        { key: "lemon", label: "Lemon", glyph: "Citrus", weight: 24, tone: "gold", payout: 0 },
        { key: "bell", label: "Bell", glyph: "Bell", weight: 30, tone: "orange", payout: 0 }
      ]
    }
  },
  "scratch-gold": {
    engine: "scratch", targetRtp: 95.2,
    meta: { volatility: "Medium", tagline: "Scratch for gold bars and crowns in a nine-cell vault card." },
    raw: {
      kind: "scratch",
      cells: 9,
      minimumMatches: 3,
      symbols: [
        { key: "goldbar", label: "Gold Bar", glyph: "Banknote", weight: 3, tone: "gold", payout: 50 },
        { key: "crown", label: "Crown", glyph: "Crown", weight: 7, tone: "orange", payout: 10 },
        { key: "coin", label: "Gold Coin", glyph: "Coins", weight: 12, tone: "gold", payout: 2 },
        { key: "gem", label: "Ruby", glyph: "Gem", weight: 18, tone: "red", payout: 0 },
        { key: "scroll", label: "Scroll", glyph: "ScrollText", weight: 28, tone: "orange", payout: 0 },
        { key: "shield", label: "Shield", glyph: "Shield", weight: 32, tone: "silver", payout: 0 }
      ]
    }
  },
  "scratch-lucky": {
    engine: "scratch", targetRtp: 95.8,
    meta: { volatility: "Low", tagline: "A lucky nine-cell scratch card with clovers, stars and coins." },
    raw: {
      kind: "scratch",
      cells: 9,
      minimumMatches: 3,
      symbols: [
        { key: "clover", label: "Four-Leaf Clover", glyph: "Clover", weight: 4, tone: "green", payout: 25 },
        { key: "star", label: "Lucky Star", glyph: "Star", weight: 8, tone: "pink", payout: 6 },
        { key: "coin", label: "Lucky Coin", glyph: "Coins", weight: 14, tone: "gold", payout: 2 },
        { key: "flower", label: "Blossom", glyph: "Flower2", weight: 18, tone: "pink", payout: 0 },
        { key: "feather", label: "Feather", glyph: "Feather", weight: 26, tone: "teal", payout: 0 },
        { key: "bell", label: "Bell", glyph: "Bell", weight: 30, tone: "gold", payout: 0 }
      ]
    }
  }
};

// ---------------------------------------------------------------------------
// Bingo
// ---------------------------------------------------------------------------
const bingoDefinitions = {
  "bingo-bonanza": {
    engine: "bingo", targetRtp: 96.5,
    meta: { volatility: "Medium", tagline: "Three by three. Twelve calls. One quick bingo hit." },
    raw: {
      kind: "bingo", cols: 3, rows: 3, pool: 30, draw: 12,
      payouts: { lines1: 1.5, lines2: 4, lines3plus: 4, fullHouse: 5000 }
    }
  },
  "bingo-neon": {
    engine: "bingo", targetRtp: 96.2,
    meta: { volatility: "Medium", tagline: "A bigger neon card: four by four with twenty calls and ten win lines." },
    raw: {
      kind: "bingo", cols: 4, rows: 4, pool: 40, draw: 20,
      payouts: { lines1: 1.2, lines2: 2.5, lines3plus: 6, fullHouse: 2500 }
    }
  }
};

// ---------------------------------------------------------------------------
// TV games, Toto, Lotto
// ---------------------------------------------------------------------------
const tvDefinitions = {
  "tv-wheelbet": {
    engine: "wheelbet",
    meta: { volatility: "Low", tagline: "Call a colour or an exact number on the 37-pocket TV wheel." },
    raw: {
      kind: "wheelbet", reds: RED_NUMBERS,
      payouts: { red: 2, black: 2, green: 36, straight: 36 }
    }
  },
  "war-of-elements": {
    engine: "elements",
    meta: { volatility: "High", tagline: "Fire, water, earth or air. Choose your force and face the draw." },
    raw: {
      kind: "elements",
      elements: [
        { key: "fire", label: "Fire", glyph: "Flame", tone: "fire", payout: 1.8 },
        { key: "water", label: "Water", glyph: "Droplets", tone: "water", payout: 3.5 },
        { key: "earth", label: "Earth", glyph: "Mountain", tone: "earth", payout: 7 },
        { key: "air", label: "Air", glyph: "Wind", tone: "air", payout: 25 }
      ]
    }
  }
};

const TOTO_FIXTURES = [
  ["Northbridge FC", "Real Valera", "Virtual Premier"],
  ["Harbour City", "Atlas United", "Virtual Premier"],
  ["Kingsport United", "Westgate Athletic", "Virtual Premier"],
  ["Silverpark Rovers", "Eastbridge Town", "Virtual Championship"],
  ["Northgate City", "Riverton Athletic", "Virtual Championship"],
  ["Redwood United", "Lakeview FC", "Virtual Championship"],
  ["Ironvale FC", "Crestwood City", "Virtual National"],
  ["Stonebridge Town", "Oakfield United", "Virtual National"],
  ["Westhaven FC", "Millbrook Rovers", "Virtual National"],
  ["Aurora FC", "Meridian City", "Virtual Continental"],
  ["Solaris United", "Zenith Athletic", "Virtual Continental"],
  ["Cascade FC", "Redrock Town", "Virtual Cup"],
  ["Verona Heights", "Bellmonte FC", "Virtual Cup"],
  ["Highfield Rovers", "Greenbay City", "Virtual Cup"],
  ["Olympus FC", "Titan United", "Virtual Cup"]
].map(([home, away, league], index) => ({ id: `toto-${index + 1}`, home, away, league }));

const totoLottoDefinitions = {
  "toto-fifteen": {
    engine: "toto",
    meta: { volatility: "High", tagline: "Fifteen virtual fixtures. Three outcomes each. One tiered pool ticket." },
    raw: {
      kind: "toto",
      fixtures: TOTO_FIXTURES,
      payouts: { 15: 120000, 14: 5000, 13: 800, 12: 150, 11: 35, 10: 12, 9: 5, 8: 2.5, 7: 1.5, 6: 1 },
      outcomes: ["home", "draw", "away"]
    }
  },
  "lotto-636": {
    engine: "lotto",
    meta: { volatility: "High", tagline: "Six numbers from thirty-six. Match two or more for a tiered prize." },
    raw: {
      kind: "lotto", pool: 36, pick: 6,
      payouts: { 6: 50000, 5: 1000, 4: 50, 3: 5, 2: 1.5 }
    }
  }
};

// ---------------------------------------------------------------------------
// Hunting and fishing
// ---------------------------------------------------------------------------
const fishingDefinitions = {
  "reef-hunter": {
    engine: "fishing",
    meta: { volatility: "High", tagline: "Aim for the rarest catch on the reef." },
    raw: {
      kind: "fishing",
      targets: [
        { key: "sardine", label: "Sardine", glyph: "Fish", tone: "teal", payout: 2 },
        { key: "clownfish", label: "Clownfish", glyph: "Fish", tone: "orange", payout: 4 },
        { key: "turtle", label: "Sea Turtle", glyph: "Shell", tone: "green", payout: 7 },
        { key: "ray", label: "Manta Ray", glyph: "Waves", tone: "blue", payout: 12 },
        { key: "shark", label: "Reef Shark", glyph: "Anchor", tone: "silver", payout: 25 },
        { key: "golden", label: "Golden Marlin", glyph: "Trophy", tone: "gold", payout: 50 }
      ]
    }
  },
  "shadow-hunt": {
    engine: "fishing",
    meta: { volatility: "High", tagline: "Track the rarest creature through the night woods." },
    raw: {
      kind: "fishing",
      targets: [
        { key: "rabbit", label: "Rabbit", glyph: "PawPrint", tone: "teal", payout: 2 },
        { key: "fox", label: "Fox", glyph: "PawPrint", tone: "orange", payout: 4 },
        { key: "boar", label: "Boar", glyph: "PawPrint", tone: "green", payout: 7 },
        { key: "stag", label: "Stag", glyph: "PawPrint", tone: "blue", payout: 12 },
        { key: "wolf", label: "Wolf", glyph: "PawPrint", tone: "silver", payout: 25 },
        { key: "eagle", label: "Golden Eagle", glyph: "Bird", tone: "gold", payout: 50 }
      ]
    }
  }
};

export const GAME_DEFINITIONS = {
  ...slotDefinitions,
  ...virtualDefinitions,
  ...tableDefinitions,
  ...instantDefinitions,
  ...bingoDefinitions,
  ...tvDefinitions,
  ...totoLottoDefinitions,
  ...fishingDefinitions
};

export { slotDefinitions, LINES_3x3_5, LINES_4x3_12, LINES_5x3_10, LINES_5x3_15, LINES_5x3_20, LINES_5x3_25, RED_NUMBERS };
