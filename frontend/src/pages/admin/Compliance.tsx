import { useEffect, useMemo, useState } from "react";
import { Banknote, Building2, Eye, RefreshCcw, ShieldAlert, TrendingUp } from "lucide-react";
import { api } from "../../lib/api";
import type { AdminWithdrawal } from "../../types";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Modal, Skeleton, Stat, Textarea } from "../../components/UI";
import { AdminHeader, AdminScopePill } from "./AdminLayout";
import { classNames, dateTime, vc } from "../../lib/format";

export function AdminCompliancePage() {
  const { push } = useToast();
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [paying, setPaying] = useState<AdminWithdrawal | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [revealed, setRevealed] = useState<Record<string, AdminWithdrawal["bankDetails"]>>({});
  const [revealing, setRevealing] = useState<AdminWithdrawal | null>(null);
  const [revealReason, setRevealReason] = useState("");
  const [revealBusy, setRevealBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const withdrawal = await api.adminWithdrawals();
      setWithdrawals(withdrawal.requests);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load withdrawal requests.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const stats = useMemo(() => ({
    pendingWithdrawals: withdrawals.filter((item) => item.status === "pending").length,
    approvedWithdrawals: withdrawals.filter((item) => item.status === "approved").length,
    pendingValue: withdrawals.filter((item) => ["pending", "approved"].includes(item.status)).reduce((sum, item) => sum + item.amount, 0),
    paidValue: withdrawals.filter((item) => item.status === "paid").reduce((sum, item) => sum + item.amount, 0)
  }), [withdrawals]);

  const approveWithdrawal = async (item: AdminWithdrawal) => {
    setBusyId(item.id);
    try {
      const data = await api.adminApproveWithdrawal(item.id);
      push(data.message, "success", "Withdrawal approved");
      await load();
    } catch (err) { push(err instanceof Error ? err.message : "Could not approve.", "error"); }
    finally { setBusyId(null); }
  };

  const reject = async () => {
    if (!rejecting) return;
    setBusyId(rejecting);
    try {
      await api.adminRejectWithdrawal(rejecting, reason);
      push("Request rejected and the amount was returned to the player's wallet.", "success", "Review complete");
      setRejecting(null); setReason("");
      await load();
    } catch (err) { push(err instanceof Error ? err.message : "Could not reject.", "error"); }
    finally { setBusyId(null); }
  };

  const revealBank = async () => {
    if (!revealing) return;
    setRevealBusy(true);
    try {
      const data = await api.adminRevealWithdrawalBank(revealing.id, revealReason.trim());
      setRevealed((current) => ({ ...current, [revealing.id]: { ...data.request.bankDetails, revealed: true } }));
      push(data.message, "success", "Bank details revealed");
      setRevealing(null);
      setRevealReason("");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not reveal bank details.", "error");
    } finally {
      setRevealBusy(false);
    }
  };

  const markPaid = async () => {
    if (!paying) return;
    setBusyId(paying.id);
    try {
      const data = await api.adminMarkWithdrawalPaid(paying.id, paymentReference);
      push(data.message, "success", "Bank payment recorded");
      setPaying(null); setPaymentReference("");
      await load();
    } catch (err) { push(err instanceof Error ? err.message : "Could not record payment.", "error"); }
    finally { setBusyId(null); }
  };

  const payingDetails = paying ? { ...paying.bankDetails, ...(revealed[paying.id] || {}) } : null;

  return (
    <div className="admin-page">
      <AdminHeader
        kicker="Payments"
        title="Bank withdrawals"
        body="Review bank withdrawal requests, approve payouts and record the bank transfer reference. Approval is the only payment gate: no KYC or wagering turnover is required. Bank details are masked by default and reveal actions are audited."
        actions={<><AdminScopePill label="Admin financial review" /><Button variant="secondary" size="sm" icon={<RefreshCcw size={15} />} onClick={load}>Refresh</Button></>}
      />
      <div className="admin-stat-grid">
        <Stat label="Pending approval" value={stats.pendingWithdrawals} hint={vc(stats.pendingValue, { compact: true })} tone="coral" icon={<Banknote size={16} />} />
        <Stat label="Approved, awaiting payout" value={stats.approvedWithdrawals} hint="Reveal bank details, then mark paid" tone="amber" icon={<ShieldAlert size={16} />} />
        <Stat label="Requests" value={withdrawals.length} hint="Pending and historical" tone="cyan" icon={<Building2 size={16} />} />
        <Stat label="Paid out" value={vc(stats.paidValue, { compact: true })} hint="Recorded bank transfers" tone="lime" icon={<TrendingUp size={16} />} />
      </div>
      {loading ? <div className="panel"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={load} /> : (
        <section className="panel">
          <div className="panel-head"><span><Banknote size={15} /> Bank withdrawal requests</span><span className="panel-note">{withdrawals.length}</span></div>
          {!withdrawals.length ? <EmptyState title="No withdrawal requests" body="Player bank withdrawal requests appear here as soon as they are submitted." /> : (
            <div className="compliance-list">
              {withdrawals.map((item) => (
                <article className={classNames("compliance-row", "withdrawal-row", `status-${item.status}`)} key={item.id}>
                  <div className="withdrawal-review-head">
                    <div><strong>{item.player}</strong><span>{item.email}</span></div>
                    <div><span>Amount</span><strong>{vc(item.amount)}</strong></div>
                    <div><span>Requested</span><strong>{dateTime(item.requestedAt)}</strong></div>
                    <Badge tone={item.status === "paid" ? "lime" : item.status === "rejected" ? "coral" : item.status === "approved" ? "cyan" : "amber"}>{item.status}</Badge>
                  </div>
                  <div className="payout-bank-grid">
                    <div><span><Building2 size={12} /> Account holder</span><strong>{item.bankDetails.accountHolderName || "—"}</strong></div>
                    <div><span>Bank name</span><strong>{item.bankDetails.bankName || "—"}</strong></div>
                    <div><span>Account number</span><strong className="mono-value">{revealed[item.id]?.accountNumber || item.bankDetails.accountNumber || item.destination}</strong></div>
                    <div><span>IFSC code</span><strong className="mono-value">{item.bankDetails.ifscCode || "—"}</strong></div>
                    <div><span>UPI ID (optional)</span><strong>{revealed[item.id]?.upiId || item.bankDetails.upiId || "Not provided"}</strong></div>
                    <div><span>Payout reference</span><strong>{item.paymentReference || "Not paid yet"}</strong></div>
                  </div>
                  {item.reviewNote && <p className="deposit-admin-note">Review: {item.reviewNote}</p>}
                  <div className="compliance-actions">
                    {!revealed[item.id] && ["pending", "approved"].includes(item.status) && <Button variant="ghost" size="sm" icon={<Eye size={14} />} onClick={() => { setRevealing(item); setRevealReason(""); }}>Reveal bank details</Button>}
                    {revealed[item.id] && ["pending", "approved"].includes(item.status) && <Badge tone="outline">Bank details revealed (audited)</Badge>}
                    {item.status === "pending" && <Button variant="lime" size="sm" loading={busyId === item.id} onClick={() => approveWithdrawal(item)} icon={<TrendingUp size={14} />}>Approve</Button>}
                    {item.status === "approved" && <Button variant="primary" size="sm" loading={busyId === item.id} disabled={!revealed[item.id]} title={!revealed[item.id] ? "Reveal bank details before recording the bank transfer" : undefined} onClick={() => { setPaying(item); setPaymentReference(""); }}>Mark paid</Button>}
                    {["pending", "approved"].includes(item.status) && <Button variant="danger" size="sm" onClick={() => setRejecting(item.id)}>Reject</Button>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title="Reject withdrawal" footer={<><Button variant="secondary" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" disabled={reason.trim().length < 4} onClick={reject}>Reject</Button></>}>
        <Field label="Reason" required><Textarea rows={4} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain the decision. The player will receive this reason." /></Field>
      </Modal>
      <Modal open={!!revealing} onClose={() => setRevealing(null)} title="Reveal bank payout details (audited)" footer={<><Button variant="secondary" onClick={() => setRevealing(null)}>Cancel</Button><Button variant="primary" loading={revealBusy} disabled={revealReason.trim().length < 4} onClick={revealBank} icon={<Eye size={14} />}>Reveal details</Button></>}>
        <p className="modal-copy">Full bank account details are masked by default. Revealing them for <strong>{revealing?.player}</strong> is recorded in the immutable audit trail with your reason.</p>
        <Field label="Reason for access" required>
          <Input value={revealReason} onChange={(event) => setRevealReason(event.target.value)} placeholder="e.g. Verifying payout account for bank transfer" maxLength={300} />
        </Field>
      </Modal>
      <Modal open={!!paying} onClose={() => setPaying(null)} title="Mark bank withdrawal paid" footer={<><Button variant="secondary" onClick={() => setPaying(null)}>Cancel</Button><Button variant="lime" disabled={paymentReference.trim().length < 4 || !payingDetails} onClick={markPaid}>Record bank payment</Button></>}>
        <p className="modal-copy">Transfer <strong>{vc(paying?.amount || 0)}</strong> to <strong>{payingDetails?.accountHolderName}</strong> at <strong>{payingDetails?.bankName}</strong>, account <strong>{payingDetails?.accountNumber}</strong> (IFSC {payingDetails?.ifscCode}{payingDetails?.upiId ? `, UPI ${payingDetails.upiId}` : ""}). Record the bank/UPI reference after the transfer is sent.</p>
        <Field label="Bank payment reference / UTR" required><Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="UTR / bank reference" /></Field>
      </Modal>
    </div>
  );
}
