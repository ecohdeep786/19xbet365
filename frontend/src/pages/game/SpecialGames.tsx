import { useState } from "react";
import { Fish, Flame, Grid3X3, Sparkles, Trophy } from "lucide-react";
import { api } from "../../lib/api";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";
import { GameGlyph } from "./GameGlyph";
import { ResultBanner, useInstantPlay } from "./InstantGames";

// Bingo -----------------------------------------------------------------------
export function BingoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { cols?: number; rows?: number; pool?: number; draw?: number; payouts?: Record<string, number> };
  const cols = rules.cols || 3;
  const rows = rules.rows || 3;
  const drawCount = rules.draw || 12;
  const payouts = rules.payouts || {};
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const grid = (outcome.grid as number[][] | undefined) || Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => ((row * cols + col) % 9) + 1));
  const draw = new Set((outcome.draw as number[] | undefined) || []);
  const lines = Number(outcome.lines || 0);
  return (
    <div className="special-game bingo-game bingo-game-v2">
      <div className="special-stage bingo-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "CALLING NUMBERS" : result ? "CARD SETTLED" : "BINGO ROOM"}</span><span className="stage-note"><Grid3X3 size={13} /> {cols}×{rows} · {drawCount} calls</span></div>
        <div className="bingo-card" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {grid.flat().map((number, index) => (
            <span key={`${number}-${index}`} className={classNames("bingo-cell", draw.has(number) && "called", result && outcome.fullHouse && "house")}>{number}</span>
          ))}
        </div>
        <div className="bingo-draw-row">
          {result ? (outcome.draw as number[]).map((number, index) => <span key={number} className="bingo-ball" style={{ animationDelay: `${index * 35}ms` }}>{number}</span>) : <span className="bingo-draw-placeholder">Your {drawCount} called numbers appear here.</span>}
        </div>
        <div className="bingo-paytable">
          <span>1 line <b>{payouts.lines1 ?? 1.5}x</b></span>
          <span>2 lines <b>{payouts.lines2 ?? 4}x</b></span>
          <span>3+ lines <b>{payouts.lines3plus ?? payouts.lines2 ?? 4}x</b></span>
          <span>Full house <b>{Number(payouts.fullHouse || 5000).toLocaleString()}x</b></span>
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Card <strong>{cols}×{rows}</strong></span><span>Calls <strong>{drawCount}</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play()} className="game-action"><Sparkles size={18} /> Buy card for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Lines hit</span><strong>{result ? lines : "—"}</strong></div>
          <div className="fact-note"><Sparkles size={14} /> Rows, columns and both diagonals count. A full house pays the top prize.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// WheelBet --------------------------------------------------------------------
type WheelBetChoice = "red" | "black" | "green" | "number";

