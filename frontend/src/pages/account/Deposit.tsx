import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownToLine, CheckCircle2, Clock3, Coins, Copy, Info, QrCode, RefreshCcw,
  ShieldCheck, Smartphone, Timer, Upload, XCircle
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import type { DepositConfig, DepositRequest, DepositStage } from "../../types";
import { useAuth } from "../../state/AuthContext";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Skeleton } from "../../components/UI";
import { dateTime } from "../../lib/format";

function inr(value: number) {
  return `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STAGE_META: Record<string, { label: string; tone: "lime" | "amber" | "coral" | "cyan" | "outline" | "neutral" }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "amber" },
  verifying: { label: "Verifying payment", tone: "cyan" },
  credited: { label: "Payment credited", tone: "lime" },
  approved: { label: "Payment credited", tone: "lime" },
  expired: { label: "QR expired", tone: "outline" },
  rejected: { label: "Rejected", tone: "coral" },
  cancelled: { label: "Cancelled", tone: "outline" },
  pending: { label: "Pending", tone: "amber" }
};

function stageOf(deposit: DepositRequest): DepositStage {
  return deposit.stage || (deposit.status === "approved" ? "credited" : deposit.status);
}

function formatCountdown(ms: number) {
  if (ms <= 0) return "00:00";
  const total = Math.floor(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function AccountDeposit() {
  const { user, refresh } = useAuth();
  const { push } = useToast();
  const [config, setConfig] = useState<DepositConfig | null>(null);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [amount, setAmount] = useState(500);
  const [utr, setUtr] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [utrBusy, setUtrBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const notifiedCredits = useRef<Set<string>>(new Set());
  const paymentRef = useRef<HTMLElement>(null);

  const updateDeposit = (next: DepositRequest) => {
    setDeposits((current) => current.map((item) => item.id === next.id ? next : item));
  };

  const load = async () => {
    setLoading(true);
    try {
      const [configData, depositData] = await Promise.all([api.depositConfig(), api.deposits()]);
      setConfig(configData);
      setDeposits(depositData.deposits);
      setAmount((current) => Math.min(Math.max(current, configData.min), configData.max));
      const verifying = depositData.deposits.find((item) => stageOf(item) === "verifying");
      const awaiting = depositData.deposits.find((item) => stageOf(item) === "awaiting_payment");
      setActiveId((current) => current || verifying?.id || awaiting?.id || null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deposit information.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const active = useMemo(() => deposits.find((item) => item.id === activeId) || null, [deposits, activeId]);
  const activeStage = active ? stageOf(active) : null;
  const activePending = active?.status === "pending";
  const hasVerifying = deposits.some((item) => stageOf(item) === "verifying");

  useEffect(() => {
    if (!active || !activePending) return;
    const orderId = active.id;
    let cancelled = false;
    let failures = 0;
    const poll = async () => {
      if (cancelled) return;
      try {
        const data = await api.deposit(orderId);
        if (cancelled) return;
        failures = 0;
        updateDeposit(data.deposit);
        if (data.deposit.status === "approved" || stageOf(data.deposit) === "credited") {
          if (!notifiedCredits.current.has(data.deposit.id)) {
            notifiedCredits.current.add(data.deposit.id);
            push(`${inr(Number(data.deposit.creditedAmount || data.deposit.amount))} credited to your wallet.`, "success", "Payment verified");
            await refresh();
          }
        }
      } catch (err) {
        if (cancelled) return;
        // A replaced session or an order belonging to another account must
        // stop polling instead of looping on 404/403 responses.
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          setActiveId(null);
          push("This deposit order is no longer available in the current session. Your latest orders have been reloaded.", "info", "Deposit order updated");
          try {
            const depositData = await api.deposits();
            if (!cancelled) setDeposits(depositData.deposits);
          } catch { /* global session reconciliation handles 401 */ }
          return;
        }
        failures += 1;
        if (failures === 6) {
          push("Still waiting for a payment update. We will keep checking while this tab is active.", "info");
        }
      }
    };
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void poll(); }, 3000);
    const onVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [active?.id, activePending, push, refresh]);

  useEffect(() => {
    if (!active || activeStage !== "awaiting_payment") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active?.id, activeStage]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!config) return;
    if (!Number.isFinite(amount) || amount < config.min || amount > config.max) {
      push(`Enter an amount between ${inr(config.min)} and ${inr(config.max)}.`, "error");
      return;
    }
    setBusy(true);
    try {
      const data = await api.createDeposit({ amount });
      setDeposits((current) => [data.deposit, ...current]);
      setActiveId(data.deposit.id);
      setUtr("");
      notifiedCredits.current.delete(data.deposit.id);
      push(data.message, "success", "Payment QR ready");
      window.requestAnimationFrame(() => {
        const payment = paymentRef.current;
        if (!payment) return;
        const rect = payment.getBoundingClientRect();
        if (rect.top < 96 || rect.bottom > window.innerHeight) {
          payment.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not generate the payment QR.", "error");
    } finally {
      setBusy(false);
    }
  };

  const submitUtr = async (event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    const value = utr.trim();
    if (value.replace(/[\s-]+/g, "").length < 6) {
      push("Enter the UTR / reference shown in your payment app.", "error");
      return;
    }
    setUtrBusy(true);
    try {
      const data = await api.submitDepositUtr(active.id, value);
      updateDeposit(data.deposit);
      setUtr("");
      push(data.message, "success", "UTR submitted");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not submit the payment reference.", "error");
    } finally {
      setUtrBusy(false);
    }
  };

  const cancel = async (id: string) => {
    setCancelBusy(true);
    try {
      const data = await api.cancelDeposit(id);
      updateDeposit(data.deposit);
      if (activeId === id) setActiveId(null);
      push(data.message, "info");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not cancel the payment QR.", "error");
    } finally {
      setCancelBusy(false);
    }
  };

  const copyReference = async (reference: string) => {
    try {
      await navigator.clipboard.writeText(reference);
      push("Order reference copied.", "info");
    } catch {
      push(`Order reference: ${reference}`, "info");
    }
  };

  if (loading) {
    return (
      <div className="deposit-page deposit-loading" aria-busy="true">
        <div className="deposit-hero">
          <div className="deposit-loading-copy">
            <Skeleton className="sk-line w30" />
            <Skeleton className="sk-title" />
            <Skeleton className="sk-line" />
            <Skeleton className="sk-line w70" />
          </div>
        </div>
        <div className="deposit-grid">
          <div className="panel deposit-skeleton-card"><Skeleton className="sk-match-block" /></div>
          <div className="panel deposit-skeleton-card"><Skeleton className="sk-match-block" /></div>
        </div>
      </div>
    );
  }
  if (error || !config) return <ErrorState message={error || "Deposit configuration unavailable."} onRetry={load} />;

  const modeDisabled = config.mode === "disabled";
  const collectionReady = Boolean(config.hasUploadedQr || config.upiId || config.qrImageUrl);
  const disabled = modeDisabled || !collectionReady;
  const presets = [100, 500, 1000, 5000].filter((value) => value >= config.min && value <= config.max);
  const activeExpiresAt = active?.qrExpiresAt ? new Date(active.qrExpiresAt).getTime() : 0;
  const remainingMs = activeExpiresAt ? activeExpiresAt - now : 0;
  const qrExpired = activeStage === "awaiting_payment" && activeExpiresAt > 0 && remainingMs <= 0;
  const qrImage = active?.qrImage || config.qrImageData || config.qrImageUrl || "";
  const showUtrForm = active && active.status === "pending" && ["awaiting_payment", "expired", "verifying"].includes(activeStage || "");
  const awaitingQr = Boolean(active && activePending && activeStage === "awaiting_payment");

  return (
    <div className="deposit-page">
      <div className="deposit-hero">
        <div>
          <span className="eyebrow"><ArrowDownToLine size={13} /> Add money</span>
          <h2>Add money via UPI QR. Your wallet is credited after verification.</h2>
          <p>Choose an amount, generate a payment QR and pay it with any UPI app. Submit the UTR from your payment app — once the payment is verified, the exact amount is credited to your wallet in INR.</p>
        </div>
        <div className="deposit-balance">
          <span>Wallet balance</span>
          <strong>{inr(user?.balance || 0)}</strong>
          <Badge tone={config.mode === "disabled" ? "coral" : config.webhookConfigured ? "lime" : "outline"}>
            {config.mode === "disabled" ? "Deposits disabled" : config.hasUploadedQr ? "Collection QR active" : config.webhookConfigured ? "QR auto-verification on" : "UTR verification"}
          </Badge>
        </div>
      </div>

      {modeDisabled && (
        <div className="deposit-notice warning">
          <ShieldCheck size={17} />
          <div><strong>Deposits are temporarily disabled.</strong><span>Platform operations has paused new payment QRs. Please try again later.</span></div>
        </div>
      )}
      {!modeDisabled && !collectionReady && (
        <div className="deposit-notice warning">
          <ShieldCheck size={17} />
          <div><strong>Payment collection is being set up.</strong><span>Our team has not published the payment QR yet. Please check back shortly or contact support.</span></div>
        </div>
      )}
      {!disabled && (
        <div className="deposit-notice">
          <Info size={17} />
          <div>
            <strong>{config.hasUploadedQr ? "Pay using the collection QR below." : config.webhookConfigured ? "Automatic UPI verification is active." : "Payments are verified by our operations team."}</strong>
            <span>
              {config.webhookConfigured
                ? "Scan the QR and pay the exact amount with any UPI app. Signed payment notifications credit matching payments automatically; you can also submit the UTR to speed up matching."
                : "Scan the QR and pay the exact amount shown with any UPI app, then submit the UTR from your payment app. Our team verifies the payment against the collection account statement and credits your wallet in INR."}
            </span>
          </div>
        </div>
      )}

      <div className={`deposit-grid ${active ? "has-order" : "no-order"}`}>
        <section className="panel deposit-payment" ref={paymentRef}>
          <div className="panel-head">
            <span><QrCode size={15} /> Payment QR</span>
            {active && <Badge tone={STAGE_META[activeStage || "pending"]?.tone || "outline"}>{STAGE_META[activeStage || "pending"]?.label || active.status}</Badge>}
          </div>

          {active ? (
            <div className="qr-order">
              {activeStage === "credited" ? (
                <div className="qr-success">
                  <span className="qr-success-icon"><CheckCircle2 size={40} /></span>
                  <h3>{inr(Number(active.creditedAmount || active.amount))} credited</h3>
                  <p>Payment for order <strong>{active.reference}</strong> was verified and the paid amount is now in your wallet.</p>
                  <div className="qr-success-actions">
                    <Link to="/instant" className="btn btn-lime btn-md">Play now</Link>
                    <Button variant="secondary" size="md" onClick={() => { setActiveId(null); setUtr(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} icon={<RefreshCcw size={15} />}>New deposit</Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="qr-frame">
                    {qrImage && activeStage !== "cancelled" && activeStage !== "rejected" ? (
                      <img src={qrImage} alt={`UPI payment QR for order ${active.reference}`} />
                    ) : (
                      <div className="qr-placeholder">
                        <QrCode size={54} />
                        <strong>{activeStage === "rejected" || activeStage === "cancelled" ? "Order closed" : "QR unavailable"}</strong>
                        <span>{activeStage === "rejected" ? active.reviewNote || "This payment could not be verified." : activeStage === "cancelled" ? "This payment QR was cancelled." : "Generate a fresh QR to continue."}</span>
                      </div>
                    )}
                  </div>

                  <div className="qr-order-meta">
                    <div><span>Amount to pay</span><strong>{inr(active.amount)}</strong></div>
                    <div>
                      <span>Order reference</span>
                      <strong className="qr-reference">{active.reference} <button type="button" className="qr-copy" onClick={() => copyReference(active.reference)} aria-label="Copy order reference"><Copy size={13} /></button></strong>
                    </div>
                    {config.upiId && !config.hasUploadedQr && <div><span>UPI ID</span><strong>{config.upiId}</strong></div>}
                    {config.hasUploadedQr && config.payeeName && <div><span>Payee</span><strong>{config.payeeName}</strong></div>}
                  </div>

                  {activePending && (activeStage === "verifying" || active.utr) ? (
                    <div className="qr-verify-state">
                      <span className="qr-spinner" aria-hidden="true" />
                      <div><strong>Verifying your payment</strong><span>UTR <b>{active.utr}</b> submitted. This page checks automatically and updates your balance once verified.</span></div>
                    </div>
                  ) : activePending && (
                    <div className="qr-countdown">
                      <Timer size={15} />
                      {qrExpired
                        ? <span>QR expired. Create a new QR or submit the UTR below if you already paid.</span>
                        : <span>Pay within <strong>{formatCountdown(remainingMs)}</strong>. After paying, submit the UTR below.</span>}
                    </div>
                  )}

                  {(activeStage === "expired" || activeStage === "awaiting_payment" || activeStage === "cancelled" || activeStage === "rejected") && activePending && (
                    <div className="qr-actions">
                      <Button variant="secondary" size="sm" loading={cancelBusy} onClick={() => cancel(active.id)} icon={<XCircle size={14} />}>Cancel QR</Button>
                    </div>
                  )}

                  {showUtrForm && (
                    <form className="qr-utr-form" onSubmit={submitUtr}>
                      <Field label="Payment UTR / reference" required hint="The 12-digit reference shown in your UPI app after paying.">
                        <div className="qr-utr-row">
                          <Input
                            value={utr}
                            onChange={(event) => setUtr(event.target.value)}
                            placeholder="e.g. 426855129001"
                            minLength={6}
                            maxLength={40}
                            disabled={activeStage === "verifying" || !!active.utr}
                            required
                          />
                          <Button variant="primary" type="submit" loading={utrBusy} disabled={activeStage === "verifying" || !!active.utr} icon={<Upload size={15} />}>
                            {activeStage === "verifying" ? "Submitted" : "Submit UTR"}
                          </Button>
                        </div>
                      </Field>
                    </form>
                  )}

                  {activeStage === "rejected" && active.reviewNote && <p className="deposit-fineprint"><XCircle size={13} /> Reviewer note: {active.reviewNote}</p>}
                </>
              )}
            </div>
          ) : (
            <div className="qr-empty">
              <div className="qr-frame">
                {qrImage ? (
                  <img src={qrImage} alt="Payment QR" />
                ) : (
                  <div className="qr-placeholder">
                    <QrCode size={54} />
                    <strong>Generate your payment QR</strong>
                    <span>Enter an amount and generate a unique QR with the exact amount and order reference.</span>
                  </div>
                )}
              </div>
              <div className="qr-steps">
                <div><span>1</span><div><strong>Generate QR</strong><small>Choose an amount, then generate your payment QR.</small></div></div>
                <div><span>2</span><div><strong>Scan &amp; pay</strong><small>Pay the exact INR amount with any UPI app.</small></div></div>
                <div><span>3</span><div><strong>Verify &amp; play</strong><small>Submit the UTR; your wallet is credited once the payment is verified.</small></div></div>
              </div>
            </div>
          )}

          <p className="deposit-instructions">{config.instructions}</p>
          <p className="deposit-fineprint"><ShieldCheck size={13} /> All amounts are in Indian Rupees (INR). Every QR order, UTR and verification is recorded in the immutable ledger.</p>
        </section>

        <section className="panel deposit-form-panel">
          <div className="panel-head"><span><Smartphone size={15} /> {active ? "Start a new deposit" : config.hasUploadedQr ? "Pay with the collection QR" : "Generate a payment QR"}</span></div>
          <form className="deposit-form" onSubmit={create}>
            <Field label="Amount (INR)" required hint={`Minimum ${inr(config.min)}, maximum ${inr(config.max)}.`}>
              <div className="input-with-icon"><Coins size={16} /><Input type="number" min={config.min} max={config.max} step={10} value={amount} onChange={(event) => setAmount(Number(event.target.value))} required /></div>
            </Field>
            {presets.length > 0 && (
              <div className="deposit-presets">
                {presets.map((value) => (
                  <button type="button" key={value} className={amount === value ? "active" : ""} onClick={() => setAmount(value)}>{inr(value)}</button>
                ))}
              </div>
            )}
            <div className="deposit-preview">
              <span>You pay</span>
              <strong>{inr(Number.isFinite(amount) ? amount : 0)}</strong>
              <small>{inr(Number.isFinite(amount) ? amount : 0)} credited to your wallet after verification</small>
            </div>
            <Button variant={awaitingQr ? "secondary" : "primary"} size="lg" type="submit" loading={busy} disabled={disabled || hasVerifying || (activePending && !!active?.utr)} className="full-btn" icon={<QrCode size={16} />}>
              {awaitingQr ? "Generate new QR" : "Get payment QR"}
            </Button>
            {hasVerifying && <p className="form-note">A payment is already awaiting verification. Your wallet will be credited once confirmed.</p>}
            {!hasVerifying && activePending && !active?.utr && (
              <p className="form-note">Generating a new QR keeps your older unpaid QRs available in history for 20 minutes.</p>
            )}
            <p className="form-note">Your wallet starts empty. Add money via UPI QR, then play.</p>
          </form>
        </section>
      </div>

      <section className="panel deposit-history">
        <div className="panel-head"><span><Clock3 size={15} /> Deposit orders</span><Badge tone="outline">{deposits.length}</Badge></div>
        {!deposits.length ? (
          <EmptyState icon={<ArrowDownToLine size={22} />} title="No deposit orders yet" body="Generate a payment QR, pay it with any UPI app, and submit the UTR to credit your wallet." />
        ) : (
          <div className="deposit-list">
            {deposits.map((deposit) => {
              const stage = stageOf(deposit);
              const meta = STAGE_META[stage] || { label: deposit.status, tone: "outline" as const };
              return (
                <div className="deposit-row" key={deposit.id}>
                  <div>
                    <strong>{inr(deposit.amount)}</strong>
                    <span>
                      Order {deposit.reference} · {dateTime(deposit.createdAt)}
                      {deposit.utr ? ` · UTR ${deposit.utr}` : ""}
                      {deposit.creditedAmount > 0 ? ` · Credited ${inr(deposit.creditedAmount)}` : ""}
                    </span>
                  </div>
                  <div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    {deposit.status === "pending" && (
                      <button className="text-btn" onClick={() => { setActiveId(deposit.id); setUtr(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Open QR</button>
                    )}
                    {deposit.status === "pending" && !deposit.utr && (
                      <button className="text-btn" disabled={cancelBusy} onClick={() => cancel(deposit.id)}>Cancel</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="deposit-fineprint"><RefreshCcw size={13} /> Open orders refresh automatically. Unpaid QRs are valid for {config.expiryMinutes} minutes.</p>
      </section>
    </div>
  );
}
