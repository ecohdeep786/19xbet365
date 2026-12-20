import crypto from "node:crypto";
import QRCode from "qrcode";
import { query, withTransaction } from "../db.js";
import { config } from "../config.js";
import { appendAudit } from "../lib/audit.js";
import { lockAccount, walletTransaction } from "./wallet.js";
import { round2 } from "./gameEngine.js";

const DEPOSIT_MODES = ["qr", "manual_review", "sandbox", "disabled"];
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_QR_IMAGE_BYTES = 600_000;

function randomReference() {
  const bytes = crypto.randomBytes(8);
  let body = "";
  for (const byte of bytes) body += REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length];
  return `19X-${body}`;
}

export function normalizeUtr(value) {
  return String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "");
}

export function isValidUtr(value) {
  return /^[A-Z0-9]{6,40}$/.test(normalizeUtr(value));
}

export function maskUtr(value) {
  const utr = normalizeUtr(value);
  if (!utr) return "";
  return utr.length <= 4 ? "****" : `${"*".repeat(Math.max(4, utr.length - 4))}${utr.slice(-4)}`;
}

export async function getDepositSettings(client = null) {
  const runner = client || { query };
  const result = await runner.query(
    "SELECT key, value FROM platform_settings WHERE key = ANY($1::text[])",
    [[
      "depositMode", "depositUpiId", "depositPayeeName", "depositQrImageUrl", "depositQrImageData",
      "depositInstructions", "depositMin", "depositMax", "depositQrExpiryMinutes"
    ]]
  );
  const map = Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
  const rawMode = String(map.depositMode || "qr");
  const mode = DEPOSIT_MODES.includes(rawMode) ? rawMode : "qr";
  return {
    mode,
    upiId: String(map.depositUpiId || "").trim(),
    payeeName: String(map.depositPayeeName || "19xbet365").trim(),
    qrImageUrl: String(map.depositQrImageUrl || "").trim(),
    qrImageData: String(map.depositQrImageData || "").trim(),
    instructions: String(map.depositInstructions || ""),
    min: Math.max(1, Number(map.depositMin) || 50),
    max: Math.max(1, Number(map.depositMax) || 100000),
    expiryMinutes: Math.min(1440, Math.max(1, Number(map.depositQrExpiryMinutes) || 20))
  };
}

export function assertDepositAvailable(depositSettings) {
  if (depositSettings.mode === "disabled") {
    throw Object.assign(new Error("Deposits are currently disabled by platform operations."), { status: 403, code: "deposits_disabled" });
  }
}

export function buildUpiPayload({ upiId, payeeName, amount, reference }) {
  const params = new URLSearchParams();
  params.set("pa", upiId);
  params.set("pn", payeeName || "19xbet365");
  params.set("am", Number(amount).toFixed(2));
  params.set("cu", "INR");
  params.set("tr", reference);
  params.set("tn", `19xbet365 ${reference}`);
  return `upi://pay?${params.toString()}`;
}

export function serializeDeposit(row, now = new Date()) {
  if (!row) return null;
  let stage = row.status;
  if (row.status === "pending") {
    if (row.utr) stage = "verifying";
    else if (row.qr_expires_at && new Date(row.qr_expires_at).getTime() <= now.getTime()) stage = "expired";
    else stage = "awaiting_payment";
  } else if (row.status === "approved") {
    stage = "credited";
  }
  const approved = row.status === "approved";
  return {
    id: row.id,
    amount: Number(row.amount),
    method: row.method,
    reference: row.reference,
    note: row.note,
    status: row.status,
    stage,
    qrPayload: row.qr_payload || null,
    qrImage: row.qr_image_data || null,
    qrExpiresAt: row.qr_expires_at || null,
    utr: row.utr || null,
    utrSubmittedAt: row.utr_submitted_at || null,
    paymentCurrency: row.payment_currency || "INR",
    paidAmount: row.paid_amount == null ? (approved ? Number(row.amount) : null) : Number(row.paid_amount),
    creditedAmount: Number(row.credited_amount || 0),
    verificationSource: row.verification_source || null,
    bonusAmount: Number(row.bonus_amount || 0),
    reviewNote: row.review_note,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    verifiedAt: approved ? row.reviewed_at : null
  };
}

