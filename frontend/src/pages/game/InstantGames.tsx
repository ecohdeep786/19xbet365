import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Coins, Gem, RotateCcw, Sparkles, Star, Trophy, Zap } from "lucide-react";
import { api } from "../../lib/api";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";

export interface InstantResult {
  outcome: Record<string, any>;
  payout: number;
  multiplier: number;
  message: string;
  win: boolean;
}

export function useInstantPlay(gameId: string, props: GameProps, minStake = 5) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InstantResult | null>(null);

  const play = useCallback(async (params: Record<string, unknown> = {}) => {
    const { stake, balance, onBalance, onSettled } = props;
    if (stake < minStake) { setError(`The minimum stake is ${minStake} tokens.`); return null; }
    if (stake > balance) { setError("Your token balance is too low. Deposit tokens via QR to play."); return null; }
    setBusy(true); setError(null);
    try {
      const data = await api.playGame(gameId, stake, params);
      onBalance(data.balance);
      const outcome = data.round.outcome || {};
      const next: InstantResult = {
        outcome,
        payout: data.round.payout,
        multiplier: Number(outcome.multiplier || 0),
        message: data.message,
        win: Number(data.round.payout) > 0
      };
      setResult(next);
      onSettled(data.message);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "The round could not be played.");
      return null;
    } finally {
      setBusy(false);
    }
  }, [gameId, props, minStake]);

  return { busy, error, result, play, setError, reset: () => setResult(null) };
}

export function ResultBanner({ result, gameName }: { result: InstantResult | null; gameName: string }) {
  if (!result) return null;
  const push = Boolean((result.outcome as Record<string, unknown>)?.push);
  return (
    <div className={classNames("instant-result", push ? "push" : result.win ? "win" : "loss")}>
      <span>{push ? <><RotateCcw size={15} /> Push</> : result.win ? <><Trophy size={16} /> Win</> : <><RotateCcw size={15} /> No win</>}</span>
      <strong>{push ? `${vc(result.payout)} returned` : result.win ? vc(result.payout) : "Try another round"}</strong>
      <small>{result.message}</small>
      <em>{gameName} · tokens</em>
    </div>
  );
}

// Dice -----------------------------------------------------------------------
export function DiceGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<"over" | "under">("over");
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const winChance = direction === "over" ? 100 - target : target;
  const multiplier = Math.min(49.5, 99 / Math.max(1, winChance));
  const roll = Number(result?.outcome.roll ?? 0);
  const hasRoll = !!result;

  return (
    <div className="dice-game">
      <div className="dice-display">
        <span className="stage-live"><span className="live-pulse" /> {busy ? "ROLLING" : hasRoll ? "ROLL COMPLETE" : "READY"}</span>
        <div className={classNames("dice-result", hasRoll && (result.win ? "win" : "loss"))}>
          <span>Roll</span>
          <strong>{hasRoll ? roll.toFixed(2) : "—"}</strong>
          <small>{hasRoll ? (result.win ? `You won ${vc(result.payout)}` : "Outside your range") : "Set a range and roll"}</small>
        </div>
        <div className="dice-range">
          <div className="dice-track">
            <span className="dice-zone under" style={{ width: `${target}%` }} />
            <span className="dice-zone over" style={{ left: `${target}%` }} />
            <span className="dice-target" style={{ left: `${target}%` }}><em>{target}</em></span>
            {hasRoll && <span className="dice-roll-marker" style={{ left: `${Math.min(100, Math.max(0, roll))}%` }} />}
          </div>
          <div className="dice-range-labels"><span>0</span><span>50</span><span>100</span></div>
        </div>
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="dice-settings">
            <label className="field compact-field">
              <span className="field-label">Win direction</span>
              <div className="segmented small">
                <button className={direction === "over" ? "active" : ""} onClick={() => setDirection("over")}><ArrowUp size={14} /> Over</button>
                <button className={direction === "under" ? "active" : ""} onClick={() => setDirection("under")}><ArrowDown size={14} /> Under</button>
              </div>
            </label>
            <label className="field compact-field">
              <span className="field-label">Target <em>{target}</em></span>
              <input className="range" type="range" min={2} max={98} value={target} onChange={(event) => setTarget(Number(event.target.value))} />
            </label>
          </div>
          <div className="chance-row"><span>Win chance <strong>{winChance.toFixed(0)}%</strong></span><span>Payout <strong>{multiplier.toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ target, direction })} className="game-action">Roll for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Engine</span><strong>19X server RNG</strong></div>
          <div className="fact-note"><Zap size={14} /> Each roll is generated by the server when you submit the round.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Coin flip ------------------------------------------------------------------
