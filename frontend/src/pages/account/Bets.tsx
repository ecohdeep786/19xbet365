import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock3, Coins, ReceiptText, Ticket, Trophy, XCircle, Zap } from "lucide-react";
import { api } from "../../lib/api";
import type { Bet } from "../../types";
import { useAuth } from "../../state/AuthContext";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Segmented, Skeleton } from "../../components/UI";
import { classNames, dateTime, vc } from "../../lib/format";
import { SELECTION_SHORT } from "../../lib/markets";

const TABS = [
  { value: "all", label: "All bets" },
  { value: "open", label: "Open" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "cashed_out", label: "Cashed out" }
];

function betTypeLabel(bet: Bet) {
  if (bet.type === "system") return `${bet.system_size || 2}/${bet.system_legs || bet.selections.length} system bet`;
  if (bet.type === "acca") return `${bet.selections.length}-fold accumulator`;
  return "Single bet";
}

function statusLabel(status: Bet["status"]) {
  if (status === "open") return "OPEN";
  if (status === "won") return "WON";
  if (status === "cashed_out") return "CASHED OUT";
  if (status === "void") return "VOID / REFUNDED";
  return "LOST";
}

export function AccountBets() {
  const { updateUser, refresh } = useAuth();
  const { push } = useToast();
  const [bets, setBets] = useState<Bet[]>([]);
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmBet, setConfirmBet] = useState<Bet | null>(null);
  const [cashoutBusy, setCashoutBusy] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await api.bets();
      setBets(data.bets);
      setError(null);
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : "Could not load your bets.");
    } finally { if (!quiet) setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 15000);
    const onUpdated = () => { void load(true); };
    window.addEventListener("19x:bets-updated", onUpdated);
    window.addEventListener("19x:bet-settled", onUpdated);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("19x:bets-updated", onUpdated);
      window.removeEventListener("19x:bet-settled", onUpdated);
    };
  }, [load]);

  const confirmCashout = async (bet: Bet) => {
    setCashoutBusy(bet.id);
    try {
      const data = await api.cashOutBet(bet.id);
      updateUser({ balance: data.balance });
      push(data.message, "success", "Bet cashed out");
      setConfirmBet(null);
      await load(true);
      void refresh();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not cash out this bet.", "error");
    } finally {
      setCashoutBusy(null);
    }
  };

  const filtered = useMemo(() => {
    if (tab === "all") return bets;
    if (tab === "cashed_out") return bets.filter((bet) => bet.status === "cashed_out");
    return bets.filter((bet) => bet.status === tab);
  }, [bets, tab]);
  const open = bets.filter((bet) => bet.status === "open");
  const returned = bets.filter((bet) => ["won", "cashed_out"].includes(bet.status));
  const totalStake = bets.reduce((sum, bet) => sum + bet.stake, 0);
  const totalReturn = bets.reduce((sum, bet) => sum + bet.payout, 0);

  return (
    <div className="account-subpage">
      <div className="subpage-head">
        <span className="eyebrow">Sportsbook</span>
        <h2>My bets</h2>
        <p>Every sports bet is recorded here with selections, locked odds, settlement state and live cash-out offers on eligible open tickets.</p>
      </div>
      <div className="bet-summary-grid">
        <div className="panel summary-tile"><span><Ticket size={15} /> Open bets</span><strong>{open.length}</strong><small>Eligible tickets show a cash-out offer</small></div>
        <div className="panel summary-tile"><span><Trophy size={15} /> Won &amp; cashed out</span><strong>{returned.length}</strong><small>{vc(totalReturn, { compact: true })} returned</small></div>
        <div className="panel summary-tile"><span><ReceiptText size={15} /> Total staked</span><strong>{vc(totalStake, { compact: true })}</strong><small>{bets.length} lifetime bets · singles, accas &amp; systems</small></div>
      </div>
      <div className="panel bets-panel">
        <div className="bets-toolbar">
          <div className="panel-head"><span><Ticket size={15} /> Bet history</span><Badge tone="outline">INR</Badge></div>
          <Segmented size="sm" value={tab} onChange={setTab} options={TABS} />
        </div>
        {loading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={() => load()} /> : filtered.length === 0 ? (
          <EmptyState icon={<Ticket size={22} />} title="No bets in this view" body={tab === "cashed_out" ? "Cash out an eligible open ticket and it appears here." : "Build a slip from the sportsbook and place a single, accumulator, multiple singles or system bet."} action={<Link to="/sports" className="btn btn-secondary btn-sm">Open sportsbook <ArrowRight size={15} /></Link>} />
        ) : (
          <div className="bet-list">
            {filtered.map((bet) => {
              const status = bet.status;
              const isSettled = status !== "open";
              const returnValue = status === "open" ? bet.potential_return : status === "lost" ? 0 : bet.payout;
              const returnLabel = status === "open" ? "Potential return" : status === "won" ? "Return" : status === "cashed_out" ? "Cashed out" : status === "void" ? "Refunded" : "Return";
              return (
                <article className={classNames("bet-card", status === "cashed_out" && "is-cashed-out")} key={bet.id}>
                  <div className="bet-card-head">
                    <div>
                      <span className={classNames("bet-status", status)}>
                        {status === "open" ? <><Clock3 size={12} /> OPEN</> : status === "won" ? <><Trophy size={12} /> WON</> : status === "cashed_out" ? <><Zap size={12} /> CASHED OUT</> : <><XCircle size={12} /> {statusLabel(status)}</>}
                      </span>
                      <strong>{betTypeLabel(bet)}</strong>
                      <span>{dateTime(bet.placed_at)}</span>
                    </div>
                    <div className="bet-head-numbers">
                      <span>Stake <strong>{vc(bet.stake)}</strong></span>
                      <span>Total odds <strong>{Number(bet.total_odds).toFixed(2)}</strong></span>
                      <span>{returnLabel} <strong className={status === "won" || status === "cashed_out" ? "lime-text" : ""}>{vc(returnValue)}</strong></span>
                    </div>
                  </div>
                  <div className="bet-selections">
                    {bet.selections.map((selection) => (
                      <div className="bet-selection" key={selection.id || `${selection.matchId}-${selection.selection}`}>
                        <div>
                          <span className="selection-league">{selection.league || selection.sport || "19X Sports event"}</span>
                          <strong>{selection.selectionLabel || `${selection.homeTeam} vs ${selection.awayTeam}`}</strong>
                          <span className="selection-match">{selection.homeTeam && selection.awayTeam ? `${selection.homeTeam} vs ${selection.awayTeam}` : selection.matchId}</span>
                        </div>
                        <div className="selection-side">
                          <span className={classNames("slip-pick", selection.selection, SELECTION_SHORT[selection.selection].length > 2 && "wide")}>{SELECTION_SHORT[selection.selection] || selection.selection}</span>
                          <strong>{Number(selection.odds).toFixed(2)}</strong>
                          {selection.result && <em className={`selection-result ${selection.result}`}>{selection.result}</em>}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="bet-card-foot">
                    <span>
                      {status === "open" ? "Settlement is applied when every selection is resolved." : status === "won" ? `Paid ${vc(bet.payout)} to your wallet.` : status === "cashed_out" ? `Cashed out early for ${vc(bet.payout)}${bet.cashout_at || bet.settled_at ? ` on ${dateTime(bet.cashout_at || bet.settled_at)}` : ""}.` : status === "void" ? `Voided and ${vc(bet.payout)} returned to your wallet.` : "This bet did not win."}
                    </span>
                    <span className="bet-id">Ref {bet.id.slice(0, 8).toUpperCase()}</span>
                  </div>
                  {status === "open" && (
                    confirmBet?.id === bet.id ? (
                      <div className="bet-cashout-confirm">
                        <div><Coins size={16} /><span>Cash out this ticket now for <strong>{vc(bet.cashOut?.value || 0)}</strong>? It closes immediately and the wallet is credited.</span></div>
                        <div className="bet-cashout-actions">
                          <Button variant="lime" size="sm" loading={cashoutBusy === bet.id} onClick={() => confirmCashout(bet)}>Confirm cash out</Button>
                          <Button variant="secondary" size="sm" onClick={() => setConfirmBet(null)}>Keep bet</Button>
                        </div>
                      </div>
                    ) : bet.cashOut?.available ? (
                      <div className="bet-cashout-row">
                        <span><Zap size={14} /> Cash-out offer <strong>{vc(bet.cashOut.value)}</strong> <small>Live value moves with the match state</small></span>
                        <Button variant="lime" size="sm" onClick={() => setConfirmBet(bet)}>Cash out {vc(bet.cashOut.value)}</Button>
                      </div>
                    ) : (
                      <div className="bet-cashout-note">{bet.cashOut?.reason || "Cash out is not available for this bet right now."}</div>
                    )
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
      <div className="account-fineprint">19X Sports events are priced by 19X; stakes settle in your INR wallet from your verified deposit balance. Cash-out values are offered by 19X and lock in the displayed amount when confirmed.</div>
    </div>
  );
}
