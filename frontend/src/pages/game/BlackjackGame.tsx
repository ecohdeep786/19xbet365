import { useState } from "react";
import { Coins, Copy, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { api } from "../../lib/api";
import { classNames, vc } from "../../lib/format";
import { Button } from "../../components/UI";
import type { BlackjackHandView, BlackjackResponse } from "../../types";
import type { GameProps } from "./types";
import { StakeBox } from "./StakeBox";

type Card = { rank: number; suit: string };

function rankLabel(rank: number) {
  return rank === 11 ? "J" : rank === 12 ? "Q" : rank === 13 ? "K" : rank === 14 ? "A" : String(rank);
}

function CardFace({ card }: { card: Card }) {
  const red = card.suit === "♥" || card.suit === "♦";
  return <span className={classNames("table-card", red && "red-suit")}>{rankLabel(card.rank)}{card.suit}</span>;
}

const RESULT_LABEL: Record<string, string> = {
  win: "Win",
  blackjack: "Blackjack",
  push: "Push",
  loss: "Loss",
  bust: "Bust",
  dealer_blackjack: "Dealer BJ"
};

const EMPTY_ACTIONS = { canHit: false, canStand: false, canDouble: false, canSplit: false };

export function BlackjackGame({ game, stake, setStake, balance, onBalance, onSettled }: GameProps) {
  const [phase, setPhase] = useState<"idle" | "open" | "settled">("idle");
  const [roundId, setRoundId] = useState<string | null>(null);
  const [hands, setHands] = useState<BlackjackHandView[]>([]);
  const [activeHand, setActiveHand] = useState(0);
  const [dealer, setDealer] = useState<Card[]>([]);
  const [dealerTotal, setDealerTotal] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [payout, setPayout] = useState(0);
  const [actions, setActions] = useState(EMPTY_ACTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyOpen = (data: BlackjackResponse, id?: string) => {
    if (id) setRoundId(id);
    setHands(data.hands);
    setActiveHand(data.activeHand ?? 0);
    setDealer(data.dealer);
    setDealerTotal(null);
    setMessage(data.message);
    setPayout(0);
    setActions(data.actions || EMPTY_ACTIONS);
    setPhase("open");
    onBalance(data.balance);
  };

  const applySettled = (data: BlackjackResponse) => {
    setHands(data.hands);
    setDealer(data.dealer);
    setDealerTotal(data.dealerTotal ?? null);
    setMessage(data.message);
    setPayout(data.payout || 0);
    setActions(EMPTY_ACTIONS);
    setPhase("settled");
    onBalance(data.balance);
    onSettled(data.message);
  };

  const deal = async () => {
    if (stake < 5) { setError("Stake must be at least 5 tokens."); return; }
    if (stake > balance) { setError("Your token balance is too low. Deposit tokens via QR to play."); return; }
    setBusy(true);
    setError(null);
    try {
      const data = await api.blackjackStart(stake);
      applyOpen(data, data.roundId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not deal a hand.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action: "hit" | "stand" | "double" | "split") => {
    if (!roundId) return;
    setBusy(true);
    setError(null);
    try {
      const call = action === "hit" ? api.blackjackHit
        : action === "stand" ? api.blackjackStand
          : action === "double" ? api.blackjackDouble
            : api.blackjackSplit;
      const data = await call(roundId);
      if (data.status === "settled") applySettled(data);
      else applyOpen(data, roundId);
    } catch (err) {
      const fallback = action === "hit" ? "Could not draw a card."
        : action === "stand" ? "Could not stand."
          : action === "double" ? "Could not double down."
            : "Could not split the hand.";
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const active = hands.find((hand) => hand.active) || hands.find((hand) => hand.index === activeHand) || hands[0];
  const activeBet = Number(active?.bet || 0);
  const canAffordExtra = balance >= activeBet;
  const showHands = hands.length > 0;

  return (
    <div className="table-game blackjack-game">
      <div className="table-stage">
        <div className="table-top">
          <span className="stage-live"><span className="live-pulse" /> BLACKJACK TABLE</span>
          <span className="stage-note"><ShieldCheck size={13} /> Server shoe · 6 decks · Blackjack pays 3:2</span>
        </div>
        <div className="table-felt blackjack-felt">
          <div className="bj-side">
            <span className="table-caption">Dealer {dealerTotal != null ? `· ${dealerTotal}` : dealer.length ? "· upcard" : ""}</span>
            <div className="table-cards">
              {dealer.map((card, index) => <CardFace card={card} key={`dealer-${index}`} />)}
              {phase === "open" && <span className="table-card hidden-card" aria-label="Hidden dealer card">?</span>}
            </div>
          </div>
          {showHands ? (
            <div className={classNames("bj-hands", hands.length > 1 && "multi")}>
              {hands.map((hand) => {
                const isActive = phase === "open" && (hand.active || hand.index === activeHand);
                return (
                  <div
                    className={classNames(
                      "bj-hand",
                      isActive && "active",
                      hand.done && phase === "open" && "done",
                      phase === "settled" && hand.result && `result-${hand.result}`
                    )}
                    key={`hand-${hand.index}`}
                  >
                    <span className="table-caption">
                      {hands.length > 1 ? `Hand ${hand.index + 1}` : "Your hand"} · {hand.total}
                      {hand.doubled ? " · Doubled" : hand.fromSplit ? " · Split" : ""}
                      {phase === "settled" && hand.result ? ` · ${RESULT_LABEL[hand.result] || hand.result}` : ""}
                    </span>
                    <div className="table-cards">
                      {hand.cards.map((card, index) => <CardFace card={card} key={`hand-${hand.index}-${index}`} />)}
                    </div>
                    <span className="bj-hand-bet">
                      Stake {vc(hand.bet)}
                      {phase === "settled" && hand.payout != null ? ` · Return ${vc(hand.payout)}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bj-side">
              <span className="table-caption">Your hand</span>
              <div className="table-cards">
                <span className="bj-empty">Deal to begin</span>
              </div>
            </div>
          )}
          {message && <p className={classNames("bj-message", phase === "settled" && payout > 0 && "win")}>{message}</p>}
        </div>
      </div>
      <div className="game-control-grid">
        <StakeBox stake={stake} setStake={setStake} balance={balance} disabled={busy || phase === "open"}>
          {phase === "open" ? (
            <div className="bj-actions">
              <Button variant="lime" size="lg" loading={busy} disabled={!actions.canHit} onClick={() => runAction("hit")} className="game-action"><Sparkles size={17} /> Hit</Button>
              <Button variant="secondary" size="lg" loading={busy} disabled={!actions.canStand} onClick={() => runAction("stand")} className="game-action bj-stand"><Coins size={17} /> Stand</Button>
              <Button variant="secondary" size="lg" loading={busy} disabled={!actions.canDouble || !canAffordExtra} onClick={() => runAction("double")} className="game-action"><TrendingUp size={17} /> Double</Button>
              <Button variant="secondary" size="lg" loading={busy} disabled={!actions.canSplit || !canAffordExtra} onClick={() => runAction("split")} className="game-action"><Copy size={17} /> Split</Button>
            </div>
          ) : (
            <Button variant="lime" size="lg" loading={busy} onClick={deal} className="game-action">
              <Sparkles size={18} /> {phase === "settled" ? "Deal again for" : "Deal hand for"} {vc(stake)}
            </Button>
          )}
        </StakeBox>
        <div className="game-facts">
          <div><span>Max win</span><strong>{game.maxWin}</strong></div>
          <div><span>Volatility</span><strong>{game.volatility}</strong></div>
          <div><span>Target RTP</span><strong>{game.rtp ? `${game.rtp}%` : "—"}</strong></div>
          <div><span>Rules</span><strong>Dealer stands on 17 · Double &amp; split (up to 4 hands) · Split aces get one card</strong></div>
        </div>
      </div>
      {error && <div className="game-error">{error}</div>}
    </div>
  );
}