export function CoinFlipGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const [pick, setPick] = useState<"heads" | "tails">("heads");
  const [flipping, setFlipping] = useState(false);
  const { busy, error, result, play } = useInstantPlay(game.id, props);

  useEffect(() => {
    if (!result) return;
    setFlipping(true);
    const timer = window.setTimeout(() => setFlipping(false), 950);
    return () => window.clearTimeout(timer);
  }, [result]);

  const face = result?.outcome.result === "tails" ? "tails" : "heads";
  return (
    <div className="coin-game">
      <div className="coin-stage">
        <span className="stage-live"><span className="live-pulse" /> {flipping ? "COIN IN THE AIR" : result ? "COIN LANDED" : "CHOOSE A SIDE"}</span>
        <div className={classNames("coin", flipping && "flipping", result?.win && "won")}>
          <div className={classNames("coin-face", face === "heads" ? "heads" : "tails")}>
            {result ? <strong>{face === "heads" ? "H" : "T"}</strong> : <Star size={44} />}
          </div>
          <span className="coin-ring" />
        </div>
        <div className="coin-pick">
          <button className={pick === "heads" ? "active" : ""} onClick={() => setPick("heads")}><span className="coin-mini">H</span> Heads <em>1.96x</em></button>
          <button className={pick === "tails" ? "active" : ""} onClick={() => setPick("tails")}><span className="coin-mini">T</span> Tails <em>1.96x</em></button>
        </div>
        {result && <p className={result.win ? "result-win" : "result-loss"}>{result.win ? `Landed ${face} — you called it.` : `Landed ${face} — ${result.outcome.pick === face ? "your side" : "not your side"}.`}</p>}
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || flipping}>
          <div className="chance-row"><span>Selected <strong>{pick}</strong></span><span>Payout <strong>1.96x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy || flipping} onClick={() => play({ pick })} className="game-action"><Coins size={18} /> Flip for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Engine</span><strong>19X server RNG</strong></div>
          <div className="fact-note"><Star size={14} /> A 50/50 call with a 1.96x return. The server records the result.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Wheel ----------------------------------------------------------------------
const WHEEL_SEGMENTS = [0, 1.5, 0, 1.2, 2, 0, 1.5, 0, 1.2, 3, 0, 1.5, 1.2, 0, 0, 0, 1.5, 0, 1.2, 5, 0, 1.5, 1.2, 0];

export function WheelGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const ruleSegments = (game.rules?.segments as number[] | undefined) || null;
  const segments = ruleSegments && ruleSegments.length ? ruleSegments : WHEEL_SEGMENTS;
  const segmentAngle = 360 / segments.length;
  const topPrize = Math.max(...segments);
  const gradient = `conic-gradient(${segments.map((value, index) => {
    const color = index % 2 === 0 ? (value === 0 ? "#122439" : "#1d4f63") : (value === 0 ? "#0d1b2b" : "#2b6b7a");
    return `${color} ${index * segmentAngle}deg ${(index + 1) * segmentAngle}deg`;
  }).join(",")})`;
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    if (!result) return;
    const index = Number(result.outcome.index ?? 0);
    setSpinning(true);
    setRotation((current) => current + 360 * 5 + (360 - index * segmentAngle - segmentAngle / 2) - (current % 360));
    const timer = window.setTimeout(() => setSpinning(false), 3200);
    return () => window.clearTimeout(timer);
  }, [result, segmentAngle]);

  return (
    <div className="wheel-game">
      <div className="wheel-stage">
        <span className={classNames("stage-live", spinning && "active")}><span className="live-pulse" /> {spinning ? "WHEEL SPINNING" : result ? "WHEEL SETTLED" : "READY TO SPIN"}</span>
        <div className="wheel-wrap">
          <div className="wheel-pointer" />
          <div className="wheel" style={{ background: gradient, transform: `rotate(${rotation}deg)` }}>
            {segments.map((value, index) => (
              <span key={index} className={classNames("wheel-segment-label", value === 0 ? "zero" : value >= 3 ? "high" : "")} style={{ transform: `rotate(${index * segmentAngle + segmentAngle / 2}deg) translateY(-128px)` }}>
                {value === 0 ? "0" : `${value}x`}
              </span>
            ))}
            <span className="wheel-hub"><Star size={28} /><small>19X</small></span>
          </div>
        </div>
        <div className="wheel-result">
          <span>Last spin</span>
          <strong>{result ? `${Number(result.outcome.multiplier).toFixed(2)}x` : "—"}</strong>
          <small>{result ? (result.win ? `Return ${vc(result.payout)}` : "No return") : `Segments pay up to ${topPrize}x`}</small>
        </div>
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || spinning}>
          <div className="chance-row"><span>Segments <strong>{segments.length}</strong></span><span>Top prize <strong>{Number(topPrize).toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy || spinning} onClick={() => play()} className="game-action"><RotateCcw size={18} /> Spin for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Segments</span><strong>{segments.length}</strong></div>
          <div className="fact-note"><Sparkles size={14} /> The wheel index is generated by the server; the CSS animation replays the recorded result.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Plinko ---------------------------------------------------------------------