export function publicDepositConfig(depositSettings) {
  return {
    mode: depositSettings.mode,
    currency: "INR",
    upiId: depositSettings.upiId,
    payeeName: depositSettings.payeeName,
    qrImageUrl: depositSettings.qrImageUrl,
    qrImageData: depositSettings.qrImageData,
    hasUploadedQr: Boolean(depositSettings.qrImageData || depositSettings.qrImageUrl),
    instructions: depositSettings.instructions,
    min: depositSettings.min,
    max: depositSettings.max,
    expiryMinutes: depositSettings.expiryMinutes,
    webhookConfigured: Boolean(config.qrWebhookSecret),
    livePaymentsEnabled: config.paymentsLive,
    tokenRate: "INR"
  };
}

export async function createDepositOrder({ accountId, amount: rawAmount, ip = null }) {
  const depositSettings = await getDepositSettings();
  assertDepositAvailable(depositSettings);
  const amount = round2(Number(rawAmount));
  if (!Number.isFinite(amount) || amount < depositSettings.min || amount > depositSettings.max) {
    throw Object.assign(
      new Error(`Enter a deposit between ₹${depositSettings.min.toLocaleString("en-IN")} and ₹${depositSettings.max.toLocaleString("en-IN")}.`),
      { status: 400, code: "invalid_amount" }
    );
  }
  const staticQrImage = depositSettings.qrImageData || depositSettings.qrImageUrl || "";
  if (!depositSettings.upiId && !staticQrImage) {
    throw Object.assign(
      new Error("The payment collection QR is not configured yet. Ask platform operations to upload the collection QR in Configuration."),
      { status: 503, code: "qr_not_configured" }
    );
  }
  const pendingSubmitted = await query(
    "SELECT id FROM deposit_requests WHERE account_id = $1 AND status = 'pending' AND utr IS NOT NULL LIMIT 1",
    [accountId]
  );
  if (pendingSubmitted.rows[0]) {
    throw Object.assign(
      new Error("A payment reference is already awaiting verification. Wait for it to be credited before generating another QR."),
      { status: 409, code: "verification_pending" }
    );
  }
  const pendingUnpaid = await query(
    "SELECT count(*)::int AS count FROM deposit_requests WHERE account_id = $1 AND status = 'pending' AND utr IS NULL AND (qr_expires_at IS NULL OR qr_expires_at > now())",
    [accountId]
  );
  if (pendingUnpaid.rows[0].count >= 3) {
    throw Object.assign(
      new Error("You already have three active payment QRs. Cancel an older QR before generating another."),
      { status: 429, code: "too_many_pending" }
    );
  }

  const expiresAt = new Date(Date.now() + depositSettings.expiryMinutes * 60_000).toISOString();
  let reference = randomReference();
  let attempts = 0;
  while (attempts < 6) {
    const clash = await query("SELECT 1 FROM deposit_requests WHERE upper(btrim(reference)) = upper($1) LIMIT 1", [reference]);
    if (!clash.rows[0]) break;
    reference = randomReference();
    attempts += 1;
  }
  let payload = null;
  let qrImageData = null;
  if (staticQrImage) {
    // The operator uploads the real collection QR (bank/UPI QR). Each order
    // still gets a unique reference and expiry for UTR verification.
    payload = depositSettings.upiId
      ? buildUpiPayload({ upiId: depositSettings.upiId, payeeName: depositSettings.payeeName, amount, reference })
      : null;
    qrImageData = staticQrImage;
    return insertDepositOrder({ accountId, amount, reference, payload, qrImageData, expiresAt, ip });
  }
  payload = buildUpiPayload({
    upiId: depositSettings.upiId,
    payeeName: depositSettings.payeeName,
    amount,
    reference
  });
  qrImageData = await QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 360,
    color: { dark: "#1d4268", light: "#ffffff" }
  });
  if (qrImageData.length > MAX_QR_IMAGE_BYTES) {
    throw Object.assign(new Error("Could not generate a compact payment QR. Contact support."), { status: 500, code: "qr_generation_failed" });
  }
  return insertDepositOrder({ accountId, amount, reference, payload, qrImageData, expiresAt, ip });
}