export function WheelBetGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { reds?: number[]; payouts?: Record<string, number> };
  const reds = new Set(rules.reds || []);
  const payouts = rules.payouts || { red: 2, black: 2, green: 36, straight: 36 };
  const [bet, setBet] = useState<WheelBetChoice>("red");
  const [number, setNumber] = useState(0);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const color = String(outcome.color || "");
  const selectedLabel = bet === "number" ? `Number ${number}` : bet[0].toUpperCase() + bet.slice(1);
  const selectedPayout = bet === "number" ? payouts.straight : payouts[bet];
  const spin = () => play(bet === "number" ? { bet: "number", number } : { bet });
  return (
    <div className="special-game wheelbet-game wheelbet-v2">
      <div className="special-stage wheelbet-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "WHEEL SPINNING" : result ? "WHEEL SETTLED" : "TV WHEEL"}</span><span className="stage-note">36 numbers + zero · inside & colour bets</span></div>
        <div className="wheelbet-face">
          <div className={classNames("wheelbet-disc", result && "live", busy && "spinning")}>
            <span className={classNames("wheelbet-number", color)}>{result ? outcome.number : "?"}</span>
            <small>{result ? color.toUpperCase() : "CALL A BET"}</small>
          </div>
        </div>
        <div className="wheelbet-options">
          {(["red", "black", "green"] as const).map((option) => (
            <button key={option} className={classNames("wheelbet-chip", option, bet === option && "active")} onClick={() => setBet(option)} disabled={busy}>
              <strong>{option}</strong><em>{payouts[option]}x</em>
            </button>
          ))}
          <button className={classNames("wheelbet-chip number", bet === "number" && "active")} onClick={() => setBet("number")} disabled={busy}>
            <strong>exact number</strong><em>{payouts.straight}x</em>
          </button>
        </div>
        {bet === "number" && (
          <div className="wheelbet-numbers" role="group" aria-label="Wheel numbers">
            {Array.from({ length: 37 }, (_, value) => value).map((value) => (
              <button
                key={value}
                className={classNames("wheelbet-number-pick", value === 0 ? "green" : reds.has(value) ? "red" : "black", number === value && "active", result && outcome.number === value && "drawn")}
                onClick={() => setNumber(value)}
                disabled={busy}
              >
                {value}
              </button>
            ))}
          </div>
        )}
        {result && <p className={result.win ? "result-win" : "result-loss"}>{result.win ? `${outcome.betLabel || selectedLabel} landed — paid ${Number(outcome.multiplier).toFixed(2)}x.` : `Wheel landed on ${outcome.number} ${color}.`}</p>}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selection <strong>{selectedLabel}</strong></span><span>Payout <strong>{selectedPayout}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={spin} className="game-action"><Sparkles size={18} /> Spin {selectedLabel} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Your call</span><strong>{selectedLabel}</strong></div>
          <div className="fact-note"><Sparkles size={14} /> Red and black pay 2x, zero and exact numbers pay 36x. The wheel selects one of 37 pockets on the server.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// War of Elements -------------------------------------------------------------
type ElementOption = { key: string; label: string; payout: number; glyph?: string; tone: string };
const FALLBACK_ELEMENTS: ElementOption[] = [
  { key: "fire", label: "Fire", payout: 1.8, glyph: "Flame", tone: "fire" },
  { key: "water", label: "Water", payout: 3.5, glyph: "Droplets", tone: "water" },
  { key: "earth", label: "Earth", payout: 7, glyph: "Mountain", tone: "earth" },
  { key: "air", label: "Air", payout: 25, glyph: "Wind", tone: "air" }
];

export function WarElementsGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { elements?: ElementOption[] };
  const elements = rules.elements || FALLBACK_ELEMENTS;
  const [pick, setPick] = useState(0);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const winner = result ? Number(result.outcome.winner) : null;
  return (
    <div className="special-game elements-game elements-v2">
      <div className="special-stage elements-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "ELEMENTS CLASH" : result ? "BATTLE SETTLED" : "CHOOSE YOUR FORCE"}</span><span className="stage-note">4 forces · calibrated odds</span></div>
        <div className="elements-arena">
          {elements.map((element, index) => (
            <button key={element.key} className={classNames("element-card", element.tone, pick === index && "picked", winner === index && "won")} onClick={() => setPick(index)} disabled={busy}>
              <span className="element-icon"><GameGlyph glyph={element.glyph} size={28} /></span>
              <strong>{element.label}</strong>
              <em>{element.payout.toFixed(2)}x</em>
              <small>{result && winner === index ? "Winning force" : `${(100 / element.payout / elements.reduce((sum, item) => sum + 1 / item.payout, 0)).toFixed(1)}% draw weight`}</small>
            </button>
          ))}
        </div>
        {result && <p className={result.win ? "result-win" : "result-loss"}>{result.win ? `${elements[pick].label} won — paid ${Number(result.outcome.multiplier).toFixed(2)}x.` : `${elements[winner!]?.label || "Another force"} won this battle.`}</p>}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Your force <strong>{elements[pick].label}</strong></span><span>Payout <strong>{elements[pick].payout.toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ element: pick })} className="game-action"><Sparkles size={18} /> Call {elements[pick].label} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Forces</span><strong>{elements.length}</strong></div>
          <div className="fact-note"><Flame size={14} /> The winning force is drawn from weights proportional to 1 / payout. Every battle is settled by the server.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Toto 15 ---------------------------------------------------------------------
const TOTO_LABELS = ["1", "X", "2"];
const TOTO_RESULT_LABELS = ["Home", "Draw", "Away"];

