import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpFromLine, Banknote, Building2, CheckCircle2, Clock3, LockKeyhole, ShieldCheck, TrendingUp } from "lucide-react";
import { api } from "../../lib/api";
import type { Verification, WithdrawalConfig, WithdrawalRequest } from "../../types";
import { useAuth } from "../../state/AuthContext";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Skeleton } from "../../components/UI";
import { dateTime, vc } from "../../lib/format";

function num(value: number) {
  return Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const STATUS_TONE: Record<string, "lime" | "amber" | "coral" | "outline"> = {
  paid: "lime",
  approved: "amber",
  pending: "amber",
  rejected: "coral",
  cancelled: "outline"
};

export function AccountWithdraw() {
  const { user, refresh } = useAuth();
  const { push } = useToast();
  const [config, setConfig] = useState<WithdrawalConfig | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [requests, setRequests] = useState<WithdrawalRequest[]>([]);
  const [form, setForm] = useState({
    amount: 500,
    accountHolderName: "",
    bankName: "",
    accountNumber: "",
    confirmAccountNumber: "",
    ifscCode: "",
    upiId: ""
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [configData, verificationData, requestData] = await Promise.all([
        api.withdrawalConfig(), api.verification(), api.withdrawals()
      ]);
      setConfig(configData.config);
      setVerification(verificationData.verification);
      setRequests(requestData.requests);
      setForm((current) => ({
        ...current,
        amount: Math.min(Math.max(current.amount, configData.config.min), configData.config.max)
      }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load withdrawals.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!config) return;
    if (form.accountNumber.trim() !== form.confirmAccountNumber.trim()) {
      push("The bank account numbers do not match.", "error");
      return;
    }
    setBusy(true);
    try {
      const data = await api.requestWithdrawal({
        amount: form.amount,
        accountHolderName: form.accountHolderName.trim(),
        bankName: form.bankName.trim(),
        accountNumber: form.accountNumber.trim(),
        confirmAccountNumber: form.confirmAccountNumber.trim(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        upiId: form.upiId.trim() || undefined
      });
      push(data.message, "success", "Withdrawal requested");
      setForm((current) => ({ ...current, accountNumber: "", confirmAccountNumber: "", upiId: "" }));
      await Promise.all([load(), refresh()]);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not request a withdrawal.", "error");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    setBusy(true);
    try {
      const data = await api.cancelWithdrawal(id);
      push(data.message, "success", "Request cancelled");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not cancel the request.", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="panel account-panel"><Skeleton className="sk-line" /><Skeleton className="sk-line" /><Skeleton className="sk-button" /></div>;
  if (error || !config) return <ErrorState message={error || "Withdrawals unavailable."} onRetry={load} />;

  const wagering = config.wagering;
  const kycApproved = verification?.status === "approved" || !config.kycRequired;
  const wagerPercent = wagering.required > 0 ? Math.min(100, Math.round((wagering.wagered / wagering.required) * 100)) : 0;
  const kycLabel = verification?.status?.replace("_", " ") || "not started";
  const formReady = config.enabled && kycApproved && wagering.eligible;

  return (
    <div className="account-page-stack">
      <div className="account-page-head">
        <div>
          <span className="eyebrow">Token wallet</span>
          <h2>Withdraw to your bank account</h2>
          <p>Withdrawals unlock after you wager {config.wagerMultiplier}× your deposited amount. Enter your full bank details; Master Admin verifies and approves the request, then transfers the amount to your bank account.</p>
        </div>
        <Badge tone={config.enabled ? "lime" : "coral"}>{config.enabled ? "Bank transfer · Admin approval" : "Disabled"}</Badge>
      </div>

      <div className="wallet-summary-grid">
        <div className="panel account-panel"><span className="eyebrow">Available balance</span><strong className="wallet-balance-amount">{vc(user?.balance || 0)}</strong><span className="muted-small">Pending withdrawals are debited immediately and refunded if rejected or cancelled.</span></div>
        <div className="panel account-panel"><span className="eyebrow">Request window</span><strong>{vc(config.min)} – {vc(config.max)}</strong><span className="muted-small">KYC: {kycLabel} · Wagering rule: {config.wagerMultiplier}× total deposits</span></div>
      </div>

      <section className="panel account-panel wager-panel">
        <div className="panel-head">
          <span><TrendingUp size={15} /> Wagering requirement</span>
          <Badge tone={wagering.eligible ? "lime" : "amber"}>{wagering.eligible ? "Unlocked" : wagering.hasDeposit ? `${num(wagering.remaining)} left` : "Deposit required"}</Badge>
        </div>
        {!wagering.hasDeposit ? (
          <div className="account-callout">
            <LockKeyhole size={18} />
            <div>
              <strong>Deposit first to unlock withdrawals.</strong>
              <span>Your verified deposits total {vc(0)}. Add tokens via QR, wager {config.wagerMultiplier}× the deposited amount, then request a bank withdrawal.</span>
              <Link to="/account/deposit" className="text-btn">Open deposit QR</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="wager-metrics">
              <div><span>Total deposited</span><strong>{vc(wagering.deposited)}</strong></div>
              <div><span>Required turnover ({config.wagerMultiplier}×)</span><strong>{vc(wagering.required)}</strong></div>
              <div><span>Wagered so far</span><strong>{vc(wagering.wagered)}</strong></div>
              <div><span>Remaining to wager</span><strong>{vc(wagering.remaining)}</strong></div>
            </div>
            <div className="wager-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={wagerPercent}>
              <span style={{ width: `${wagerPercent}%` }} />
            </div>
            <p className="wager-note">
              {wagering.eligible
                ? <><CheckCircle2 size={14} /> Wagering complete. You have wagered {num(wagering.wagered)} tokens against a {num(wagering.required)} token requirement.</>
                : <><Clock3 size={14} /> Wager {num(wagering.remaining)} more tokens on any 19X game or sports market to unlock your bank withdrawal. Every settled stake counts toward turnover.</>}
            </p>
          </>
        )}
      </section>

      {!kycApproved && (
        <div className="account-callout">
          <ShieldCheck size={18} />
          <div>
            <strong>Identity verification {verification?.status === "pending" ? "is under review" : verification?.status === "rejected" ? "was rejected" : "is required"}.</strong>
            <span>Complete KYC before requesting a withdrawal. {verification?.reviewNote ? `Reviewer note: ${verification.reviewNote}` : "Your bank withdrawal unlocks once KYC is approved."}</span>
            <Link to="/account/verification" className="text-btn">{verification?.status === "pending" ? "View verification status" : "Start verification"}</Link>
          </div>
        </div>
      )}

      {config.enabled && formReady ? (
        <form className="panel account-panel withdrawal-form" onSubmit={submit}>
          <div className="panel-head"><span><ArrowUpFromLine size={15} /> New bank withdrawal request</span><Badge tone="outline">Master Admin approval required</Badge></div>
          <div className="form-grid">
            <Field label="Amount" required hint={`${vc(config.min)} minimum, ${vc(config.max)} maximum. Available: ${vc(user?.balance || 0)}.`}>
              <Input type="number" min={config.min} max={config.max} value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} required />
            </Field>
            <Field label="Account holder name" required hint="Name exactly as it appears on your bank account.">
              <Input value={form.accountHolderName} onChange={(event) => setForm({ ...form, accountHolderName: event.target.value })} placeholder="e.g. Alex Rowan" autoComplete="name" required minLength={2} maxLength={120} />
            </Field>
          </div>
          <div className="form-grid">
            <Field label="Bank name" required>
              <Input value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })} placeholder="e.g. State Bank of India" required minLength={2} maxLength={100} />
            </Field>
            <Field label="IFSC code" required hint="11-character code printed on your cheque or passbook.">
              <Input value={form.ifscCode} onChange={(event) => setForm({ ...form, ifscCode: event.target.value.toUpperCase() })} placeholder="e.g. SBIN0001234" required minLength={11} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" />
            </Field>
          </div>
          <div className="form-grid">
            <Field label="Account number" required hint="6–34 digits, without spaces.">
              <Input value={form.accountNumber} onChange={(event) => setForm({ ...form, accountNumber: event.target.value.replace(/\s+/g, "") })} placeholder="Bank account number" inputMode="numeric" required minLength={6} maxLength={34} pattern="\d{6,34}" autoComplete="off" />
            </Field>
            <Field label="Confirm account number" required>
              <Input value={form.confirmAccountNumber} onChange={(event) => setForm({ ...form, confirmAccountNumber: event.target.value.replace(/\s+/g, "") })} placeholder="Re-enter bank account number" inputMode="numeric" required minLength={6} maxLength={34} autoComplete="off" />
            </Field>
          </div>
          <Field label="UPI ID (optional)" hint="Optional secondary payout handle in your own name.">
            <Input value={form.upiId} onChange={(event) => setForm({ ...form, upiId: event.target.value })} placeholder="name@bank" maxLength={100} />
          </Field>
          <p className="form-note"><Building2 size={13} /> The requested amount is debited immediately and held for review. After Master Admin approval, the amount is transferred to this bank account and the payment reference is recorded.</p>
          <Button variant="lime" type="submit" loading={busy} icon={<Banknote size={16} />}>Request withdrawal</Button>
        </form>
      ) : (
        <div className="account-callout">
          <LockKeyhole size={18} />
          <div>
            <strong>Bank withdrawal is locked.</strong>
            <span>
              {!config.enabled
                ? "Operations have disabled withdrawal requests."
                : !kycApproved
                  ? "Complete and get your identity verification approved to continue."
                  : "Complete the wagering requirement shown above to continue."}
            </span>
          </div>
        </div>
      )}

      <section className="panel account-panel">
        <div className="panel-head"><span><Clock3 size={15} /> Withdrawal history</span><span className="panel-note">{requests.length} requests</span></div>
        {!requests.length ? <EmptyState icon={<ArrowUpFromLine size={22} />} title="No withdrawal requests" body="After you deposit, wager 3× the deposited amount, and pass KYC, your bank withdrawal requests and their review status appear here." /> : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead><tr><th>Requested</th><th>Amount</th><th>Bank account</th><th>Status</th><th /></tr></thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td>{dateTime(request.requestedAt)}</td>
                    <td>{vc(request.amount)}</td>
                    <td>
                      <strong>{request.bankName || "Bank transfer"}</strong>
                      <span className="row-sub">{request.accountHolderName || "—"} · {request.accountNumberMasked || request.destination}{request.ifscCode ? ` · ${request.ifscCode}` : ""}</span>
                    </td>
                    <td>
                      <Badge tone={STATUS_TONE[request.status] || "outline"}>{request.status}</Badge>
                      {request.paymentReference && <span className="row-sub">Bank ref: {request.paymentReference}</span>}
                      {request.reviewNote && request.status === "rejected" && <span className="row-sub">Note: {request.reviewNote}</span>}
                    </td>
                    <td>{request.status === "pending" && <button className="text-btn" disabled={busy} onClick={() => cancel(request.id)}>Cancel</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