async function insertDepositOrder({ accountId, amount, reference, payload, qrImageData, expiresAt, ip }) {
  return withTransaction(async (client) => {
    const existing = await client.query("SELECT 1 FROM deposit_requests WHERE upper(btrim(reference)) = upper($1) LIMIT 1", [reference]);
    if (existing.rows[0]) throw Object.assign(new Error("Could not reserve a unique payment reference. Try again."), { status: 409, code: "reference_collision" });
    const result = await client.query(
      `INSERT INTO deposit_requests
        (account_id, amount, method, reference, status, payment_currency, qr_payload, qr_image_data, qr_expires_at)
       VALUES ($1,$2,'qr',$3,'pending','INR',$4,$5,$6) RETURNING *`,
      [accountId, amount, reference, payload, qrImageData, expiresAt]
    );
    const row = result.rows[0];
    await client.query(
      `INSERT INTO notifications (account_id, title, body, type, link)
       VALUES ($1,$2,$3,'system','/account/deposit')`,
      [accountId, "Payment QR generated", `Scan the QR and pay ₹${amount.toFixed(2)} for ${reference}. Your wallet is credited automatically once the payment is verified.`]
    );
    await appendAudit(client, {
      actorId: accountId,
      action: "deposit.qr_created",
      entityType: "deposit_request",
      entityId: row.id,
      summary: `Generated payment QR for ₹${amount.toFixed(2)} · ${reference}`,
      after: { amount, reference, expiresAt },
      ip
    });
    return row;
  });
}

export async function submitDepositUtr({ id, accountId, utr: rawUtr, ip = null }) {
  const utr = normalizeUtr(rawUtr);
  if (!isValidUtr(utr)) {
    throw Object.assign(new Error("Enter the payment UTR / reference shown in your UPI or bank app (6–40 letters and numbers)."), { status: 400, code: "invalid_utr" });
  }
  const outcome = await withTransaction(async (client) => {
    const locked = await client.query(
      "SELECT * FROM deposit_requests WHERE id = $1 AND account_id = $2 FOR UPDATE",
      [id, accountId]
    );
    const deposit = locked.rows[0];
    if (!deposit) throw Object.assign(new Error("Deposit order not found."), { status: 404, code: "not_found" });
    if (deposit.status !== "pending") {
      throw Object.assign(new Error("This deposit order can no longer accept a payment reference."), { status: 409, code: "not_pending" });
    }
    if (deposit.utr) {
      if (normalizeUtr(deposit.utr) === utr) return { deposit, unchanged: true };
      throw Object.assign(new Error("A different payment reference has already been submitted for this order."), { status: 409, code: "utr_already_submitted" });
    }
    const duplicate = await client.query(
      "SELECT 1 FROM deposit_requests WHERE id <> $1 AND upper(btrim(utr)) = upper($2) AND status IN ('pending','approved') LIMIT 1",
      [deposit.id, utr]
    );
    if (duplicate.rows[0]) {
      throw Object.assign(new Error("That payment reference is already attached to another deposit."), { status: 409, code: "duplicate_utr" });
    }
    const updated = await client.query(
      "UPDATE deposit_requests SET utr = $1, utr_submitted_at = now() WHERE id = $2 RETURNING *",
      [utr, deposit.id]
    );
    await client.query(
      `INSERT INTO notifications (account_id, title, body, type, link)
       VALUES ($1,$2,$3,'system','/account/deposit')`,
      [accountId, "Payment reference received", `We are verifying UTR ${utr} for order ${deposit.reference}. Funds are credited to your wallet automatically after verification.`]
    );
    await appendAudit(client, {
      actorId: accountId,
      action: "deposit.utr_submitted",
      entityType: "deposit_request",
      entityId: deposit.id,
      summary: `Submitted payment UTR for ₹${Number(deposit.amount).toFixed(2)} deposit order ${deposit.reference}`,
      after: { utr: maskUtr(utr), reference: deposit.reference },
      ip
    });
    return { deposit: updated.rows[0], unchanged: false };
  });
  return outcome;
}

export async function cancelDepositOrder({ id, accountId, ip = null }) {
  return withTransaction(async (client) => {
    const locked = await client.query(
      "SELECT * FROM deposit_requests WHERE id = $1 AND account_id = $2 FOR UPDATE",
      [id, accountId]
    );
    const deposit = locked.rows[0];
    if (!deposit) throw Object.assign(new Error("Deposit order not found."), { status: 404, code: "not_found" });
    if (deposit.status !== "pending") throw Object.assign(new Error("Only pending payment orders can be cancelled."), { status: 409, code: "not_pending" });
    if (deposit.utr) {
      throw Object.assign(new Error("A payment reference is already being verified for this order, so it cannot be cancelled."), { status: 409, code: "verification_in_progress" });
    }
    const updated = await client.query(
      "UPDATE deposit_requests SET status = 'cancelled', reviewed_at = now(), review_note = $1 WHERE id = $2 RETURNING *",
      ["Cancelled by player before payment", deposit.id]
    );
    await appendAudit(client, {
      actorId: accountId,
      action: "deposit.cancelled",
      entityType: "deposit_request",
      entityId: deposit.id,
      summary: `Cancelled payment QR for ₹${Number(deposit.amount).toFixed(2)} · ${deposit.reference}`,
      ip
    });
    return updated.rows[0];
  });
}

