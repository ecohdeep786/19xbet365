import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, RefreshCcw, Sparkles, Star, Target, Trophy, Zap } from "lucide-react";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";
import { GameGlyph } from "./GameGlyph";
import { ResultBanner, useInstantPlay } from "./InstantGames";

// ---------------------------------------------------------------------------
// Keno Blitz
// ---------------------------------------------------------------------------
export function KenoGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { pickCount?: number; drawCount?: number; pool?: number; payouts?: Record<string, number> };
  const pickCount = rules.pickCount || 3;
  const pool = rules.pool || 10;
  const payouts = rules.payouts || { 3: 25, 2: 2.5, 1: 0.6 };
  const [picks, setPicks] = useState<number[]>(() => Array.from({ length: pickCount }, (_, index) => index + 1));
  const { busy, error, result, play, setError } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const drawn = (outcome.draw as number[] | undefined) || [];
  const drawnSet = useMemo(() => new Set(drawn), [drawn]);
  const hits = picks.filter((number) => drawnSet.has(number));
  const toggle = (number: number) => {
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
    if (picks.length !== pickCount) { setError(`Pick exactly ${pickCount} numbers.`); return; }
    play({ picks });
  };
  const paytable = Object.entries(payouts).map(([matches, payout]) => ({ matches: Number(matches), payout })).sort((a, b) => b.matches - a.matches);

  return (
    <div className="instant-v2 keno-v2">
      <div className="special-stage">
        <div className="special-stage-top">
          <span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "DRAWING BALLS" : result ? "DRAW COMPLETE" : "KENO TICKET"}</span>
          <span className="stage-note"><Star size={13} /> Pick {pickCount} of {pool} · {rules.drawCount || 3} drawn</span>
        </div>
        <div className="keno-ticket">
          {Array.from({ length: pool }, (_, index) => index + 1).map((number) => (
            <button
              key={number}
              className={classNames("keno-pick", picks.includes(number) && "picked", result && drawnSet.has(number) && "drawn", result && drawnSet.has(number) && picks.includes(number) && "hit")}
              onClick={() => toggle(number)}
              disabled={busy}
              aria-pressed={picks.includes(number)}
            >
              {number}
            </button>
          ))}
        </div>
        <div className="keno-draw-row">
          {result
            ? drawn.map((number, index) => <span key={number} className={classNames("keno-ball", picks.includes(number) && "hit")} style={{ animationDelay: `${index * 80}ms` }}>{number}</span>)
            : <span className="keno-placeholder">Your {rules.drawCount || 3} drawn balls appear here.</span>}
        </div>
        <div className="keno-paytable">
          {paytable.map((tier) => (
            <span key={tier.matches} className={classNames(result && Number(outcome.matches) === tier.matches && tier.matches > 0 && "active")}>
              <b>{tier.matches} match{tier.matches === 1 ? "" : "es"}</b> {tier.payout}x
            </span>
          ))}
        </div>
        {result && <p className={result.win ? "result-win" : "result-loss"}>{hits.length ? `${hits.length} of your picks hit: ${hits.join(", ")}.` : "No hits this draw."}</p>}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selected <strong>{picks.length}/{pickCount}</strong></span><span>Top prize <strong>{Math.max(...Object.values(payouts))}x</strong></span></div>
          <div className="keno-actions">
            <button type="button" className="text-btn" onClick={quickPick} disabled={busy}><RefreshCcw size={13} /> Quick pick</button>
            <button type="button" className="text-btn" onClick={() => setPicks([])} disabled={busy}>Clear</button>
          </div>
          <Button variant="lime" size="lg" loading={busy} onClick={launch} className="game-action"><Sparkles size={18} /> Draw for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Numbers</span><strong>{picks.length ? picks.join(" · ") : "Pick numbers"}</strong></div>
          <div className="fact-note"><Zap size={14} /> Matches pay from the published table. The draw is generated on the server after your ticket is confirmed.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scratch cards
// ---------------------------------------------------------------------------
type ScratchSymbol = { key: string; label: string; glyph: string; tone?: string; payout: number };

