import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Coins, ReceiptText, ShieldCheck, Trash2, X } from "lucide-react";
import { useAuth } from "../state/AuthContext";
import { useBetSlip, type BetMode } from "../state/BetSlipContext";
import { useToast } from "../state/ToastContext";
import { api } from "../lib/api";
import type { Bet } from "../types";
import { Badge, Button } from "./UI";
import { classNames, dateTime, vc } from "../lib/format";
import { useDialog } from "../lib/useDialog";
import { SELECTION_LABELS, SELECTION_SHORT, selectionDisplayName } from "../lib/markets";

function chooseCount(n: number, k: number) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) result = (result * (n - index + 1)) / index;
  return Math.round(result);
}

export function betTypeLabel(bet: Pick<Bet, "type" | "system_size" | "system_legs" | "selections">) {
  if (bet.type === "system") return `${bet.system_size || 2}/${bet.system_legs || bet.selections.length} system`;
  if (bet.type === "acca") return `${bet.selections.length}-fold accumulator`;
  return "Single bet";
}

export function BetSlipDrawer() {
  const {
    selections, open, setOpen, removeSelection, clear, stake, setStake,
    totalOdds, totalStake, potentialReturn, betCount, mode, systemSize, setBetMode, setSystemSize,
    placeBet, busy
  } = useBetSlip();
  const { user, updateUser } = useAuth();
  const { push } = useToast();
  const panelRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<"slip" | "open">("slip");
  const [openBets, setOpenBets] = useState<Bet[]>([]);
  const [betsLoading, setBetsLoading] = useState(false);
  const [betsError, setBetsError] = useState<string | null>(null);
  const [confirmBet, setConfirmBet] = useState<Bet | null>(null);
  const [cashoutBusy, setCashoutBusy] = useState<string | null>(null);
  useDialog(open, () => setOpen(false), panelRef);

  const loadOpenBets = useCallback(async (quiet = false) => {
    if (!user) { setOpenBets([]); return; }
    if (!quiet) setBetsLoading(true);
    try {
      const data = await api.bets("open");
      setOpenBets(data.bets);
      setBetsError(null);
    } catch (error) {
      if (!quiet) setBetsError(error instanceof Error ? error.message : "Could not load your open bets.");
    } finally {
      if (!quiet) setBetsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!open || tab !== "open" || !user) return;
    void loadOpenBets();
    const timer = window.setInterval(() => { void loadOpenBets(true); }, 15000);
    const onUpdated = () => { void loadOpenBets(true); };
    window.addEventListener("19x:bets-updated", onUpdated);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("19x:bets-updated", onUpdated);
    };
  }, [open, tab, user, loadOpenBets]);

  useEffect(() => {
    if (tab === "slip") setConfirmBet(null);
  }, [tab]);

  if (!open) return null;
  const multipleBets = betCount > 1;
  const systemOptions = Array.from({ length: Math.max(0, selections.length - 2) }, (_, index) => index + 2)
    .filter((size) => chooseCount(selections.length, size) <= 30);
  const insufficient = Boolean(user && totalStake > user.balance);

  const confirmCashout = async (bet: Bet) => {
    setCashoutBusy(bet.id);
    try {
      const data = await api.cashOutBet(bet.id);
      updateUser({ balance: data.balance });
      push(data.message, "success", "Bet cashed out");
      setConfirmBet(null);
      await loadOpenBets(true);
      window.dispatchEvent(new CustomEvent("19x:bets-updated"));
    } catch (error) {
      push(error instanceof Error ? error.message : "Could not cash out that bet.", "error");
    } finally {
      setCashoutBusy(null);
    }
  };

  const modeButton = (value: BetMode, label: string) => (
    <button
      key={value}
      type="button"
      className={classNames("slip-mode-btn", mode === value && "active")}
      onClick={() => setBetMode(value)}
      aria-pressed={mode === value}
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }} />
      <aside className="bet-slip" role="dialog" aria-modal="true" aria-labelledby="bet-slip-title" ref={panelRef}>
        <div className="bet-slip-head">
          <div>
            <span className="eyebrow">Your selections</span>
            <h2 id="bet-slip-title">Bet slip <em>{selections.length}</em></h2>
          </div>
          <div className="bet-slip-head-actions">
            {tab === "slip" && selections.length > 0 && <button className="text-btn" onClick={clear}>Clear</button>}
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close bet slip"><X size={18} /></button>
          </div>
        </div>
        {user && (
          <div className="slip-tabs" role="tablist" aria-label="Bet slip views">
            <button type="button" role="tab" aria-selected={tab === "slip"} className={classNames("slip-tab", tab === "slip" && "active")} onClick={() => setTab("slip")}>
              Bet slip {selections.length > 0 && <span>{selections.length}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === "open"} className={classNames("slip-tab", tab === "open" && "active")} onClick={() => setTab("open")}>
              My open bets
            </button>
          </div>
        )}
        <div className="bet-slip-body">
          {tab === "open" && user ? (
            <div className="slip-open-bets">
              {betsLoading ? (
                <div className="slip-empty"><h3>Loading open bets…</h3></div>
              ) : betsError ? (
                <div className="slip-empty">
                  <h3>Could not load open bets</h3>
                  <p>{betsError}</p>
                  <Button variant="secondary" size="sm" onClick={() => loadOpenBets()}>Try again</Button>
                </div>
              ) : !openBets.length ? (
                <div className="slip-empty">
                  <span className="slip-empty-icon"><ReceiptText size={26} /></span>
                  <h3>No open bets</h3>
                  <p>Place a single, accumulator, multiple singles or system bet and it appears here with live cash-out offers.</p>
                  <Button variant="secondary" size="sm" onClick={() => setTab("slip")}>Back to bet slip</Button>
                </div>
              ) : (
                openBets.map((bet) => (
                  <article className="slip-open-bet" key={bet.id}>
                    <div className="slip-open-bet-head">
                      <div>
                        <Badge tone="cyan">OPEN</Badge>
                        <strong>{betTypeLabel(bet)}</strong>
                        <small>{dateTime(bet.placed_at)}</small>
                      </div>
                      <span className="slip-open-bet-ref">#{bet.id.slice(0, 6).toUpperCase()}</span>
                    </div>
                    <div className="slip-open-bet-selections">
                      {bet.selections.map((selection) => (
                        <div key={selection.id || `${selection.matchId}-${selection.selection}`}>
                          <span>{selection.selectionLabel || `${selection.homeTeam} vs ${selection.awayTeam}`}</span>
                          <strong>{Number(selection.odds).toFixed(2)}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="slip-open-bet-numbers">
                      <span>Stake <strong>{vc(bet.stake)}</strong></span>
                      <span>Return <strong>{vc(bet.potential_return)}</strong></span>
                    </div>
                    {confirmBet?.id === bet.id ? (
                      <div className="slip-cashout-confirm">
                        <span>Cash out now for <strong>{vc(bet.cashOut?.value || 0)}</strong>? The bet closes immediately and the wallet is credited.</span>
                        <div>
                          <Button variant="lime" size="sm" loading={cashoutBusy === bet.id} onClick={() => confirmCashout(bet)}>Confirm cash out</Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirmBet(null)}>Keep bet</Button>
                        </div>
                      </div>
                    ) : bet.cashOut?.available ? (
                      <div className="slip-cashout-row">
                        <span>Cash-out offer <strong>{vc(bet.cashOut.value)}</strong></span>
                        <Button variant="lime" size="sm" onClick={() => setConfirmBet(bet)}>Cash out</Button>
                      </div>
                    ) : (
                      <span className="slip-cashout-note">{bet.cashOut?.reason || "Cash out is not available for this bet right now."}</span>
                    )}
                  </article>
                ))
              )}
            </div>
          ) : (
            <>
              {!selections.length && (
                <div className="slip-empty">
                  <span className="slip-empty-icon"><ReceiptText size={26} /></span>
                  <h3>Your slip is waiting</h3>
                  <p>Tap any odds button across the sportsbook to build a single, accumulator, multiple singles or system bet.</p>
                  <Link to="/sports" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>Browse sports <ArrowRight size={15} /></Link>
                </div>
              )}
              {selections.map((selection) => (
                <div className="slip-selection" key={selection.matchId}>
                  <div className="slip-selection-copy">
                    <span className="slip-league">{selection.league}</span>
                    <strong>{selection.selectionName || selectionDisplayName(selection.selection, selection.matchLabel)}</strong>
                    <small>{selection.marketLabel || SELECTION_LABELS[selection.selection]} · {selection.matchLabel}</small>
                  </div>
                  <div className="slip-selection-side">
                    <span className={classNames("slip-pick", selection.selection, SELECTION_SHORT[selection.selection].length > 2 && "wide")}>{SELECTION_SHORT[selection.selection]}</span>
                    <strong>{selection.odds.toFixed(2)}</strong>
                    <button className="icon-btn tiny" onClick={() => removeSelection(selection.matchId)} aria-label="Remove selection"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
              {selections.length > 0 && (
                <>
                  {selections.length > 1 && (
                    <div className="slip-modes">
                      <div className="slip-modes-row" role="group" aria-label="Bet type">
                        {modeButton("acca", "Accumulator")}
                        {modeButton("singles", "Multiple singles")}
                        {systemOptions.length > 0 && modeButton("system", "System")}
                      </div>
                      {mode === "system" && (
                        <div className="slip-system-sizes" role="group" aria-label="System size">
                          {systemOptions.map((size) => (
                            <button
                              key={size}
                              type="button"
                              className={classNames("slip-size-btn", systemSize === size && "active")}
                              onClick={() => setSystemSize(size)}
                              aria-pressed={systemSize === size}
                            >
                              {size}/{selections.length} <small>{chooseCount(selections.length, size)} bets</small>
                            </button>
                          ))}
                        </div>
                      )}
                      <span className="slip-mode-note">
                        {mode === "acca" && `${selections.length} selections combined into one ticket`}
                        {mode === "singles" && `${selections.length} separate single bets at the stake below`}
                        {mode === "system" && `${betCount} combination tickets · every winning combination pays`}
                      </span>
                    </div>
                  )}
                  <div className="slip-stake">
                    <label htmlFor="slip-stake">{multipleBets ? "Stake per bet" : "Stake"}</label>
                    <div className="stake-input">
                      <Coins size={16} />
                      <input
                        id="slip-stake"
                        type="number"
                        data-autofocus
                        min={10}
                        max={5000}
                        step={10}
                        value={stake || ""}
                        onChange={(event) => setStake(Number(event.target.value))}
                      />
                      <span>INR</span>
                    </div>
                    <div className="quick-stakes">
                      {[50, 100, 250, 500].map((amount) => (
                        <button key={amount} className={stake === amount ? "active" : ""} onClick={() => setStake(amount)}>{amount}</button>
                      ))}
                      <button onClick={() => setStake(Math.min(5000, Math.floor((user?.balance || 0) / Math.max(1, betCount))))}>Max</button>
                    </div>
                  </div>
                  <div className="slip-summary">
                    {(mode === "single" || mode === "acca") && <div><span>Total odds</span><strong>{totalOdds.toFixed(2)}</strong></div>}
                    {multipleBets && <div><span>Bets</span><strong>{betCount}</strong></div>}
                    {multipleBets && <div><span>Total stake</span><strong>{vc(totalStake)}</strong></div>}
                    <div>
                      <span>{mode === "system" ? "Max return" : mode === "singles" ? "Total potential" : "Potential return"}</span>
                      <strong className="lime-text">{vc(potentialReturn)}</strong>
                    </div>
                  </div>
                  {!user && (
                    <div className="slip-signin">
                      <ShieldCheck size={17} />
                      <div><strong>Sign in to place your bet</strong><span>Real money. Real server records.</span></div>
                      <Link to="/login" onClick={() => setOpen(false)}>Sign in</Link>
                    </div>
                  )}
                  {insufficient && (
                    <div className="slip-low-balance">
                      <Coins size={16} />
                      <div><strong>Insufficient balance</strong><span>Your balance is {vc(user?.balance || 0)}; the total stake is {vc(totalStake)}. Add money via QR to top up.</span></div>
                      <Link to="/account/deposit" onClick={() => setOpen(false)}>Deposit QR</Link>
                    </div>
                  )}
                  <Button variant="lime" size="lg" loading={busy} onClick={placeBet} className="slip-place" disabled={insufficient}>
                    {insufficient ? "Add money to place bet" : multipleBets ? `Place ${betCount} bets` : "Place bet"} <ArrowRight size={17} />
                  </Button>
                  <p className="slip-disclaimer">19X Sports events are priced by 19X and settle in your INR wallet from verified deposits. Cash out is available on eligible open tickets before settlement.</p>
                </>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