async function creditLockedDeposit(client, deposit, { reviewerId = null, source, utr, amount, note, ip = null }) {
  const normalizedUtr = normalizeUtr(utr || deposit.utr);
  if (!normalizedUtr || !isValidUtr(normalizedUtr)) {
    throw Object.assign(new Error("Enter the payment UTR / bank reference before crediting this deposit."), { status: 400, code: "utr_required" });
  }
  const creditedAmount = round2(Number(amount ?? deposit.amount));
  if (!Number.isFinite(creditedAmount) || creditedAmount <= 0 || creditedAmount > 10_000_000) {
    throw Object.assign(new Error("Enter the amount received in the bank or UPI account."), { status: 400, code: "invalid_amount" });
  }
  const duplicate = await client.query(
    "SELECT 1 FROM deposit_requests WHERE id <> $1 AND upper(btrim(utr)) = upper($2) AND status IN ('pending','approved') LIMIT 1",
    [deposit.id, normalizedUtr]
  );
  if (duplicate.rows[0]) {
    throw Object.assign(new Error("That payment reference is already attached to another deposit."), { status: 409, code: "duplicate_utr" });
  }
  const account = await lockAccount(client, deposit.account_id);
  if (!account) throw Object.assign(new Error("Player account not found."), { status: 404, code: "not_found" });
  const balance = round2(Number(account.balance) + creditedAmount);
  await client.query("UPDATE accounts SET balance = $1, updated_at = now() WHERE id = $2", [balance, deposit.account_id]);
  await walletTransaction(client, {
    accountId: deposit.account_id,
    type: "deposit",
    amount: creditedAmount,
    balanceAfter: balance,
    description: `QR deposit credited · ${deposit.reference}`,
    referenceType: "deposit_request",
    referenceId: deposit.id,
    createdBy: reviewerId
  });
  const reviewNote = note || (source === "webhook"
    ? "Payment verified automatically by QR notification"
    : "Payment verified by Master Admin");
  const updated = await client.query(
    `UPDATE deposit_requests
     SET status = 'approved', bonus_amount = 0, reviewed_by = $1, review_note = $2, reviewed_at = now(),
         utr = $3, paid_amount = $4, credited_amount = $4, verification_source = $5
     WHERE id = $6 RETURNING *`,
    [reviewerId, reviewNote, normalizedUtr, creditedAmount, source, deposit.id]
  );
  await client.query(
    `INSERT INTO notifications (account_id, title, body, type, link)
     VALUES ($1,$2,$3,'game','/account/wallet')`,
    [deposit.account_id, "Deposit credited", `₹${creditedAmount.toFixed(2)} was credited to your wallet after QR payment verification (order ${deposit.reference}).`]
  );
  await appendAudit(client, {
    actorId: reviewerId,
    action: "deposit.credited",
    entityType: "deposit_request",
    entityId: deposit.id,
    summary: `Credited ₹${creditedAmount.toFixed(2)} for verified QR deposit ${deposit.reference}`,
    before: { status: deposit.status, balance: Number(account.balance) },
    after: { status: "approved", balance, creditedAmount, utr: normalizedUtr, reference: deposit.reference, source },
    ip
  });
  return { request: updated.rows[0], balance, credited: creditedAmount };
}

export async function approveDeposit({ id, reviewerId, reviewNote = null, utr = null, amount = null, ip = null }) {
  return withTransaction(async (client) => {
    const result = await client.query("SELECT * FROM deposit_requests WHERE id = $1 FOR UPDATE", [id]);
    const deposit = result.rows[0];
    if (!deposit) throw Object.assign(new Error("Deposit order not found."), { status: 404, code: "not_found" });
    if (deposit.status !== "pending") {
      throw Object.assign(new Error("This deposit order has already been finalised."), { status: 409, code: "already_reviewed" });
    }
    return creditLockedDeposit(client, deposit, {
      reviewerId,
      source: "admin",
      utr: utr || deposit.utr,
      amount: amount == null || amount === "" ? deposit.amount : amount,
      note: reviewNote,
      ip
    });
  });
}