export function ScratchGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { cells?: number; minimumMatches?: number; symbols?: ScratchSymbol[] };
  const symbols = rules.symbols || [];
  const cells = rules.cells || 9;
  const minimum = rules.minimumMatches || 3;
  const symbolMap = useMemo(() => new Map(symbols.map((symbol) => [symbol.key, symbol])), [symbols]);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const cardSymbols = (outcome.symbols as string[] | undefined) || [];
  const winningKey = outcome.match as string | null | undefined;
  const [revealed, setRevealed] = useState<Set<number>>(new Set());

  useEffect(() => {
    setRevealed(new Set());
  }, [result]);

  const reveal = (index: number) => {
    if (!result) return;
    setRevealed((current) => new Set(current).add(index));
  };
  const revealAll = () => setRevealed(new Set(Array.from({ length: cells }, (_, index) => index)));
  const covered = (outcome.counts as Record<string, number> | undefined) || {};

  return (
    <div className="instant-v2 scratch-v2">
      <div className="special-stage">
        <div className="special-stage-top">
          <span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "PRINTING CARD" : result ? "CARD REVEALED" : "SCRATCH CARD"}</span>
          <span className="stage-note"><Sparkles size={13} /> {cells} cells · {minimum}+ of a kind wins</span>
        </div>
        <div className="scratch-card-v2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          {Array.from({ length: cells }, (_, index) => {
            const key = cardSymbols[index];
            const symbol = key ? symbolMap.get(key) : null;
            const isRevealed = Boolean(result) && revealed.has(index);
            const isWinner = Boolean(result) && key === winningKey;
            return (
              <button
                key={index}
                type="button"
                className={classNames("scratch-cell-v2", isRevealed && "revealed", isRevealed && isWinner && "win", symbol?.tone && `tone-${symbol.tone}`)}
                onClick={() => reveal(index)}
                disabled={!result || isRevealed || busy}
                aria-label={isRevealed && symbol ? symbol.label : `Scratch cell ${index + 1}`}
              >
                {isRevealed && symbol ? (
                  <><GameGlyph glyph={symbol.glyph} size={30} /><span>{symbol.label}</span></>
                ) : (
                  <><span className="scratch-cover">?</span><small>Scratch</small></>
                )}
              </button>
            );
          })}
        </div>
        <div className="scratch-controls">
          {result && revealed.size < cells && (
            <button type="button" className="text-btn" onClick={revealAll}><Sparkles size={13} /> Reveal all cells</button>
          )}
          {result && <span className="scratch-summary">{winningKey ? `${covered[winningKey] || 0}× ${symbolMap.get(winningKey)?.label || winningKey} — ${Number(outcome.multiplier).toFixed(2)}x` : "No matching trio on this card."}</span>}
        </div>
        {result && <ResultBanner result={result} gameName={game.name} />}
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Cards <strong>3 × 3</strong></span><span>Top prize <strong>{Math.max(...symbols.map((symbol) => symbol.payout))}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play()} className="game-action"><Sparkles size={18} /> {result ? "New card for" : "Buy card for"} {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Winning trios</span><strong>{symbols.filter((symbol) => symbol.payout > 0).length} symbols</strong></div>
          <div className="fact-note"><Check size={14} /> The best matching trio on the card pays. Scratch every cell to inspect the generated card.</div>
        </div>
      </div>
      {symbols.length > 0 && (
        <div className="slot-paytable scratch-paytable">
          <div className="slot-paytable-head"><span><Trophy size={14} /> Prize table</span><small>{minimum}+ matching symbols</small></div>
          <div className="slot-pay-grid">
            {symbols.filter((symbol) => symbol.payout > 0).map((symbol) => (
              <div key={symbol.key} className="slot-pay-row">
                <span className={classNames("slot-pay-glyph", `tone-${symbol.tone || "gold"}`)}><GameGlyph glyph={symbol.glyph} size={17} /></span>
                <span className="slot-pay-name">{symbol.label}</span>
                <span className="slot-pay-values"><b>{symbol.payout}×</b></span>
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Limbo Velocity
// ---------------------------------------------------------------------------
export function LimboGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { minTarget?: number; maxTarget?: number; houseEdge?: number };
  const minTarget = rules.minTarget || 1.2;
  const maxTarget = rules.maxTarget || 100;
  const [target, setTarget] = useState(2);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const clamped = Math.min(maxTarget, Math.max(minTarget, target));
  const resultValue = result ? Number(outcome.result) : null;
  const playedTarget = result ? Number(outcome.target) : clamped;
  const progress = resultValue ? Math.min(100, (Math.log(Math.max(1, resultValue)) / Math.log(1000)) * 100) : 0;
  const targetProgress = Math.min(100, (Math.log(Math.max(1, clamped)) / Math.log(1000)) * 100);

  return (
    <div className="instant-v2 limbo-v2">
      <div className="special-stage">
        <div className="special-stage-top">
          <span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "DRAWING MULTIPLIER" : result ? "RESULT LOCKED" : "SET YOUR TARGET"}</span>
          <span className="stage-note"><Zap size={13} /> Target {clamped.toFixed(2)}x</span>
        </div>
        <div className="limbo-display">
          <div className="limbo-result-value">{resultValue != null ? `${resultValue.toFixed(2)}x` : "—"}</div>
          <div className="limbo-bar">
            <span className="limbo-target-marker" style={{ left: `${targetProgress}%` }}><em>{clamped.toFixed(2)}x</em></span>
            {result && <span className="limbo-bar-fill" style={{ width: `${progress}%` }} />}
          </div>
          <div className="limbo-meta">
            <span>Target <strong>{playedTarget.toFixed(2)}x</strong></span>
            <span>Result <strong>{resultValue != null ? `${resultValue.toFixed(2)}x` : "—"}</strong></span>
            <span>Payout if hit <strong>{playedTarget.toFixed(2)}x</strong></span>
          </div>
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <label className="field compact-field">
            <span className="field-label">Target multiplier <em>{clamped.toFixed(2)}x</em></span>
            <input className="range" type="range" min={minTarget} max={maxTarget} step={0.1} value={clamped} onChange={(event) => setTarget(Number(event.target.value))} disabled={busy} />
          </label>
          <div className="inline-field">
            <input className="input" type="number" min={minTarget} max={maxTarget} step={0.1} value={target} onChange={(event) => setTarget(Number(event.target.value))} disabled={busy} aria-label="Target multiplier" />
            <span>x</span>
          </div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ target: clamped })} className="game-action"><ArrowUpRight size={18} /> Play Limbo for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Target range</span><strong>{minTarget}x – {maxTarget}x</strong></div>
          <div className="fact-note"><Target size={14} /> A single server draw decides the result. If it meets or exceeds your target, the target multiplier is paid.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tower Climb
// ---------------------------------------------------------------------------
export function TowerGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as { floors?: number; survivalPerFloor?: number; houseEdge?: number };
  const floors = rules.floors || 5;
  const survival = rules.survivalPerFloor || 0.72;
  const houseEdge = rules.houseEdge || 0.97;
  const [steps, setSteps] = useState(Math.min(3, floors));
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const chance = Math.pow(survival, steps);
  const potential = houseEdge / chance;
  const failedFloor = result && !result.win ? Number(outcome.failedFloor || 1) : null;

  return (
    <div className="instant-v2 tower-v2">
      <div className="special-stage">
        <div className="special-stage-top">
          <span className={classNames("stage-live", busy && "active")}><span className="live-pulse" /> {busy ? "CLIMBING" : result ? (result.win ? "TOWER CLEARED" : "TOWER COLLAPSED") : "CHOOSE YOUR CLIMB"}</span>
          <span className="stage-note"><Sparkles size={13} /> {Math.round(survival * 100)}% survival per floor</span>
        </div>
        <div className="tower-wrap">
          <div className="tower-floors">
            {Array.from({ length: floors }, (_, index) => index + 1).reverse().map((floor) => {
              const isTarget = floor <= steps;
              const collapsed = failedFloor != null && floor === failedFloor;
              const cleared = result?.win && isTarget;
              return (
                <div key={floor} className={classNames("tower-floor", isTarget && "target", collapsed && "collapsed", cleared && "cleared")}>
                  <span>Floor {floor}</span>
                  <em>{isTarget ? `${(houseEdge / Math.pow(survival, floor)).toFixed(2)}x` : "—"}</em>
                </div>
              );
            })}
          </div>
          <div className="tower-readout">
            <span>Floors attempted</span>
            <strong>{result ? `${outcome.steps}` : `${steps}`} / {floors}</strong>
            <small>{result ? (result.win ? `Cleared at ${Number(outcome.multiplier).toFixed(2)}x` : `Collapsed on floor ${failedFloor}`) : `Chance ${(chance * 100).toFixed(1)}% · pays ${potential.toFixed(2)}x`}</small>
          </div>
        </div>
        <div className="tower-buttons">
          {Array.from({ length: floors }, (_, index) => index + 1).map((floor) => (
            <button key={floor} className={classNames("tower-pick", steps === floor && "active", result && Number(outcome.steps) === floor && "played")} onClick={() => setSteps(floor)} disabled={busy}>
              {floor}
            </button>
          ))}
        </div>
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Floors <strong>{steps}</strong></span><span>Payout <strong>{potential.toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ steps })} className="game-action"><Sparkles size={18} /> Climb {steps} floor{steps === 1 ? "" : "s"} for {vc(stake)}</Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Success chance</span><strong>{(chance * 100).toFixed(1)}%</strong></div>
          <div className="fact-note"><Zap size={14} /> One decision per round: choose your floor count and let the server resolve the climb.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}
