import { useMemo, useState } from "react";
import { Dices, ShieldCheck, Sparkles } from "lucide-react";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";
import { ResultBanner, useInstantPlay } from "./InstantGames";

type TableCard = { rank: number; suit: string };

function rankLabel(rank: number) {
  return rank === 11 ? "J" : rank === 12 ? "Q" : rank === 13 ? "K" : rank === 14 ? "A" : String(rank);
}

function PlayingCard({ card, hidden = false, small = false }: { card?: TableCard; hidden?: boolean; small?: boolean }) {
  if (hidden || !card) return <span className={classNames("tg-card", "back", small && "small")}>19X</span>;
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <span className={classNames("tg-card", red && "red", small && "small")}>
      <strong>{rankLabel(card.rank)}</strong>
      <em>{card.suit}</em>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Roulette
// ---------------------------------------------------------------------------
export function RouletteGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { reds?: number[]; payouts?: Record<string, number> };
  const reds = useMemo(() => new Set(rules.reds || []), [rules.reds]);
  const payouts = rules.payouts || {};
  const [bet, setBet] = useState("red");
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;

  const wheelGradient = useMemo(() => {
    const step = 360 / 37;
    const colors = Array.from({ length: 37 }, (_, number) => {
      const color = number === 0 ? "#1e7f57" : reds.has(number) ? "#b83b34" : "#182231";
      return `${color} ${number * step}deg ${(number + 1) * step}deg`;
    });
    return `conic-gradient(${colors.join(",")})`;
  }, [reds]);

  const labelFor = (value: string) => {
    if (value.startsWith("straight:")) return `Number ${value.slice(9)}`;
    if (value.startsWith("dozen")) return `${value.slice(-1)}${value.endsWith("1") ? "st" : value.endsWith("2") ? "nd" : "rd"} dozen`;
    if (value.startsWith("column")) return `Column ${value.slice(-1)}`;
    return value[0].toUpperCase() + value.slice(1);
  };
  const selectedLabel = labelFor(bet);
  const selectedPayout = bet.startsWith("straight:") ? payouts.straight || 36 : bet.startsWith("dozen") ? payouts.dozen || 3 : bet.startsWith("column") ? payouts.column || 3 : payouts[bet] || 2;
  const outside: { id: string; label: string }[] = [
    { id: "red", label: "Red" }, { id: "black", label: "Black" }, { id: "odd", label: "Odd" }, { id: "even", label: "Even" },
    { id: "low", label: "1–18" }, { id: "high", label: "19–36" },
    { id: "dozen1", label: "1st 12" }, { id: "dozen2", label: "2nd 12" }, { id: "dozen3", label: "3rd 12" },
    { id: "column1", label: "Col 1" }, { id: "column2", label: "Col 2" }, { id: "column3", label: "Col 3" }
  ];

  return (
    <div className="table-game table-v2 roulette-game-v2">
      <div className="table-stage">
        <div className="table-top">
          <span className="stage-live"><span className="live-pulse" /> {busy ? "WHEEL SPINNING" : result ? "SPIN SETTLED" : "ROULETTE TABLE"}</span>
          <span className="stage-note"><ShieldCheck size={13} /> Single-zero · 37 pockets</span>
        </div>
        <div className="roulette-stage-v2">
          <div className={classNames("roulette-wheel", busy && "spinning")} style={{ background: wheelGradient }}>
            <div className="roulette-wheel-inner">
              <span className={classNames("roulette-number-v2", outcome.color || "")}>{result ? outcome.number : "?"}</span>
              <small>{result ? String(outcome.color || "").toUpperCase() : "SPIN"}</small>
            </div>
          </div>
          <div className="roulette-side">
            <div className="roulette-readout">
              <span>Your bet</span>
              <strong>{result ? outcome.betLabel || selectedLabel : selectedLabel}</strong>
              <em>{result ? (outcome.win ? `Won ${outcome.payout}×` : outcome.push ? "Stake returned" : "No win") : `Pays ${selectedPayout}×`}</em>
            </div>
            <div className="roulette-outside">
              {outside.map((option) => (
                <button key={option.id} className={classNames("roulette-chip", option.id, bet === option.id && "active")} onClick={() => setBet(option.id)} disabled={busy}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="roulette-numbers" role="group" aria-label="Straight-up numbers">
          <button className={classNames("roulette-num zero", bet === "straight:0" && "active")} onClick={() => setBet("straight:0")} disabled={busy}>0</button>
          {Array.from({ length: 36 }, (_, index) => index + 1).map((number) => (
            <button
              key={number}
              className={classNames("roulette-num", reds.has(number) ? "red" : "black", bet === `straight:${number}` && "active")}
              onClick={() => setBet(`straight:${number}`)}
              disabled={busy}
            >
              {number}
            </button>
          ))}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selection <strong>{selectedLabel}</strong></span><span>Payout <strong>{selectedPayout}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ bet })} className="game-action"><Sparkles size={18} /> Spin {selectedLabel} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Pockets</span><strong>37 (0–36)</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> Outside bets pay 2x, dozens and columns pay 3x, straight numbers pay 36x. Zero loses outside bets.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sic Bo
// ---------------------------------------------------------------------------
const SICBO_GROUPS = [
  { id: "even", label: "Even money" },
  { id: "total", label: "Totals" },
  { id: "triple", label: "Triples" },
  { id: "single", label: "Singles" }
];

export function SicBoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { bets?: { id: string; label: string; payout: number; group: string }[] };
  const bets = rules.bets || [];
  const [group, setGroup] = useState("even");
  const [bet, setBet] = useState("big");
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const selected = bets.find((option) => option.id === bet) || { id: "big", label: "Big 11-17", payout: 2, group: "even" };
  const groupBets = bets.filter((option) => option.group === group);

  return (
    <div className="table-game table-v2 sicbo-game-v2">
      <div className="table-stage">
        <div className="table-top">
          <span className="stage-live"><span className="live-pulse" /> {busy ? "DICE ROLLING" : result ? "ROLL SETTLED" : "SIC BO TABLE"}</span>
          <span className="stage-note"><Dices size={13} /> Three dice · 30 bets</span>
        </div>
        <div className="sicbo-stage-v2">
          <div className="sicbo-dice-row">
            {(outcome.dice as number[] | undefined)?.length ? (outcome.dice as number[]).map((die, index) => (
              <span key={index} className={classNames("sicbo-die", outcome.triple && "triple")} style={{ animationDelay: `${index * 70}ms` }}>{die}</span>
            )) : [1, 2, 3].map((die, index) => <span key={index} className="sicbo-die placeholder">?</span>)}
          </div>
          <div className="sicbo-readout">
            <span>Total</span>
            <strong>{result ? outcome.total : "—"}</strong>
            <em>{result ? (outcome.triple ? "Triple rolled" : outcome.win ? `${outcome.betLabel} won ${outcome.payout}×` : `${outcome.betLabel} lost`) : "Pick a bet"}</em>
          </div>
        </div>
        <div className="sicbo-groups">
          {SICBO_GROUPS.map((item) => (
            <button key={item.id} className={classNames("sicbo-tab", group === item.id && "active")} onClick={() => setGroup(item.id)} disabled={busy}>{item.label}</button>
          ))}
        </div>
        <div className="sicbo-bets">
          {groupBets.map((option) => (
            <button key={option.id} className={classNames("sicbo-bet", bet === option.id && "active")} onClick={() => setBet(option.id)} disabled={busy}>
              <span>{option.label}</span>
              <strong>{option.payout}×</strong>
            </button>
          ))}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selection <strong>{selected.label}</strong></span><span>Payout <strong>{selected.payout}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ bet })} className="game-action"><Dices size={18} /> Roll {selected.label} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Bets</span><strong>{bets.length} options</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> Big, small, odd and even lose on any triple. Totals and triples settle on the exact three dice.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Baccarat