export async function rejectDeposit({ id, reviewerId, reason, ip = null }) {
  return withTransaction(async (client) => {
    const requestResult = await client.query("SELECT * FROM deposit_requests WHERE id = $1 FOR UPDATE", [id]);
    const request = requestResult.rows[0];
    if (!request) throw Object.assign(new Error("Deposit order not found."), { status: 404, code: "not_found" });
    if (request.status !== "pending") {
      throw Object.assign(new Error("This deposit order has already been reviewed."), { status: 409, code: "already_reviewed" });
    }
    await client.query(
      "UPDATE deposit_requests SET status = 'rejected', reviewed_by = $1, review_note = $2, reviewed_at = now() WHERE id = $3",
      [reviewerId, reason, request.id]
    );
    await client.query(
      `INSERT INTO notifications (account_id, title, body, type, link)
       VALUES ($1,$2,$3,'security','/account/deposit')`,
      [request.account_id, "Deposit could not be verified", `Your payment for order ${request.reference} could not be verified. ${reason}`]
    );
    await appendAudit(client, {
      actorId: reviewerId,
      action: "deposit.rejected",
      entityType: "deposit_request",
      entityId: request.id,
      summary: `Rejected ₹${Number(request.amount).toFixed(2)} QR deposit ${request.reference}: ${reason}`,
      before: { status: request.status },
      after: { status: "rejected", reason, reference: request.reference },
      ip
    });
    return { request: { ...request, status: "rejected", review_note: reason } };
  });
}