const PLINKO_TABLES: Record<string, Record<string, number[]>> = {
  "8": { low: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6], medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13], high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29] },
  "10": { low: [8.9, 3, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 3, 8.9], medium: [22, 5, 2, 1.4, 0.6, 0.4, 0.6, 1.4, 2, 5, 22], high: [76, 10, 3, 0.9, 0.3, 0.2, 0.3, 0.9, 3, 10, 76] },
  "12": { low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10], medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33], high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170] }
};

export function PlinkoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const [rows, setRows] = useState(10);
  const [risk, setRisk] = useState<"low" | "medium" | "high">("medium");
  const [ballStep, setBallStep] = useState(0);
  const [dropping, setDropping] = useState(false);
  const { busy, error, result, play } = useInstantPlay(game.id, props);

  useEffect(() => {
    if (!result) return;
    const path = (result.outcome.path as string[]) || [];
    setDropping(true);
    setBallStep(0);
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setBallStep(step);
      if (step >= path.length) {
        window.clearInterval(timer);
        setDropping(false);
      }
    }, 110);
    return () => window.clearInterval(timer);
  }, [result]);

  const path = (result?.outcome.path as string[]) || [];
  const rights = path.slice(0, ballStep).filter((step) => step === "R").length;
  const bucket = result ? Number(result.outcome.bucket) : -1;
  const table = PLINKO_TABLES[String(rows)][risk];

  return (
    <div className="plinko-game">
      <div className="plinko-stage">
        <div className="plinko-top">
          <span className="stage-live"><span className="live-pulse" /> {dropping ? "BALL DROPPING" : result ? "BUCKET LANDED" : "READY"}</span>
          <div className="plinko-settings">
            <div className="segmented small">{([8, 10, 12] as const).map((value) => <button key={value} className={rows === value ? "active" : ""} onClick={() => setRows(value)} disabled={dropping}>{value}</button>)}</div>
            <div className="segmented small">{(["low", "medium", "high"] as const).map((value) => <button key={value} className={risk === value ? "active" : ""} onClick={() => setRisk(value)} disabled={dropping}>{value}</button>)}</div>
          </div>
        </div>
        <div className="plinko-board" style={{ minHeight: 290 }}>
          <div className="plinko-pegs">
            {Array.from({ length: rows }, (_, row) => (
              <div className="peg-row" key={row}>
                {Array.from({ length: row + 2 }, (_, peg) => <span className="peg" key={peg} />)}
              </div>
            ))}
          </div>
          {dropping && (
            <span className="plinko-ball" style={{ top: `${8 + ballStep * (230 / rows)}px`, left: `${46 + rights * (rows ? 200 / rows : 0)}px` }} />
          )}
          <div className="plinko-buckets">
            {table.map((value, index) => (
              <span key={index} className={classNames("plinko-bucket", value >= 3 ? "high" : value >= 1 ? "mid" : "low", bucket === index && !dropping && "landed")}>{value.toFixed(value < 1 ? 1 : 1)}x</span>
            ))}
          </div>
        </div>
        <div className="plinko-result-line">
          <span>Bucket</span><strong>{result ? `#${bucket + 1}` : "—"}</strong>
          <span>Multiplier</span><strong>{result ? `${result.multiplier.toFixed(2)}x` : "—"}</strong>
          <span>Return</span><strong>{result ? vc(result.payout) : "—"}</strong>
        </div>
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || dropping}>
          <div className="chance-row"><span>Risk <strong>{risk}</strong></span><span>Rows <strong>{rows}</strong></span></div>
          <Button variant="lime" size="lg" loading={busy || dropping} onClick={() => play({ rows, risk })} className="game-action"><ArrowDown size={18} /> Drop for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Risk</span><strong>{risk}</strong></div>
          <div className="fact-note"><Gem size={14} /> Higher risk moves payout weight to the outer buckets.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Hi-Lo ----------------------------------------------------------------------