// ---------------------------------------------------------------------------
const BACCARAT_LABELS: Record<string, string> = {
  player: "Player", banker: "Banker", tie: "Tie", playerPair: "Player Pair", bankerPair: "Banker Pair"
};

export function BaccaratGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { bets?: Record<string, number> };
  const betOptions = Object.entries(rules.bets || {});
  const [bet, setBet] = useState("player");
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const playerCards = (outcome.player as TableCard[] | undefined) || [];
  const bankerCards = (outcome.banker as TableCard[] | undefined) || [];
  const pairs = (outcome.pairs || {}) as { player?: boolean; banker?: boolean };

  return (
    <div className="table-game table-v2 baccarat-game-v2">
      <div className="table-stage">
        <div className="table-top">
          <span className="stage-live"><span className="live-pulse" /> {busy ? "DEALING" : result ? "HAND SETTLED" : "BACCARAT TABLE"}</span>
          <span className="stage-note"><ShieldCheck size={13} /> Eight-deck shoe · third-card rules</span>
        </div>
        <div className="baccarat-felt">
          <div className={classNames("baccarat-side", outcome.winner === "player" && "winning")}>
            <div className="baccarat-side-head">
              <span>Player</span>
              <strong>{outcome.playerTotal ?? "—"}</strong>
              {result && pairs.player && <em className="pair-badge">Pair</em>}
            </div>
            <div className="tg-cards">
              {playerCards.length ? playerCards.map((card, index) => <PlayingCard card={card} key={`p-${index}`} />) : [0, 1].map((index) => <PlayingCard hidden key={`ph-${index}`} />)}
            </div>
          </div>
          <div className="baccarat-versus"><span>{result ? (outcome.push ? "Push" : `${String(outcome.winner || "").toUpperCase()} WINS`) : "VS"}</span></div>
          <div className={classNames("baccarat-side", outcome.winner === "banker" && "winning")}>
            <div className="baccarat-side-head">
              <span>Banker</span>
              <strong>{outcome.bankerTotal ?? "—"}</strong>
              {result && pairs.banker && <em className="pair-badge">Pair</em>}
            </div>
            <div className="tg-cards">
              {bankerCards.length ? bankerCards.map((card, index) => <PlayingCard card={card} key={`b-${index}`} />) : [0, 1].map((index) => <PlayingCard hidden key={`bh-${index}`} />)}
            </div>
          </div>
        </div>
        <div className="table-options baccarat-options">
          {betOptions.map(([id, payout]) => (
            <button key={id} className={classNames("filter-chip baccarat-chip", bet === id && "active")} onClick={() => setBet(id)} disabled={busy}>
              {BACCARAT_LABELS[id] || id} <em>{payout}x</em>
            </button>
          ))}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selection <strong>{BACCARAT_LABELS[bet] || bet}</strong></span><span>Payout <strong>{rules.bets?.[bet] || 0}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ bet })} className="game-action"><Sparkles size={18} /> Deal {BACCARAT_LABELS[bet] || bet} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Markets</span><strong>{betOptions.length}</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> Closest hand to 9 wins. A tie pushes Player and Banker bets; pair side bets settle on the first two cards.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Texas Hold'em Prime