/**
 * Verify a QR payment webhook signature.
 *
 * Supported formats:
 *  - Legacy: x-19x-signature: <hex hmac of raw body>
 *  - Timestamped (recommended): x-19x-timestamp: <unix seconds> plus
 *    x-19x-signature: sha256=<hex hmac of `${timestamp}.${rawBody}`>, or a
 *    combined header `t=<unix>,v1=<hex>`.
 *
 * Dual-secret rotation: QR_PAYMENT_WEBHOOK_SECRET and the optional
 * QR_PAYMENT_WEBHOOK_SECRET_PREVIOUS are both accepted during rotation, so a
 * relay can switch secrets without dropping legitimate callbacks.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, timestampHeader = null) {
  const secrets = [config.qrWebhookSecret, config.qrWebhookSecretPrevious].filter(Boolean);
  if (!secrets.length) return { ok: false, reason: "not_configured" };
  let providedRaw = String(signatureHeader || "").trim();
  let embeddedTimestamp = null;
  if (/t=\d+/i.test(providedRaw) && /v1=/i.test(providedRaw)) {
    const parts = Object.fromEntries(providedRaw.split(",").map((part) => part.split("=").map((item) => item.trim())));
    embeddedTimestamp = parts.t || null;
    providedRaw = parts.v1 || "";
  }
  const provided = providedRaw.replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) return { ok: false, reason: "invalid_signature" };

  const timestamp = String(timestampHeader || embeddedTimestamp || "").trim();
  let signedPayload = rawBody || Buffer.alloc(0);
  let timestamped = false;
  if (timestamp) {
    if (!/^\d{9,12}$/.test(timestamp)) return { ok: false, reason: "invalid_timestamp" };
    const skew = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
    if (skew > config.qrWebhookToleranceSeconds) return { ok: false, reason: "stale_timestamp" };
    const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8");
    signedPayload = Buffer.concat([Buffer.from(`${timestamp}.`, "utf8"), bodyBuffer]);
    timestamped = true;
  }

  const actual = Buffer.from(provided, "hex");
  for (const secret of secrets) {
    const expected = crypto.createHmac("sha256", secret).update(signedPayload).digest();
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
      return { ok: true, timestamped, legacy: !timestamped };
    }
  }
  return { ok: false, reason: "invalid_signature" };
}

function rejectResponseFromEvent(event) {
  const reason = event.reason || "rejected";
  const map = {
    not_found: { status: 404, code: "deposit_not_found", message: "No deposit order matches that payment reference." },
    ambiguous_reference: { status: 409, code: "ambiguous_reference", message: "Payment reference matches more than one order; manual review required." },
    already_credited: { status: 409, code: "already_credited", message: "This order was already credited with a different UTR." },
    not_payable: { status: 409, code: "not_payable", message: "This deposit order is no longer payable." },
    amount_mismatch: { status: 422, code: "amount_mismatch", message: "Paid amount does not match the QR order amount." },
    invalid_currency: { status: 422, code: "invalid_currency", message: "Unsupported payment currency." },
    duplicate_utr: { status: 409, code: "duplicate_utr", message: "That UTR is already attached to another deposit." }
  };
  return { ok: false, duplicate: Boolean(event.provider_event_id), ...(map[reason] || { status: 409, code: reason, message: "Payment notification rejected." }) };
}

export async function processQrPaymentWebhook({ eventId, reference, utr: rawUtr, amount: rawAmount, currency = "INR", payload = {}, ip = null }) {
  const providerEventId = String(eventId || "").trim().slice(0, 160);
  const referenceClean = String(reference || "").trim().toUpperCase().slice(0, 120);
  const utr = normalizeUtr(rawUtr);
  const amount = round2(Number(rawAmount));
  const currencyCode = String(currency || "INR").trim().toUpperCase();
  if (!providerEventId) throw Object.assign(new Error("eventId is required."), { status: 400, code: "invalid_event" });
  if (!referenceClean) throw Object.assign(new Error("reference is required."), { status: 400, code: "invalid_reference" });
  if (!isValidUtr(utr)) throw Object.assign(new Error("A valid payment UTR is required."), { status: 400, code: "invalid_utr" });
  if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error("A positive paid amount is required."), { status: 400, code: "invalid_amount" });
  if (currencyCode !== "INR") throw Object.assign(new Error("Only INR payments are accepted."), { status: 422, code: "invalid_currency" });

  const run = () => withTransaction(async (client) => {
    const seen = await client.query("SELECT * FROM qr_payment_events WHERE provider_event_id = $1 FOR UPDATE", [providerEventId]);
    if (seen.rows[0]) {
      const event = seen.rows[0];
      if (event.status === "processed" && event.deposit_id) {
        const dep = await client.query("SELECT * FROM deposit_requests WHERE id = $1", [event.deposit_id]);
        const acct = dep.rows[0] ? await client.query("SELECT balance FROM accounts WHERE id = $1", [dep.rows[0].account_id]) : { rows: [] };
        return { ok: true, duplicate: true, deposit: dep.rows[0], balance: acct.rows[0] ? Number(acct.rows[0].balance) : null, credited: Number(event.amount) };
      }
      return rejectResponseFromEvent(event);
    }

    const insertEvent = async (status, reason, depositId = null) => {
      await client.query(
        `INSERT INTO qr_payment_events
          (provider_event_id, reference, utr, amount, currency, status, reason, deposit_id, payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [providerEventId, referenceClean, utr, amount, currencyCode, status, reason, depositId, JSON.stringify(payload || {})]
      );
    };

    const matches = await client.query(
      "SELECT * FROM deposit_requests WHERE upper(btrim(reference)) = upper($1) ORDER BY created_at DESC LIMIT 2 FOR UPDATE",
      [referenceClean]
    );
    if (matches.rows.length === 0) {
      await insertEvent("rejected", "not_found");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "not_found" });
    }
    if (matches.rows.length > 1) {
      await insertEvent("rejected", "ambiguous_reference");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "ambiguous_reference" });
    }
    const deposit = matches.rows[0];
    if (deposit.status === "approved") {
      if (deposit.utr && normalizeUtr(deposit.utr) === utr) {
        await insertEvent("processed", null, deposit.id);
        const acct = await client.query("SELECT balance FROM accounts WHERE id = $1", [deposit.account_id]);
        return { ok: true, duplicate: true, deposit, balance: Number(acct.rows[0].balance), credited: Number(deposit.credited_amount || deposit.amount) };
      }
      await insertEvent("rejected", "already_credited");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "already_credited" });
    }
    if (deposit.status !== "pending") {
      await insertEvent("rejected", "not_payable");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "not_payable" });
    }
    if (Math.abs(Number(deposit.amount) - amount) > 0.005) {
      await insertEvent("rejected", "amount_mismatch");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "amount_mismatch" });
    }
    const duplicateUtr = await client.query(
      "SELECT 1 FROM deposit_requests WHERE id <> $1 AND upper(btrim(utr)) = upper($2) AND status IN ('pending','approved') LIMIT 1",
      [deposit.id, utr]
    );
    if (duplicateUtr.rows[0]) {
      await insertEvent("rejected", "duplicate_utr");
      return rejectResponseFromEvent({ provider_event_id: providerEventId, reason: "duplicate_utr" });
    }
    const credited = await creditLockedDeposit(client, deposit, {
      reviewerId: null,
      source: "webhook",
      utr,
      amount: Number(deposit.amount),
      note: `Verified automatically · event ${providerEventId}`,
      ip
    });
    await insertEvent("processed", null, deposit.id);
    return { ok: true, duplicate: false, deposit: credited.request, balance: credited.balance, credited: credited.credited };
  });

  try {
    return await run();
  } catch (error) {
    // Concurrent duplicate callback: the other transaction committed the event.
    if (error?.code === "23505") {
      const existing = await query("SELECT * FROM qr_payment_events WHERE provider_event_id = $1", [providerEventId]);
      if (existing.rows[0]) {
        const event = existing.rows[0];
        if (event.status === "processed" && event.deposit_id) {
          const dep = await query("SELECT * FROM deposit_requests WHERE id = $1", [event.deposit_id]);
          const acct = dep.rows[0] ? await query("SELECT balance FROM accounts WHERE id = $1", [dep.rows[0].account_id]) : { rows: [] };
          return { ok: true, duplicate: true, deposit: dep.rows[0], balance: acct.rows[0] ? Number(acct.rows[0].balance) : null, credited: Number(event.amount) };
        }
        return rejectResponseFromEvent(event);
      }
    }
    throw error;
  }
}

export async function listPlayerDeposits(accountId, limit = 30) {
  const result = await query(
    "SELECT * FROM deposit_requests WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2",
    [accountId, limit]
  );
  return result.rows;
}

export async function getPlayerDeposit(accountId, id) {
  const result = await query("SELECT * FROM deposit_requests WHERE account_id = $1 AND id = $2", [accountId, id]);
  return result.rows[0] || null;
}

/**
 * Turnover and deposit progress used to gate bank withdrawals.
 * Withdrawal unlocks when total wagered turnover reaches the configured
 * multiple (default 3x) of all verified deposits, and at least one deposit
 * has been made.
 */
