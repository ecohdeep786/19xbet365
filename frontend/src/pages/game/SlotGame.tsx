import { useMemo } from "react";
import { Sparkles, Star, Zap } from "lucide-react";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";
import { GameGlyph } from "./GameGlyph";
import { ResultBanner, useInstantPlay } from "./InstantGames";

type SlotSymbol = {
  key: string;
  label: string;
  glyph: string;
  tone?: string;
  wild?: boolean;
  scatter?: boolean;
  pays: number[];
};

export function SlotGame(props: GameProps) {
  const { game, stake, setStake, balance } = props;
  const rules = (game.rules || {}) as {
    reels?: number; rows?: number; lines?: number[][]; symbols?: SlotSymbol[];
    wild?: string | null; scatter?: string | null;
    freeSpins?: { trigger: number; spins: number; multiplier: number } | null;
  };
  const symbols = useMemo(() => rules.symbols || [], [rules.symbols]);
  const symbolMap = useMemo(() => new Map(symbols.map((symbol) => [symbol.key, symbol])), [symbols]);
  const reels = Number(rules.reels || 3);
  const rows = Number(rules.rows || 3);
  const lineCount = rules.lines?.length || 0;
  const wildSymbol = symbols.find((symbol) => symbol.wild);
  const scatterSymbol = symbols.find((symbol) => symbol.scatter);
  const { busy, error, result, play } = useInstantPlay(game.id, props);
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const placeholder = useMemo(() => {
    const fallback = symbols.length ? symbols : [{ key: "star", glyph: "Star", label: "Star", tone: "gold", pays: [1] }];
    return Array.from({ length: rows }, (_, row) => Array.from({ length: reels }, (_, col) => fallback[(row * reels + col) % fallback.length].key));
  }, [rows, reels, symbols]);
  const grid = (outcome.grid as string[][] | undefined) || placeholder;
  const winCells = new Set<string>((outcome.winCells as string[] | undefined) || []);
  const spins = (outcome.spins as { type: string; win: number; scatterCount?: number }[] | undefined) || [];
  const baseSpins = spins.filter((spin) => spin.type === "base").length;
  const freeSpins = outcome.freeSpins as { triggered: boolean; count: number; multiplier: number; totalWin: number } | null | undefined;
  const winningLines = (outcome.lines as { line: number; symbol: string; label: string; count: number; payout: number }[] | undefined) || [];
  const genericSymbol = symbolMap.get("star") || symbols[0];

  const renderCell = (row: number, col: number) => {
    const key = grid?.[row]?.[col] || placeholder[row]?.[col] || genericSymbol?.key;
    const symbol = symbolMap.get(key) || genericSymbol;
    if (!symbol) return <span className="slot-cell" key={`${row}-${col}`} />;
    return (
      <span
        key={`${row}-${col}`}
        className={classNames(
          "slot-cell",
          `tone-${symbol.tone || "gold"}`,
          symbol.wild && "wild",
          symbol.scatter && "scatter",
          winCells.has(`${row}-${col}`) && "win"
        )}
        title={symbol.label}
        aria-label={symbol.wild ? `${symbol.label} (wild)` : symbol.scatter ? `${symbol.label} (scatter)` : symbol.label}
      >
        <GameGlyph glyph={symbol.glyph} size={reels >= 5 ? 26 : 34} />
        {symbol.wild && <em>WILD</em>}
      </span>
    );
  };

  return (
    <div className="slots-game slots-v2">
      <div className="slots-stage">
        <div className="slot-stage-head">
          <span className={classNames("stage-live", busy && "active")}>
            <span className="live-pulse" /> {busy ? "REELS SPINNING" : result ? (freeSpins?.triggered ? "BONUS COMPLETE" : "REELS SETTLED") : "READY"}
          </span>
          <div className="slot-badges">
            <span className="slot-chip">{reels}×{rows} reels</span>
            <span className="slot-chip">{lineCount} paylines</span>
            {rules.freeSpins && <span className="slot-chip bonus"><Sparkles size={12} /> {rules.freeSpins.spins} free spins</span>}
            {result && baseSpins + (freeSpins?.count || 0) > 1 && <span className="slot-chip">{spins.length} spins played</span>}
          </div>
        </div>
        <div className="slot-machine slot-machine-v2">
          <div className="slot-machine-top">
            <span>{game.name.toUpperCase()}</span>
            <em>{reels} × {rows} · {lineCount} lines</em>
          </div>
          <div
            className={classNames("slot-grid-v2", reels >= 5 ? "reels-5" : reels === 4 ? "reels-4" : "reels-3", busy && "spinning", result && "settled")}
            style={{ gridTemplateColumns: `repeat(${reels}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: rows }, (_, row) => Array.from({ length: reels }, (_, col) => renderCell(row, col)))}
          </div>
          <div className="slot-strip">
            <span><Star size={13} /> {wildSymbol ? `${wildSymbol.label} wild substitutes on every payline` : "No wild on this reel set"}</span>
            {scatterSymbol && rules.freeSpins && (
              <span><Sparkles size={13} /> {rules.freeSpins.trigger}+ {scatterSymbol.label} → {rules.freeSpins.spins} free spins at {rules.freeSpins.multiplier}x</span>
            )}
          </div>
        </div>
        {freeSpins?.triggered && (
          <div className="slot-bonus-strip">
            <strong>{freeSpins.count} free spins @ {freeSpins.multiplier}x</strong>
            <span>Bonus win {freeSpins.totalWin.toFixed(2)}x · total {Number(outcome.multiplier || 0).toFixed(2)}x</span>
          </div>
        )}
        {result && (
          <div className="slot-win-lines">
            {winningLines.length ? winningLines.slice(0, 8).map((line) => (
              <span key={`${line.line}-${line.symbol}`} className="slot-win-chip">
                <Zap size={12} /> Line {line.line} · {line.count}× {line.label} · {line.payout.toFixed(2)}x
              </span>
            )) : <span className="slot-win-empty">No paying line on the final spin.</span>}
          </div>
        )}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row">
            <span>Lines <strong>{lineCount}</strong></span>
            <span>Top symbol <strong>{Number(genericSymbol?.pays?.[genericSymbol?.pays.length - 1] || 0).toFixed(2)}x</strong></span>
          </div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play()} className="game-action">
            <Sparkles size={18} /> Spin for {vc(stake)}
          </Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Reels</span><strong>{reels} × {rows}</strong></div>
          <div><span>Paylines</span><strong>{lineCount} fixed</strong></div>
          <div className="fact-note"><Zap size={14} /> Wins pay from the leftmost reel. Every spin is generated and settled on the server.</div>
        </div>
      </div>
      {symbols.length > 0 && (
        <div className="slot-paytable">
          <div className="slot-paytable-head">
            <span><CoinsMark /> Paytable</span>
            <small>{wildSymbol ? `${wildSymbol.label} wild` : "Line pays"}{scatterSymbol && rules.freeSpins ? ` · ${scatterSymbol.label} scatter` : ""}</small>
          </div>
          <div className="slot-pay-grid">
            {symbols.map((symbol) => (
              <div key={symbol.key} className={classNames("slot-pay-row", symbol.wild && "wild", symbol.scatter && "scatter")}>
                <span className={classNames("slot-pay-glyph", `tone-${symbol.tone || "gold"}`)}><GameGlyph glyph={symbol.glyph} size={17} /></span>
                <span className="slot-pay-name">
                  {symbol.label}
                  {symbol.wild && <em>Wild</em>}
                  {symbol.scatter && <em>Scatter</em>}
                </span>
                <span className="slot-pay-values">
                  {symbol.scatter
                    ? (rules.freeSpins ? `${rules.freeSpins.trigger}+ → ${rules.freeSpins.spins} FS` : "—")
                    : symbol.pays.map((pay, index) => (
                      <b key={index} title={`${index + 3} of a kind`}>{index + 3}OAK {pay}×</b>
                    ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

function CoinsMark() {
  return <Star size={14} />;
}