export function TotoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { fixtures?: { id: string; home: string; away: string; league?: string }[]; payouts?: Record<string, number> };
  const fixtures = rules.fixtures || [];
  const fixtureCount = fixtures.length || 15;
  const [picks, setPicks] = useState<number[]>(() => Array(15).fill(0));
  const { busy, error, result, play, setError, reset } = useInstantPlay(game.id, props);
  const results = (result?.outcome.results as number[]) || [];
  const correct = result ? Number(result.outcome.correct) : null;
  const setPick = (index: number, value: number) => {
    if (result) reset();
    setPicks((current) => current.map((pick, i) => i === index ? value : pick));
  };
  const launch = () => {
    if (fixtures.length !== 15) { setError("The Toto fixture list is unavailable. Reload the page."); return; }
    play({ picks });
  };
  return (
    <div className="toto-game toto-v2">
      <div className="special-stage toto-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "POOL SETTLING" : result ? "POOL SETTLED" : "TOTO 15"}</span><span className="stage-note">15 virtual fixtures · 1/X/2</span></div>
        <div className="toto-board">
          {Array.from({ length: 15 }).map((_, index) => {
            const fixture = fixtures[index];
            const hit = result && results[index] === picks[index];
            return (
              <div className={classNames("toto-row", hit && "hit", result && !hit && "miss")} key={fixture?.id || index}>
                <span className="toto-index">{index + 1}</span>
                <div className="toto-fixture"><strong>{fixture ? `${fixture.home} vs ${fixture.away}` : `Fixture ${index + 1}`}</strong><small>{fixture?.league || "Toto pool"}</small></div>
                <div className="toto-picks">
                  {TOTO_LABELS.map((label, value) => (
                    <button key={label} className={classNames("toto-pick", picks[index] === value && "active", result && results[index] === value && "result")} onClick={() => setPick(index, value)} disabled={busy} aria-label={`Fixture ${index + 1} ${label}`}>{label}</button>
                  ))}
                </div>
                <span className={classNames("toto-actual", hit && "hit")}>{result ? `${TOTO_RESULT_LABELS[results[index]]} · ${picks[index] === results[index] ? "Hit" : "Miss"}` : "—"}</span>
              </div>
            );
          })}
        </div>
        {correct != null && <div className="toto-summary"><strong>{correct}/15 correct</strong><span>{correct >= 6 ? "Prize tier reached." : "No prize this pool."}</span></div>}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Fixtures <strong>{fixtures.length}/15</strong></span><span>Top prize <strong>{game.maxWin}</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={launch} className="game-action"><Trophy size={18} /> Play Toto for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Prize tiers</span><strong>6–15 correct</strong></div>
          <div className="fact-note"><Trophy size={14} /> Every fixture result is generated on the server after your ticket is submitted. 15/15 pays the top tier.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Lotto 6/36 ------------------------------------------------------------------
export function LottoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { pool?: number; pick?: number; payouts?: Record<string, number> };
  const pool = rules.pool || 36;
  const pickCount = rules.pick || 6;
  const payouts = rules.payouts || {};
  const [picks, setPicks] = useState<number[]>([]);
  const { busy, error, result, play, setError, reset } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const drawn = new Set((outcome.draw as number[] | undefined) || []);
  const matched = new Set((outcome.picks as number[] | undefined) || []);
  const toggle = (number: number) => {
    if (result) reset();
    setPicks((current) => current.includes(number) ? current.filter((value) => value !== number) : current.length >= pickCount ? current : [...current, number]);
  };
  const quickPick = () => {
    if (busy) return;
    const all = Array.from({ length: pool }, (_, index) => index + 1);
    for (let i = all.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    setPicks(all.slice(0, pickCount).sort((a, b) => a - b));
  };
  const launch = () => {
    if (picks.length !== pickCount) { setError(`Pick exactly ${pickCount} numbers from 1 to ${pool}.`); return; }
    play({ picks });
  };
  const tiers = Object.entries(payouts).map(([matches, payout]) => ({ matches: Number(matches), payout })).sort((a, b) => b.matches - a.matches);
  return (
    <div className="special-game lotto-game lotto-v2">
      <div className="special-stage lotto-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "DRAWING" : result ? "DRAW COMPLETE" : `LOTTO ${pickCount}/${pool}`}</span><span className="stage-note">{pickCount} numbers · 1–{pool}</span></div>
        <div className="lotto-grid">
          {Array.from({ length: pool }, (_, index) => index + 1).map((number) => (
            <button key={number} className={classNames("lotto-number", picks.includes(number) && "picked", drawn.has(number) && "drawn", drawn.has(number) && matched.has(number) && "hit")} onClick={() => toggle(number)} disabled={busy} aria-pressed={picks.includes(number)}>{number}</button>
          ))}
        </div>
        {result && <div className="lotto-draw-row">{(outcome.draw as number[]).map((number: number) => <span key={number} className={classNames("lotto-ball", matched.has(number) && "hit")}>{number}</span>)}</div>}
        <div className="keno-paytable lotto-paytable">
          {tiers.map((tier) => (
            <span key={tier.matches} className={classNames(result && Number(outcome.matches) === tier.matches && "active")}><b>{tier.matches} match{tier.matches === 1 ? "" : "es"}</b> {tier.payout}x</span>
          ))}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selected <strong>{picks.length}/{pickCount}</strong></span><span>Top prize <strong>{game.maxWin}</strong></span></div>
          <div className="keno-actions">
            <button type="button" className="text-btn" onClick={quickPick} disabled={busy}>Quick pick</button>
            <button type="button" className="text-btn" onClick={() => setPicks([])} disabled={busy}>Clear</button>
          </div>
          <Button variant="lime" size="lg" loading={busy} onClick={launch} className="game-action"><Sparkles size={18} /> Draw for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Your numbers</span><strong>{picks.length ? picks.join(" · ") : `Pick ${pickCount}`}</strong></div>
          <div className="fact-note"><Sparkles size={14} /> Six winning numbers are drawn on the server. Two or more matches pay a tiered prize.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Reef Hunter -----------------------------------------------------------------
type ReefTarget = { key: string; label: string; payout: number; glyph?: string; tone: string };
const REEF_TARGETS: ReefTarget[] = [
  { key: "sardine", label: "Sardine", payout: 2, glyph: "Fish", tone: "sardine" },
  { key: "clownfish", label: "Clownfish", payout: 4, glyph: "Fish", tone: "clown" },
  { key: "turtle", label: "Sea Turtle", payout: 7, glyph: "Shell", tone: "turtle" },
  { key: "ray", label: "Manta Ray", payout: 12, glyph: "Waves", tone: "ray" },
  { key: "shark", label: "Reef Shark", payout: 25, glyph: "Anchor", tone: "shark" },
  { key: "golden", label: "Golden Marlin", payout: 50, glyph: "Trophy", tone: "golden" }
];
const HUNT_TARGETS: ReefTarget[] = [
  { key: "rabbit", label: "Rabbit", payout: 2, glyph: "PawPrint", tone: "sardine" },
  { key: "fox", label: "Fox", payout: 4, glyph: "PawPrint", tone: "clown" },
  { key: "boar", label: "Boar", payout: 7, glyph: "PawPrint", tone: "turtle" },
  { key: "stag", label: "Stag", payout: 12, glyph: "PawPrint", tone: "ray" },
  { key: "wolf", label: "Wolf", payout: 25, glyph: "PawPrint", tone: "shark" },
  { key: "eagle", label: "Golden Eagle", payout: 50, glyph: "Bird", tone: "golden" }
];

export function ReefGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { targets?: ReefTarget[] };
  const targets = rules.targets || (game.id === "shadow-hunt" ? HUNT_TARGETS : REEF_TARGETS);
  const [target, setTarget] = useState(0);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const winner = result ? Number(result.outcome.winner) : null;
  return (
    <div className="special-game reef-game reef-v2">
      <div className="special-stage reef-stage">
        <div className="special-stage-top"><span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "TRACKING" : result ? "TARGET REVEALED" : game.id === "shadow-hunt" ? "SHADOW HUNT" : "REEF HUNTER"}</span><span className="stage-note">6 targets · calibrated catches</span></div>
        <div className="reef-grid">
          {targets.map((fish, index) => (
            <button key={fish.label} className={classNames("reef-card", fish.tone, target === index && "picked", winner === index && "won")} onClick={() => setTarget(index)} disabled={busy}>
              <span className="reef-icon"><GameGlyph glyph={fish.glyph} size={26} /></span>
              <strong>{fish.label}</strong>
              <em>{fish.payout}x</em>
              {result && winner === index && <small>{game.id === "shadow-hunt" ? "Tracked" : "Caught"}</small>}
            </button>
          ))}
        </div>
        {result && <p className={result.win ? "result-win" : "result-loss"}>{result.win ? `${targets[target].label} — paid ${Number(result.outcome.multiplier).toFixed(2)}x.` : `${targets[winner!]?.label || "Another target"} was selected this round.`}</p>}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Target <strong>{targets[target].label}</strong></span><span>Payout <strong>{targets[target].payout}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ target })} className="game-action"><Fish size={18} /> {game.id === "shadow-hunt" ? "Track" : "Catch"} {targets[target].label} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Targets</span><strong>{targets.length}</strong></div>
          <div className="fact-note"><Fish size={14} /> The server selects one target from weights proportional to 1 / payout. Matching it pays the displayed multiplier.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Video Poker -----------------------------------------------------------------
