import { useEffect, useState } from "react";
import { CalendarDays, ShieldCheck, Trophy, Zap } from "lucide-react";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";
import { ResultBanner, useInstantPlay } from "./InstantGames";

type RuleRunner = { id: number; name: string; odds: number };
type RuleFixture = {
  id: string;
  league?: string;
  kickoff?: string;
  home: { name: string; strength?: number };
  away: { name: string; strength?: number };
  odds?: Record<string, number>;
};

export function VirtualGame(props: GameProps) {
  const rules = (props.game.rules || {}) as Record<string, any>;
  if (rules.kind === "match") return <VirtualMatch {...props} rules={rules} />;
  return <VirtualRace {...props} rules={rules} />;
}

function VirtualRace({ game, stake, setStake, balance, onBalance, onSettled, rules }: GameProps & { rules: Record<string, any> }) {
  const runners: RuleRunner[] = rules.runners || [];
  const [runner, setRunner] = useState(0);
  const [racing, setRacing] = useState(false);
  const { busy, error, result, play } = useInstantPlay(game.id, { game, stake, setStake, balance, onBalance, onSettled });
  return <RaceView {...{ game, stake, setStake, balance, runners, runner, setRunner, racing, setRacing, busy, error, result, play, rules }} />;
}

function RaceView({
  game, stake, setStake, balance, runners, runner, setRunner, racing, setRacing, busy, error, result, play, rules
}: {
  game: GameProps["game"]; stake: number; setStake: (value: number) => void; balance: number;
  runners: RuleRunner[]; runner: number; setRunner: (value: number) => void;
  racing: boolean; setRacing: (value: boolean) => void;
  busy: boolean; error: string | null; result: ReturnType<typeof useInstantPlay>["result"];
  play: ReturnType<typeof useInstantPlay>["play"]; rules: Record<string, any>;
}) {
  useEffect(() => {
    if (!result) return;
    setRacing(true);
    const timer = window.setTimeout(() => setRacing(false), 1900);
    return () => window.clearTimeout(timer);
  }, [result, setRacing]);

  const outcome = (result?.outcome || {}) as Record<string, any>;
  const order = (outcome.finishOrder as number[] | undefined) || [];
  const winner = result ? Number(outcome.winner) : null;
  const count = runners.length;
  if (!count) return <div className="game-error">This virtual event is not configured.</div>;
  const selected = runners[Math.min(runner, count - 1)];

  return (
    <div className="virtual-game virtual-race">
      <div className="virtual-stage race-stage">
        <div className="virtual-top">
          <span className={classNames("stage-live", racing && "active")}>
            <span className="live-pulse" /> {racing ? "RACE IN PROGRESS" : result ? "PHOTO FINISH" : "PICK YOUR RUNNER"}
          </span>
          <span className="stage-note"><Trophy size={13} /> {rules.label || `${count} virtual runners`}</span>
        </div>
        <div className="race-track">
          {runners.map((entry, index) => {
            const finishIndex = order.indexOf(index);
            const progress = !result ? 8 + ((index * 13) % 24) : racing ? 18 + ((index * 31) % 42) : Math.max(8, 96 - Math.max(0, finishIndex) * 8);
            return (
              <div key={entry.id} className={classNames("race-lane", winner === index && !racing && result && "winner", runner === index && "selected")}>
                <span className="lane-number">{index + 1}</span>
                <span className="lane-name">{entry.name}</span>
                <div className="lane-track">
                  <span className="lane-progress" style={{ width: `${progress}%`, transition: `width ${racing ? 0.4 : 1.4}s ease` }} />
                  <span className="lane-runner" style={{ left: `${progress}%`, transition: `left ${racing ? 0.4 : 1.4}s ease` }} />
                </div>
                <span className="lane-odds">{entry.odds.toFixed(2)}x</span>
                <button className={classNames("lane-pick", runner === index && "active")} onClick={() => setRunner(index)} disabled={busy || racing} aria-label={`Pick ${entry.name}`}>
                  {runner === index ? "PICKED" : "PICK"}
                </button>
              </div>
            );
          })}
        </div>
        {result && !racing && (
          <p className={result.win ? "result-win" : "result-loss"}>
            {result.win
              ? `${runners[winner!]?.name || "Your pick"} won — your pick paid ${vc(result.payout)}.`
              : `${runners[winner!]?.name || "Winner"} won — your pick finished ${order.indexOf(runner) + 1} of ${count}.`}
          </p>
        )}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || racing}>
          <div className="chance-row"><span>Runner <strong>{selected.name}</strong></span><span>Pays <strong>{selected.odds.toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy || racing} onClick={() => play({ runner })} className="game-action">
            <Zap size={18} /> Race for {vc(stake)}
          </Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Runners</span><strong>{count}</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> The server generates the official finishing order. The track animation replays that recorded result.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

function VirtualMatch({ game, stake, setStake, balance, onBalance, onSettled, rules }: GameProps & { rules: Record<string, any> }) {
  const fixtures: RuleFixture[] = rules.fixtures || [];
  const markets: string[] = rules.markets || ["home", "away"];
  const [fixtureIndex, setFixtureIndex] = useState(0);
  const [bet, setBet] = useState(markets[0] || "home");
  const { busy, error, result, play } = useInstantPlay(game.id, { game, stake, setStake, balance, onBalance, onSettled });
  const fixture = fixtures[Math.min(fixtureIndex, Math.max(0, fixtures.length - 1))];
  const odds = fixture?.odds || {};
  const outcome = (result?.outcome || {}) as Record<string, any>;
  const sport = String(rules.sport || "football");
  if (!fixture) return <div className="game-error">This virtual fixture list is not configured.</div>;
  const selectionLabel = bet === "home" ? fixture.home.name : bet === "away" ? fixture.away.name : "Draw";
  const selectedOdds = Number(odds[bet] || 0);
  const marketLabel = (market: string) => market === "home" ? fixture.home.name : market === "away" ? fixture.away.name : "Draw";

  const chooseFixture = (index: number) => {
    setFixtureIndex(index);
    if (!(markets.includes(bet))) setBet(markets[0]);
  };

  return (
    <div className={classNames("virtual-game virtual-match", `sport-${sport}`)}>
      <div className="virtual-stage match-stage">
        <div className="virtual-top">
          <span className={classNames("stage-live", busy && "active")}>
            <span className="live-pulse" /> {busy ? "SIMULATING" : result ? "RESULT CONFIRMED" : "PICK A FIXTURE"}
          </span>
          <span className="stage-note"><CalendarDays size={13} /> {rules.leagues || `${fixtures.length} virtual fixtures`}</span>
        </div>
        <div className="virtual-fixtures">
          {fixtures.map((item, index) => (
            <button
              key={item.id}
              className={classNames("virtual-fixture-card", index === fixtureIndex && "active")}
              onClick={() => chooseFixture(index)}
              disabled={busy}
            >
              <small>{item.league || "Virtual league"}</small>
              <strong>{item.home.name}</strong>
              <span>vs</span>
              <strong>{item.away.name}</strong>
            </button>
          ))}
        </div>
        <div className="virtual-match-board">
          <div className="match-team">
            <span className="match-crest">{fixture.home.name.slice(0, 2).toUpperCase()}</span>
            <strong>{fixture.home.name}</strong>
            <small>Home</small>
          </div>
          <div className="match-versus">
            <span>{fixture.kickoff || "Virtual"}</span>
            <strong>VS</strong>
            <small>{rules.markets?.length === 3 ? "1X2 market" : "Moneyline"}</small>
          </div>
          <div className="match-team away">
            <span className="match-crest">{fixture.away.name.slice(0, 2).toUpperCase()}</span>
            <strong>{fixture.away.name}</strong>
            <small>Away</small>
          </div>
        </div>
        <div className="virtual-picks">
          {markets.map((market) => (
            <button
              key={market}
              className={classNames("virtual-pick", bet === market && "active")}
              onClick={() => setBet(market)}
              disabled={busy}
            >
              <span>{marketLabel(market)}</span>
              <strong>{(Number(odds[market]) || 0).toFixed(2)}x</strong>
            </button>
          ))}
        </div>
        {result && <MatchResult sport={sport} fixture={fixture} outcome={outcome} result={result} />}
        <ResultBanner result={result} gameName={game.name} />
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy}>
          <div className="chance-row"><span>Selection <strong>{selectionLabel}</strong></span><span>Pays <strong>{selectedOdds.toFixed(2)}x</strong></span></div>
          <Button variant="lime" size="lg" loading={busy} onClick={() => play({ fixture: fixtureIndex, bet })} className="game-action">
            <Zap size={18} /> Back {selectionLabel} for {vc(stake)}
          </Button>
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Fixtures</span><strong>{fixtures.length} simulated</strong></div>
          <div className="fact-note"><ShieldCheck size={14} /> Every fixture is simulated on the server from team strength ratings. Odds are calibrated to the simulated probabilities.</div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}

function MatchResult({
  sport, fixture, outcome, result
}: {
  sport: string;
  fixture: RuleFixture;
  outcome: Record<string, any>;
  result: NonNullable<ReturnType<typeof useInstantPlay>["result"]>;
}) {
  const selectedResult = (outcome.result || {}) as Record<string, any>;
  const bet = String(outcome.bet || "home");
  const betLabel = bet === "home" ? fixture.home.name : bet === "away" ? fixture.away.name : "Draw";
  if (sport === "football") {
    const events = (selectedResult.events as { minute: number; team: string }[] | undefined) || [];
    return (
      <div className="match-result-panel">
        <div className={classNames("scoreboard", result.win && "win")}>
          <div><small>Home</small><strong>{fixture.home.name}</strong></div>
          <span className="score-line">{selectedResult.homeGoals} <em>–</em> {selectedResult.awayGoals}</span>
          <div><small>Away</small><strong>{fixture.away.name}</strong></div>
          <p>Half-time {selectedResult.halfTime?.home ?? 0}–{selectedResult.halfTime?.away ?? 0} · {betLabel} {result.win ? `won ${result.multiplier.toFixed(2)}x` : "did not land"}</p>
        </div>
        <div className="goal-timeline">
          {events.length ? events.map((event, index) => (
            <span key={index} className={classNames("goal-event", event.team === "away" && "away")}>
              <b>{event.minute}&apos;</b> {event.team === "home" ? fixture.home.name : fixture.away.name}
            </span>
          )) : <span className="goal-empty">No goals in this simulation.</span>}
        </div>
        <MatchdayList results={outcome.results} />
      </div>
    );
  }
  if (sport === "basketball") {
    const quarters = (selectedResult.quarters as { quarter: number | string; home: number; away: number; overtime?: boolean }[] | undefined) || [];
    return (
      <div className="match-result-panel">
        <div className={classNames("scoreboard", result.win && "win")}>
          <div><small>Home</small><strong>{fixture.home.name}</strong></div>
          <span className="score-line">{selectedResult.homePoints} <em>–</em> {selectedResult.awayPoints}</span>
          <div><small>Away</small><strong>{fixture.away.name}</strong></div>
          <p>{betLabel} {result.win ? `won ${result.multiplier.toFixed(2)}x` : "did not win"}</p>
        </div>
        <div className="data-table-wrap">
          <table className="data-table quarter-table">
            <thead><tr><th>Team</th>{quarters.map((quarter) => <th key={quarter.quarter}>{quarter.overtime ? quarter.quarter : `Q${quarter.quarter}`}</th>)}<th>Total</th></tr></thead>
            <tbody>
              <tr><td><strong>{fixture.home.name}</strong></td>{quarters.map((quarter) => <td key={quarter.quarter}>{quarter.home}</td>)}<td><strong>{selectedResult.homePoints}</strong></td></tr>
              <tr><td><strong>{fixture.away.name}</strong></td>{quarters.map((quarter) => <td key={quarter.quarter}>{quarter.away}</td>)}<td><strong>{selectedResult.awayPoints}</strong></td></tr>
            </tbody>
          </table>
        </div>
        <MatchdayList results={outcome.results} />
      </div>
    );
  }
  const sets = (selectedResult.sets as { home: number; away: number; tiebreak?: boolean }[] | undefined) || [];
  return (
    <div className="match-result-panel">
      <div className={classNames("scoreboard", result.win && "win")}>
        <div><small>Home</small><strong>{fixture.home.name}</strong></div>
        <span className="score-line">{selectedResult.setsWon?.home} <em>–</em> {selectedResult.setsWon?.away}</span>
        <div><small>Away</small><strong>{fixture.away.name}</strong></div>
        <p>{betLabel} {result.win ? `won ${result.multiplier.toFixed(2)}x` : "did not win"}</p>
      </div>
      {sets.length > 0 && (
        <div className="tennis-sets">
          {sets.map((set, index) => (
            <span key={index} className="tennis-set">
              <small>Set {index + 1}{set.tiebreak ? " · TB" : ""}</small>
              <strong>{set.home}–{set.away}</strong>
            </span>
          ))}
        </div>
      )}
      <MatchdayList results={outcome.results} />
    </div>
  );
}

function MatchdayList({ results }: { results?: { id: string; home: string; away: string; score: string; winner: string }[] }) {
  if (!results?.length) return null;
  return (
    <div className="matchday-results">
      <span className="matchday-label">Matchday results</span>
      {results.map((entry) => (
        <div key={entry.id}><span>{entry.home}</span><strong>{entry.score}</strong><span>{entry.away}</span></div>
      ))}
    </div>
  );
}