function rankLabel(rank: number) {
  if (rank === 14) return "A";
  if (rank === 13) return "K";
  if (rank === 12) return "Q";
  if (rank === 11) return "J";
  return String(rank);
}

export function HiLoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const [direction, setDirection] = useState<"higher" | "lower">("higher");
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const current = result ? Number(result.outcome.current) : null;
  const next = result ? Number(result.outcome.next) : null;

  return (
    <div className="hilo-game">
      <div className="hilo-stage">
        <span className="stage-live"><span className="live-pulse" /> {result ? "CARDS DEALT" : "MAKE YOUR CALL"}</span>
        <div className="hilo-table">
          <div className="playing-card back"><span>19X</span><Star size={26} /></div>
          <div className="hilo-arrow">{direction === "higher" ? <ArrowUp size={28} /> : <ArrowDown size={28} />}</div>
          <div className={classNames("playing-card draw", current !== null && "revealed")}>
            {current ? <><strong>{rankLabel(current)}</strong><span>{current % 2 === 0 ? "♦" : "♠"}</span></> : <span className="card-placeholder">?</span>}
            <em>Current</em>
          </div>
          <div className="hilo-vs">vs</div>
          <div className={classNames("playing-card draw next", next !== null && "revealed")}>
            {next ? <><strong>{rankLabel(next)}</strong><span>{next % 2 === 0 ? "♥" : "♣"}</span></> : <span className="card-placeholder">?</span>}
            <em>Next</em>
          </div>
        </div>
        {result && <p className={result.win ? "result-win" : "result-loss"}>{result.win ? `The next card was ${direction}. You won ${vc(result.payout)}.` : `The next card was ${next === current ? "equal" : next && current && next > current ? "higher" : "lower"}. No win this round.`}</p>}
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="hilo-call">
            <button className={direction === "higher" ? "active" : ""} onClick={() => setDirection("higher")}><ArrowUp size={15} /> Higher <em>pays up to 12x</em></button>
            <button className={direction === "lower" ? "active" : ""} onClick={() => setDirection("lower")}><ArrowDown size={15} /> Lower <em>pays up to 12x</em></button>
          </div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ direction })} className="game-action"><Sparkles size={18} /> Deal for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Cards</span><strong>2–A</strong></div>
          <div className="fact-note"><Zap size={14} /> Equal cards do not win either call. Your payout is fixed before the draw.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// Lucky Ten ------------------------------------------------------------------
export function LuckyTenGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const [pick, setPick] = useState(7);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const drawn = result ? Number(result.outcome.drawn) : null;

  return (
    <div className="lucky-game">
      <div className="lucky-stage">
        <span className="stage-live"><span className="live-pulse" /> {result ? "DRAW COMPLETE" : "PICK A DIGIT"}</span>
        <div className="lucky-display">
          <div className="lucky-big">{drawn != null ? drawn : "?"}</div>
          <div className="lucky-copy">
            <span>Your pick</span>
            <strong>{pick}</strong>
            <small>{result ? (result.win ? `Hit for ${vc(result.payout)}` : "No match this draw") : "Match the draw to win 8.80x"}</small>
          </div>
        </div>
        <div className="lucky-grid">
          {Array.from({ length: 10 }, (_, digit) => (
            <button key={digit} className={classNames(pick === digit && "active", drawn === digit && "drawn", result && drawn === digit && result.win && "win")} onClick={() => setPick(digit)} disabled={busy}>
              {digit}
            </button>
          ))}
        </div>
      </div>
      <ResultBanner result={result} gameName={game.name} />
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selected digit <strong>{pick}</strong></span><span>Payout <strong>9.00x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ pick })} className="game-action"><Star size={18} /> Draw for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Digits</span><strong>0–9</strong></div>
          <div className="fact-note"><Star size={14} /> One digit is drawn per round. The server records the draw and settlement.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

export function GenericInstantGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  return (
    <div className="generic-game">
      <div className="generic-stage">
        <span className="stage-live"><span className="live-pulse" /> 19X INSTANT</span>
        <h3>{game.name}</h3>
        <p>{game.tagline}</p>
        <div className="generic-orb"><Star size={46} /></div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play()} className="game-action">Play for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Engine</span><strong>19X server RNG</strong></div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}
