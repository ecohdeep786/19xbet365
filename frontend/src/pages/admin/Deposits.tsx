import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock3, Coins, Download, QrCode, RefreshCcw, ShieldAlert, ShieldCheck, XCircle, Zap } from "lucide-react";
import { api } from "../../lib/api";
import type { AdminDeposit, DepositConfig, QrPaymentEvent } from "../../types";
import { useToast } from "../../state/ToastContext";
import { AdminHeader } from "./AdminLayout";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Modal, Skeleton, Textarea } from "../../components/UI";
import { classNames, dateTime, vc } from "../../lib/format";

const FILTERS = [
  { value: "", label: "All orders" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Credited" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" }
];

const STAGE: Record<string, { label: string; tone: "lime" | "amber" | "coral" | "outline" | "cyan" }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "amber" },
  verifying: { label: "UTR submitted", tone: "cyan" },
  credited: { label: "Credited", tone: "lime" },
  expired: { label: "QR expired", tone: "outline" },
  rejected: { label: "Rejected", tone: "coral" },
  cancelled: { label: "Cancelled", tone: "outline" }
};

export function AdminDepositsPage() {
  const { push } = useToast();
  const [deposits, setDeposits] = useState<AdminDeposit[]>([]);
  const [verification, setVerification] = useState<{ webhookConfigured: boolean; mode: string }>({ webhookConfigured: false, mode: "qr" });
  const [qrConfig, setQrConfig] = useState<DepositConfig | null>(null);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approving, setApproving] = useState<AdminDeposit | null>(null);
  const [approveUtr, setApproveUtr] = useState("");
  const [approveAmount, setApproveAmount] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [rejecting, setRejecting] = useState<AdminDeposit | null>(null);
  const [reason, setReason] = useState("");
  const [events, setEvents] = useState<QrPaymentEvent[]>([]);
  const [eventSummary, setEventSummary] = useState({ total: 0, processed: 0, rejected: 0 });
  const [eventFilter, setEventFilter] = useState("");
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const loadEvents = async (status = eventFilter) => {
    setEventsLoading(true);
    try {
      const data = await api.adminDepositEvents(status || undefined);
      setEvents(data.events);
      setEventSummary(data.summary);
      setEventsError(null);
    } catch (err) {
      setEventsError(err instanceof Error ? err.message : "Could not load webhook events.");
    } finally {
      setEventsLoading(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.adminDeposits(filter || undefined);
      setDeposits(data.deposits);
      setVerification(data.verification || { webhookConfigured: false, mode: "qr" });
      setQrConfig(data.qrConfig || null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deposit orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [filter]);
  useEffect(() => { loadEvents(eventFilter); }, [eventFilter]);

  const refreshAll = () => { void load(); void loadEvents(); };

  const exportEventsCsv = () => {
    const header = ["Received", "Status", "Reference", "UTR", "Amount", "Currency", "Order status", "Player", "Reason", "Event ID"];
    const rows = events.map((event) => [
      event.receivedAt, event.status, event.reference, event.utr, Number(event.amount).toFixed(2), event.currency,
      event.orderStatus || "unmatched", event.playerEmail || event.player || "", event.reason || "matched", event.providerEventId
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `19x-qr-payment-events-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const pending = useMemo(() => deposits.filter((deposit) => deposit.status === "pending"), [deposits]);
  const awaitingVerification = useMemo(() => pending.filter((deposit) => deposit.utr), [pending]);
  const creditedTotal = useMemo(
    () => deposits.filter((deposit) => deposit.status === "approved").reduce((sum, deposit) => sum + Number(deposit.creditedAmount || deposit.paidAmount || deposit.amount), 0),
    [deposits]
  );

  const openApprove = (deposit: AdminDeposit) => {
    setApproving(deposit);
    setApproveUtr(deposit.utr || "");
    setApproveAmount(String(Number(deposit.amount).toFixed(2)));
    setApproveNote("");
  };

  const approve = async () => {
    if (!approving) return;
    setBusyId(approving.id);
    try {
      const data = await api.adminApproveDeposit(approving.id, {
        utr: approveUtr.trim(),
        paidAmount: Number(approveAmount),
        note: approveNote.trim() || undefined
      });
      push(data.message, "success", "Deposit verified");
      setApproving(null);
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not verify and credit the deposit.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    try {
      const data = await api.adminRejectDeposit(rejecting.id, reason.trim());
      push(data.message, "success", "Order rejected");
      setRejecting(null);
      setReason("");
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not reject the deposit.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-page">
      <AdminHeader
        kicker="Operations"
        title="QR deposit verification"
        body="Verify UPI QR payment orders before funds are credited to the wallet in INR. Matching orders are credited automatically when a signed payment notification arrives; otherwise confirm the UTR and received amount against the collection account statement. Admin approval is the only payment gate."
        actions={<Button variant="secondary" size="sm" icon={<RefreshCcw size={15} />} onClick={refreshAll}>Refresh</Button>}
      />

      {qrConfig && !qrConfig.hasUploadedQr && !qrConfig.upiId && (
        <div className="admin-callout">
          <ShieldAlert size={17} />
          <div><strong>No payment QR is published yet.</strong><span>Upload your real collection QR image in Configuration and press Save so players can add money. <Link to="/admin/settings" className="text-btn">Open Configuration</Link></span></div>
        </div>
      )}
      {qrConfig && qrConfig.hasUploadedQr && (
        <div className="admin-callout verified">
          <ShieldCheck size={17} />
          <div><strong>Uploaded collection QR is active on the deposit page.</strong><span>Players scan your uploaded QR, pay with any UPI app and submit the UTR for verification.</span></div>
        </div>
      )}

      <div className="admin-stat-grid deposit-admin-stats">
        <div className="stat"><div className="stat-top"><span>Pending orders</span><Clock3 size={16} /></div><strong>{pending.length}</strong><small>{awaitingVerification.length} with UTR submitted</small></div>
        <div className="stat"><div className="stat-top"><span>Credited value</span><Coins size={16} /></div><strong>{vc(creditedTotal, { compact: true })}</strong><small>Verified QR deposits</small></div>
        <div className="stat"><div className="stat-top"><span>Orders loaded</span><QrCode size={16} /></div><strong>{deposits.length}</strong><small>Current filter</small></div>
      </div>

      <div className={classNames("admin-callout", verification.webhookConfigured ? "verified" : "")}>
        {verification.webhookConfigured ? <Zap size={17} /> : <ShieldAlert size={17} />}
        <div>
          <strong>{verification.webhookConfigured ? "Automatic QR verification webhook is active." : "Manual admin verification is active."}</strong>
          <span>
            {verification.webhookConfigured
              ? "Signed payment notifications automatically credit matching pending orders. Use manual approval only for exceptions, mismatched amounts or delayed notifications."
              : "Confirm the order reference and UTR in your bank/UPI statement before crediting. Configure QR_PAYMENT_WEBHOOK_SECRET on the server to enable automatic payment notifications."}
          </span>
        </div>
      </div>

      <div className="panel deposit-admin-panel">
        <div className="panel-head">
          <span><Coins size={15} /> QR deposit orders</span>
          <div className="segmented small">{FILTERS.map((item) => <button key={item.value} className={filter === item.value ? "active" : ""} onClick={() => setFilter(item.value)}>{item.label}</button>)}</div>
        </div>
        {loading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={load} /> : !deposits.length ? (
          <EmptyState icon={<QrCode size={22} />} title="No deposit orders" body="Player QR payment orders will appear here for verification." />
        ) : (
          <div className="deposit-admin-list">
            {deposits.map((deposit) => {
              const meta = STAGE[deposit.stage] || { label: deposit.status, tone: "outline" as const };
              return (
                <article className={classNames("deposit-admin-row", `status-${deposit.status}`)} key={deposit.id}>
                  <div className="deposit-admin-main deposit-admin-main-v2">
                    <div className="deposit-admin-amount">{vc(deposit.amount)}<span>credited to wallet in INR</span></div>
                    <div><strong>{deposit.player}</strong><span>{deposit.email} · @{deposit.username}</span></div>
                    <div><span>Order reference</span><strong>{deposit.reference}</strong></div>
                    <div><span>Payment UTR</span><strong>{deposit.utr || "Not submitted"}</strong></div>
                    <div><span>Created</span><strong>{dateTime(deposit.createdAt)}</strong></div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                  {deposit.status === "approved" && (
                    <div className="deposit-admin-meta">
                      <span><ShieldCheck size={13} /> Credited {vc(deposit.creditedAmount || deposit.amount)} · {deposit.verificationSource === "webhook" ? "automatic verification" : "admin verification"} · {deposit.verifiedAt ? dateTime(deposit.verifiedAt) : ""}</span>
                    </div>
                  )}
                  {deposit.reviewNote && <p className="deposit-admin-note">{deposit.status === "approved" ? "Verification" : "Review"}: {deposit.reviewNote}</p>}
                  {deposit.status === "pending" && (
                    <div className="deposit-admin-actions">
                      <Button variant="primary" size="sm" onClick={() => openApprove(deposit)} icon={<CheckCircle2 size={15} />}>Verify &amp; credit</Button>
                      <Button variant="secondary" size="sm" onClick={() => { setRejecting(deposit); setReason(""); }} icon={<XCircle size={15} />}>Reject</Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="panel deposit-events-panel">
        <div className="panel-head">
          <span><ShieldAlert size={15} /> Webhook reconciliation log</span>
          <div className="deposit-events-tools">
            <div className="segmented small">
              {[
                { value: "", label: `All (${eventSummary.total})` },
                { value: "processed", label: `Processed (${eventSummary.processed})` },
                { value: "rejected", label: `Rejected (${eventSummary.rejected})` }
              ].map((item) => (
                <button key={item.value} type="button" className={eventFilter === item.value ? "active" : ""} onClick={() => setEventFilter(item.value)}>{item.label}</button>
              ))}
            </div>
            <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={exportEventsCsv} disabled={!events.length}>Export CSV</Button>
          </div>
        </div>
        <p className="deposit-events-note">Every signed QR payment notification is logged here, including rejected or unmatched callbacks, so they can be reconciled against the collection account statement.</p>
        {eventsLoading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : eventsError ? <ErrorState message={eventsError} onRetry={() => loadEvents()} /> : !events.length ? (
          <EmptyState icon={<ShieldAlert size={22} />} title="No webhook events yet" body="Signed payment notifications from the bank/UPI relay will appear here for reconciliation." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table deposit-events-table">
              <thead>
                <tr><th>Status</th><th>Order reference</th><th>UTR</th><th>Amount</th><th>Player / order</th><th>Result</th><th>Received</th></tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td><Badge tone={event.status === "processed" ? "lime" : "coral"}>{event.status}</Badge></td>
                    <td><strong>{event.reference}</strong></td>
                    <td className="mono-value">{event.utr}</td>
                    <td>{vc(event.amount)}</td>
                    <td>{event.player ? <><strong>{event.player}</strong><span className="row-sub">{event.playerEmail}</span></> : <span className="muted-cell">No linked order</span>}</td>
                    <td>{event.status === "processed" ? `Credited order${event.orderStatus ? ` (${event.orderStatus})` : ""}` : (event.reason || "Rejected")}</td>
                    <td className="muted-cell">{dateTime(event.receivedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={!!approving}
        onClose={() => setApproving(null)}
        title="Verify QR payment & credit wallet"
        footer={<><Button variant="secondary" onClick={() => setApproving(null)}>Cancel</Button><Button variant="primary" loading={busyId === approving?.id} onClick={approve} disabled={approveUtr.trim().replace(/[\s-]+/g, "").length < 6 || !(Number(approveAmount) > 0)} icon={<CheckCircle2 size={15} />}>Verify &amp; credit wallet</Button></>}
      >
        {approving && (
          <>
            <p className="modal-copy">Confirm that a payment of <strong>₹{Number(approveAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> for order <strong>{approving.reference}</strong> ({approving.player}) is present in the collection account statement. The received amount is credited to the player wallet in INR.</p>
            <div className="form-grid">
              <Field label="Payment UTR / bank reference" required>
                <Input value={approveUtr} onChange={(event) => setApproveUtr(event.target.value)} placeholder="12-digit UTR from the statement" />
              </Field>
              <Field label="Amount received (₹)" required hint="Credited to the player wallet.">
                <Input type="number" min={1} step="0.01" value={approveAmount} onChange={(event) => setApproveAmount(event.target.value)} />
              </Field>
            </div>
            <Field label="Verification note (optional)">
              <Textarea rows={3} value={approveNote} onChange={(event) => setApproveNote(event.target.value)} placeholder="e.g. Matched in SBI statement 19 Dec 2026" maxLength={300} />
            </Field>
          </>
        )}
      </Modal>

      <Modal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Reject QR deposit order"
        footer={<><Button variant="secondary" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" loading={busyId === rejecting?.id} onClick={reject} disabled={reason.trim().length < 4}>Reject order</Button></>}
      >
        <p className="modal-copy">Explain why the payment could not be verified. The player receives a notification with this reason and no funds are credited.</p>
        <Textarea rows={4} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. UTR not found in the collection account statement." />
      </Modal>
    </div>
  );
}