export async function getWageringProgress(accountId, runner = { query }) {
  const settingsRes = await runner.query(
    "SELECT key, value FROM platform_settings WHERE key = ANY($1::text[])",
    [["withdrawalWagerMultiplier", "withdrawalMin", "withdrawalMax", "withdrawalsEnabled", "kycRequired"]]
  );
  const settings = Object.fromEntries(settingsRes.rows.map((row) => [row.key, row.value]));
  const rawMultiplier = Number(settings.withdrawalWagerMultiplier);
  const multiplier = Number.isFinite(rawMultiplier) && rawMultiplier >= 0 ? rawMultiplier : 3;
  const result = await runner.query(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM transactions WHERE account_id = $1 AND type = 'deposit'), 0) AS deposited,
       COALESCE((SELECT SUM(bet) FROM game_rounds WHERE account_id = $1 AND status = 'settled'), 0) AS game_wagered,
       COALESCE((SELECT SUM(stake) FROM bets WHERE account_id = $1 AND status IN ('won','lost','cashed_out')), 0) AS sports_wagered,
       COALESCE((SELECT SUM(entry_fee) FROM fantasy_entries WHERE account_id = $1 AND status = 'settled'), 0) AS fantasy_wagered`,
    [accountId]
  );
  const row = result.rows[0];
  const deposited = round2(Number(row.deposited));
  const wagered = round2(Number(row.game_wagered) + Number(row.sports_wagered) + Number(row.fantasy_wagered));
  const required = round2(deposited * multiplier);
  const remaining = Math.max(0, round2(required - wagered));
  const hasDeposit = deposited > 0;
  const eligible = hasDeposit && remaining <= 0;
  return {
    deposited,
    multiplier,
    required,
    wagered,
    remaining,
    hasDeposit,
    eligible,
    gameWagered: round2(Number(row.game_wagered)),
    sportsWagered: round2(Number(row.sports_wagered)),
    fantasyWagered: round2(Number(row.fantasy_wagered)),
    withdrawalsEnabled: settings.withdrawalsEnabled !== false,
    min: round2(Number(settings.withdrawalMin || 500)),
    max: round2(Number(settings.withdrawalMax || 50000)),
    kycRequired: settings.kycRequired !== false
  };
}