// ---------------------------------------------------------------------------
export function HoldemGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const playerCards = (outcome.player as TableCard[] | undefined) || [];
  const dealerCards = (outcome.dealer as TableCard[] | undefined) || [];
  const board = (outcome.board as TableCard[] | undefined) || [];
  const hasResult = Boolean(result);

  return (
    <div className="table-game table-v2 holdem-game-v2">
      <div className="table-stage">
        <div className="table-top">
          <span className="stage-live"><span className="live-pulse" /> {busy ? "DEALING SHOWDOWN" : hasResult ? "SHOWDOWN SETTLED" : "HOLD'EM TABLE"}</span>
          <span className="stage-note"><ShieldCheck size={13} /> Player vs dealer · shared board</span>
        </div>
        <div className="table-felt holdem-felt">
          <div className="holdem-seat">
            <span className="table-caption">Dealer {outcome.dealerHand ? `· ${outcome.dealerHand}` : ""}</span>
            <div className="tg-cards">
              {hasResult ? dealerCards.map((card, index) => <PlayingCard card={card} key={`d-${index}`} />) : [0, 1].map((index) => <PlayingCard hidden key={`dh-${index}`} />)}
            </div>
          </div>
          <div className="holdem-board">
            <span className="table-caption">Board</span>
            <div className="tg-cards">
              {hasResult ? board.map((card, index) => <PlayingCard card={card} key={`b-${index}`} small />) : Array.from({ length: 5 }).map((_, index) => <PlayingCard hidden small key={`bh-${index}`} />)}
            </div>
          </div>
          <div className="holdem-seat">
            <span className="table-caption">Your hand {outcome.playerHand ? `· ${outcome.playerHand}` : ""}</span>
            <div className="tg-cards">
              {hasResult ? playerCards.map((card, index) => <PlayingCard card={card} key={`p-${index}`} />) : [0, 1].map((index) => <PlayingCard hidden key={`ph-${index}`} />)}
            </div>
          </div>
          {hasResult && (
            <p className={classNames("holdem-result-line", outcome.win ? "win" : outcome.push ? "push" : "loss")}>
              {outcome.win
                ? `${outcome.playerHand} beats ${outcome.dealerHand} — paid ${Number(outcome.multiplier).toFixed(2)}x`
                : outcome.push
                  ? `Both hands show ${outcome.playerHand} — stake pushed`
                  : `${outcome.dealerHand} beats ${outcome.playerHand}`}
            </p>
          )}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Ante <strong>{vc(stake)}</strong></span><span>Win pays <strong>{rules(game).antePayout || 1.95}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play()} className="game-action"><Sparkles size={18} /> Deal showdown for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Rules</span><strong>Best of seven cards</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> Your two hole cards and the five-card board are compared with the dealer's best five-card hand. Ties push.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

function rules(game: GameProps["game"]) {
  return (game.rules || {}) as Record<string, any>;
}