type PlayingCard = { rank: number; suit: string };

function CardFace({ card, held, onClick, disabled }: { card: PlayingCard; held?: boolean; onClick?: () => void; disabled?: boolean }) {
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <button type="button" className={classNames("video-poker-card", red && "red", held && "held")} onClick={onClick} disabled={disabled}>
      <strong>{card.rank === 11 ? "J" : card.rank === 12 ? "Q" : card.rank === 13 ? "K" : card.rank === 14 ? "A" : card.rank}</strong>
      <span>{card.suit}</span>
      {held && <em>HELD</em>}
    </button>
  );
}

export function VideoPokerGame(props: GameProps) {
  const { game, stake, setStake, balance, onBalance, onSettled } = props;
  const [phase, setPhase] = useState<"idle" | "open" | "settled">("idle");
  const [roundId, setRoundId] = useState<string | null>(null);
  const [hand, setHand] = useState<PlayingCard[]>([]);
  const [held, setHeld] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [payout, setPayout] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deal = async () => {
    if (stake < 5) { setError("Stake must be at least 5 tokens."); return; }
    if (stake > balance) { setError("Your token balance is too low. Deposit tokens via QR to play."); return; }
    setBusy(true); setError(null);
    try {
      const data = await api.videoPokerStart(stake);
      setRoundId(data.roundId);
      setHand(data.hand);
      setHeld([]);
      setMessage(data.message);
      setPayout(0);
      setPhase("open");
      onBalance(data.balance);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not deal a hand.");
    } finally { setBusy(false); }
  };

  const draw = async () => {
    if (!roundId) return;
    setBusy(true); setError(null);
    try {
      const data = await api.videoPokerDraw(roundId, held);
      setHand(data.hand);
      setHeld(data.held);
      setMessage(data.message);
      setPayout(data.payout);
      setPhase("settled");
      onBalance(data.balance);
      onSettled(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not draw replacements.");
    } finally { setBusy(false); }
  };

  const toggleHold = (index: number) => {
    if (phase !== "open") return;
    setHeld((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index]);
  };

  return (
    <div className="special-game video-poker-game">
      <div className="special-stage video-poker-stage">
        <div className="special-stage-top"><span className="stage-live"><span className="live-pulse" /> {phase === "open" ? "HOLD OR DRAW" : phase === "settled" ? "HAND SETTLED" : "VIDEO POKER"}</span><span className="stage-note">Jacks or Better · 9/6</span></div>
        <div className="video-poker-table">
          {hand.length ? hand.map((card, index) => (
            <CardFace key={`${card.rank}-${card.suit}-${index}`} card={card} held={held.includes(index)} onClick={() => toggleHold(index)} disabled={busy || phase !== "open"} />
          )) : Array.from({ length: 5 }).map((_, index) => <span key={index} className="video-poker-card empty">?</span>)}
        </div>
        {message && <p className={classNames("video-poker-message", phase === "settled" && payout > 1 && "win")}>{message}</p>}
        <div className="video-poker-paytable">
          <span>Royal 250x</span><span>Straight flush 50x</span><span>Four 25x</span><span>Full house 9x</span><span>Flush 6x</span><span>Straight 4x</span>
        </div>
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || phase === "open"}>
          {phase === "open" ? (
            <Button variant="lime" size="lg" loading={busy} onClick={draw} className="game-action"><Sparkles size={18} /> Draw {5 - held.length} replacement{5 - held.length === 1 ? "" : "s"}</Button>
          ) : (
            <Button variant="lime" size="lg" loading={busy} onClick={deal} className="game-action"><Sparkles size={18} /> {phase === "settled" ? "Deal again for" : "Deal for"} {vc(stake)}</Button>
          )}
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Cards held</span><strong>{held.length}/5</strong></div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}
