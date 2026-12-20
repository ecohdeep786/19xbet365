import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Coins, Download, Info, ShieldCheck, WalletCards } from "lucide-react";
import { api } from "../../lib/api";
import type { Transaction, WithdrawalConfig } from "../../types";
import { useAuth } from "../../state/AuthContext";
import { Badge, Button, EmptyState, ErrorState, Segmented, Skeleton } from "../../components/UI";
import { classNames, dateTime, vc } from "../../lib/format";

const TYPE_LABELS: Record<string, string> = {
  welcome_bonus: "Welcome allocation",
  promo_credit: "Promotion bonus",
  deposit: "QR token deposit",
  deposit_bonus: "Deposit bonus",
  withdrawal_request: "Withdrawal request",
  withdrawal_refund: "Withdrawal refund",
  withdrawal_paid: "Withdrawal paid",
  game_stake: "Game stake",
  game_win: "Game win",
  bet_stake: "Bet stake",
  bet_win: "Bet return",
  bet_refund: "Bet refund",
  admin_credit: "Adjustment",
  admin_debit: "Adjustment debit",
  referral_reward: "Referral reward",
  bonus_expiry: "Bonus expiry"
};

const FILTERS = [
  { value: "all", label: "All activity" },
  { value: "game", label: "Game rounds" },
  { value: "sports", label: "Sports bets" },
  { value: "bonus", label: "Bonuses" },
  { value: "adjustment", label: "Adjustments" }
];

export function AccountWallet() {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [withdrawalCfg, setWithdrawalCfg] = useState<WithdrawalConfig | null>(null);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (nextPage = 0, append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const [data, cfg] = await Promise.all([
        api.transactions(25, nextPage * 25),
        api.withdrawalConfig().catch(() => null)
      ]);
      setTransactions(append ? [...transactions, ...data.transactions] : data.transactions);
      setTotal(data.total);
      if (cfg) setWithdrawalCfg(cfg.config);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load wallet activity.");
    } finally { setLoading(false); setLoadingMore(false); }
  };

  useEffect(() => { setPage(0); load(0); }, [filter]);

  const filtered = useMemo(() => {
    if (filter === "all") return transactions;
    return transactions.filter((txn) => {
      if (filter === "game") return txn.type.startsWith("game_");
      if (filter === "sports") return txn.type.startsWith("bet_");
      if (filter === "bonus") return ["welcome_bonus", "promo_credit", "referral_reward"].includes(txn.type);
      if (filter === "adjustment") return txn.type.startsWith("admin_");
      return true;
    });
  }, [transactions, filter]);

  const credited = filtered.filter((txn) => txn.amount > 0).reduce((sum, txn) => sum + txn.amount, 0);
  const debited = filtered.filter((txn) => txn.amount < 0).reduce((sum, txn) => sum + Math.abs(txn.amount), 0);

  return (
    <div className="account-subpage">
      <div className="subpage-head">
        <span className="eyebrow">Wallet</span>
        <h2>Token wallet</h2>
        <p>A complete ledger of QR deposits, stakes, wins, bank withdrawals and platform adjustments.</p>
      </div>

      {(user?.balance || 0) <= 0 && (
        <div className="account-callout">
          <Info size={18} />
          <div>
            <strong>Your token wallet is empty.</strong>
            <span>Deposit tokens first using the internal payment QR to start playing. Paid amounts are credited 1:1 after verification.</span>
            <Link to="/account/deposit" className="text-btn">Open deposit QR</Link>
          </div>
        </div>
      )}

      <div className="wallet-hero panel">
        <div className="wallet-balance">
          <span>Available balance</span>
          <strong>{vc(user?.balance || 0)}</strong>
          <small><ShieldCheck size={13} /> 1 token = ₹1 · bank withdrawals after 3× wagering</small>
        </div>
        <div className="wallet-actions">
          <Link to="/account/deposit" className="btn btn-primary"><Download size={16} /> Add tokens</Link>
          <Link to="/account/withdraw" className="btn btn-secondary"><ArrowUpRight size={16} /> Withdraw</Link>
          <div className="wallet-disabled-note"><Info size={14} /><span>Internal QR deposits credit the paid amount 1:1 once verified. Bank withdrawals require 3× wagering, KYC and Master Admin approval.</span></div>
        </div>
      </div>

      {withdrawalCfg && (
        <div className="wallet-wager-strip panel">
          <div><span>Total deposited</span><strong>{vc(withdrawalCfg.wagering.deposited)}</strong></div>
          <div><span>Wagered so far</span><strong>{vc(withdrawalCfg.wagering.wagered)}</strong></div>
          <div><span>Required ({withdrawalCfg.wagerMultiplier}×)</span><strong>{vc(withdrawalCfg.wagering.required)}</strong></div>
          <div>
            <span>Withdrawal status</span>
            <strong>
              {withdrawalCfg.wagering.eligible
                ? "Unlocked"
                : withdrawalCfg.wagering.hasDeposit
                  ? `${vc(withdrawalCfg.wagering.remaining)} wagering left`
                  : "Deposit first"}
            </strong>
          </div>
          <Link to="/account/withdraw" className="text-btn">Withdrawal page <ArrowUpRight size={13} /></Link>
        </div>
      )}

      <div className="wallet-summary">
        <div><span><ArrowDownLeft size={15} /> Tokens in</span><strong className="lime-text">{vc(credited)}</strong></div>
        <div><span><ArrowUpRight size={15} /> Tokens out</span><strong>{vc(debited)}</strong></div>
        <div><span><WalletCards size={15} /> Entries loaded</span><strong>{filtered.length} / {total}</strong></div>
      </div>

      <div className="panel wallet-panel">
        <div className="wallet-toolbar">
          <div className="panel-head"><span><Coins size={15} /> Transaction ledger</span><Badge tone="outline">Server recorded</Badge></div>
          <Segmented size="sm" value={filter} onChange={setFilter} options={FILTERS} />
        </div>
        {loading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={() => load(0)} /> : filtered.length === 0 ? (
          <EmptyState icon={<WalletCards size={22} />} title="No transactions in this view" body="Try another filter. Your QR deposits, game settlements and withdrawals will appear here." />
        ) : (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Date</th><th>Description</th><th>Type</th><th className="num">Amount</th><th className="num">Balance after</th></tr></thead>
                <tbody>
                  {filtered.map((txn) => (
                    <tr key={txn.id}>
                      <td className="muted-cell">{dateTime(txn.created_at)}</td>
                      <td><strong>{txn.description}</strong><span className="row-sub">{txn.reference_type || "wallet"}</span></td>
                      <td><span className={classNames("type-chip", txn.type)}>{TYPE_LABELS[txn.type] || txn.type}</span></td>
                      <td className={classNames("num amount", txn.amount > 0 ? "positive" : "negative")}>{txn.amount > 0 ? "+" : ""}{vc(txn.amount)}</td>
                      <td className="num">{vc(txn.balance_after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {transactions.length < total && filter === "all" && (
              <div className="table-more"><Button variant="secondary" size="sm" loading={loadingMore} onClick={() => { const next = page + 1; setPage(next); load(next, true); }}>Load more</Button></div>
            )}
          </>
        )}
      </div>
      <div className="account-fineprint"><ShieldCheck size={14} /> Ledger entries are append-only. Settled game rounds cannot be edited or deleted by staff.</div>
    </div>
  );
}
