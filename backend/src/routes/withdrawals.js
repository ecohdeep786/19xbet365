import express from "express";
import { query, withTransaction } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { appendAudit, requestMeta } from "../lib/audit.js";
import { lockAccount, walletTransaction } from "../services/wallet.js";
import { getWageringProgress } from "../services/deposits.js";
import { round2 } from "../services/gameEngine.js";
import { decryptJson, encryptJson } from "../lib/fieldCrypto.js";

const router = express.Router();

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_PATTERN = /^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}$/;

function maskAccountNumber(value) {
  const number = String(value || "");
  return number.length > 4 ? `${"*".repeat(Math.min(8, number.length - 4))}${number.slice(-4)}` : "****";
}

function maskDestination(row) {
  if (row.destination_masked) return row.destination_masked;
  const last4 = maskAccountNumber(row.destination);
  return row.bank_ifsc ? `${last4} · ${row.bank_ifsc}` : last4;
}

function maskUpi(value) {
  const upi = String(value || "");
  if (!upi) return null;
  const [name, domain] = upi.split("@");
  if (!domain) return "***";
  return `${name.slice(0, 2)}***@${domain}`;
}

export function withdrawalBankDetails(row) {
  if (row.bank_details_encrypted) {
    try {
      return decryptJson(row.bank_details_encrypted) || {};
    } catch {
      return {};
    }
  }
  return {
    accountHolderName: row.bank_account_holder || null,
    bankName: row.bank_name || null,
    accountNumber: row.bank_account_number || row.destination || null,
    ifscCode: row.bank_ifsc || null,
    upiId: row.upi_id || null
  };
}

function serialize(row) {
  const details = withdrawalBankDetails(row);
  const accountNumber = details.accountNumber || row.bank_account_number || row.destination || "";
  return {
    id: row.id,
    amount: Number(row.amount),
    method: row.method,
    destination: maskDestination(row),
    bankName: details.bankName || row.bank_name || null,
    accountHolderName: details.accountHolderName || row.bank_account_holder || null,
    accountNumberMasked: maskAccountNumber(accountNumber),
    ifscCode: details.ifscCode || row.bank_ifsc || null,
    upiId: maskUpi(details.upiId || row.upi_id),
    status: row.status,
    requestedAt: row.requested_at,
    reviewedAt: row.reviewed_at,
    paidAt: row.paid_at,
    paymentReference: row.payment_reference,
    reviewNote: row.review_note,
    wageringRequired: Number(row.wagering_required || 0),
    wageringCompleted: Number(row.wagering_completed || 0),
    depositTotal: Number(row.deposit_total || 0)
  };
}

async function configFor(accountId) {
  const progress = await getWageringProgress(accountId);
  const verification = await query("SELECT status FROM account_verifications WHERE account_id=$1", [accountId]);
  const kycStatus = verification.rows[0]?.status || "not_started";
  const kycApproved = !progress.kycRequired || kycStatus === "approved";
  return {
    enabled: progress.withdrawalsEnabled,
    min: progress.min,
    max: progress.max,
    kycRequired: progress.kycRequired,
    kycStatus,
    wagerMultiplier: progress.multiplier,
    wagering: {
      deposited: progress.deposited,
      required: progress.required,
      wagered: progress.wagered,
      remaining: progress.remaining,
      hasDeposit: progress.hasDeposit,
      eligible: progress.eligible,
      gameWagered: progress.gameWagered,
      sportsWagered: progress.sportsWagered,
      fantasyWagered: progress.fantasyWagered
    },
    canRequest: progress.withdrawalsEnabled && kycApproved && progress.eligible
  };
}

router.get("/config", requireAuth, async (req, res, next) => {
  try {
    res.json({ config: await configFor(req.account.id) });
  } catch (error) { next(error); }
});

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const result = await query("SELECT * FROM withdrawal_requests WHERE account_id=$1 ORDER BY requested_at DESC LIMIT 50", [req.account.id]);
    res.json({ requests: result.rows.map(serialize) });
  } catch (error) { next(error); }
});

router.post("/", requireAuth, async (req, res, next) => {
  try {
    if (req.account.emailVerified === false) {
      throw Object.assign(new Error("Verify your email address before requesting a withdrawal. Resend the verification link from your account."), { status: 403, code: "email_verification_required" });
    }
    const config = await configFor(req.account.id);
    if (!config.enabled) throw Object.assign(new Error("Withdrawals are disabled by platform operations."), { status: 403, code: "withdrawals_disabled" });
    if (config.kycRequired && config.kycStatus !== "approved") {
      throw Object.assign(new Error("Complete identity verification before requesting a withdrawal."), { status: 403, code: "kyc_required" });
    }
    if (!config.wagering.hasDeposit) {
      throw Object.assign(
        new Error("Add money via UPI QR first. Withdrawals unlock after you wager 3× your deposited amount."),
        { status: 403, code: "deposit_required", details: { wagering: config.wagering } }
      );
    }
    if (!config.wagering.eligible) {
      throw Object.assign(
        new Error(`Wager ₹${config.wagering.remaining.toFixed(2)} more to reach the ${config.wagerMultiplier}× wagering requirement (₹${config.wagering.wagered.toFixed(2)} / ₹${config.wagering.required.toFixed(2)}).`),
        { status: 403, code: "wagering_required", details: { wagering: config.wagering } }
      );
    }
    const amount = round2(Number(req.body?.amount));
    if (!Number.isFinite(amount) || amount < config.min || amount > config.max) {
      throw Object.assign(new Error(`Withdrawal amount must be between ₹${config.min} and ₹${config.max}.`), { status: 400, code: "invalid_amount" });
    }

    const accountHolderName = String(req.body?.accountHolderName || "").trim().replace(/\s+/g, " ").slice(0, 120);
    const bankName = String(req.body?.bankName || "").trim().replace(/\s+/g, " ").slice(0, 100);
    const accountNumber = String(req.body?.accountNumber || "").trim().replace(/\s+/g, "");
    const confirmAccountNumber = String(req.body?.confirmAccountNumber ?? accountNumber).trim().replace(/\s+/g, "");
    const ifscCode = String(req.body?.ifscCode || "").trim().toUpperCase().replace(/\s+/g, "");
    const upiId = String(req.body?.upiId || "").trim().slice(0, 100) || null;
    if (accountHolderName.length < 2 || !/[A-Za-z]/.test(accountHolderName)) {
      throw Object.assign(new Error("Enter the bank account holder's full name."), { status: 400, code: "invalid_account_holder" });
    }
    if (bankName.length < 2) {
      throw Object.assign(new Error("Enter your bank name."), { status: 400, code: "invalid_bank_name" });
    }
    if (!/^\d{6,34}$/.test(accountNumber)) {
      throw Object.assign(new Error("Enter a valid bank account number (6–34 digits)."), { status: 400, code: "invalid_account_number" });
    }
    if (accountNumber !== confirmAccountNumber) {
      throw Object.assign(new Error("The bank account numbers do not match."), { status: 400, code: "account_number_mismatch" });
    }
    if (!IFSC_PATTERN.test(ifscCode)) {
      throw Object.assign(new Error("Enter a valid 11-character IFSC code (for example HDFC0001234)."), { status: 400, code: "invalid_ifsc" });
    }
    if (upiId && !UPI_PATTERN.test(upiId)) {
      throw Object.assign(new Error("Enter a valid UPI ID or leave the optional field blank."), { status: 400, code: "invalid_upi" });
    }

    const destinationMasked = `${maskAccountNumber(accountNumber)} · ${ifscCode}`;
    const result = await withTransaction(async (client) => {
      const account = await lockAccount(client, req.account.id);
      if (!account || account.status !== "active") throw Object.assign(new Error("This account cannot request a withdrawal."), { status: 403, code: "account_restricted" });
      if (Number(account.balance) < amount) throw Object.assign(new Error("Your wallet balance is too low for this withdrawal."), { status: 400, code: "insufficient_balance" });
      const progress = await getWageringProgress(req.account.id, client);
      if (!progress.hasDeposit || !progress.eligible) {
        throw Object.assign(new Error("The 3× wagering requirement is no longer met."), { status: 403, code: "wagering_required" });
      }
      const pending = await client.query("SELECT COUNT(*) AS count FROM withdrawal_requests WHERE account_id=$1 AND status IN ('pending','approved')", [req.account.id]);
      if (Number(pending.rows[0].count) > 0) throw Object.assign(new Error("You already have a withdrawal request awaiting review or payout."), { status: 409, code: "withdrawal_pending" });
      const balance = round2(Number(account.balance) - amount);
      await client.query("UPDATE accounts SET balance=$1, updated_at=now() WHERE id=$2", [balance, req.account.id]);
      await walletTransaction(client, {
        accountId: req.account.id,
        type: "withdrawal_request",
        amount: -amount,
        balanceAfter: balance,
        description: `Withdrawal request · Bank transfer · ${destinationMasked}`,
        referenceType: "withdrawal_request"
      });
      // Sensitive payout details are encrypted at rest (AES-256-GCM). The
      // legacy plaintext columns are intentionally left NULL for new requests.
      const encryptedBankDetails = encryptJson({
        accountHolderName,
        bankName,
        accountNumber,
        ifscCode,
        upiId
      });
      const request = await client.query(
        `INSERT INTO withdrawal_requests
          (account_id, amount, method, destination, destination_masked,
           bank_details_encrypted, wagering_required, wagering_completed, deposit_total)
         VALUES ($1,$2,'bank',$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          req.account.id, amount, destinationMasked, destinationMasked, encryptedBankDetails,
          progress.required, progress.wagered, progress.deposited
        ]
      );
      await client.query(
        "INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)",
        [req.account.id, "Withdrawal requested", `₹${amount.toFixed(2)} withdrawal requested to ${bankName} ${destinationMasked}. Master Admin approval is required before the bank transfer is made.`, "/account/withdraw"]
      );
      await appendAudit(client, {
        actorId: req.account.id,
        action: "withdrawal.requested",
        entityType: "withdrawal_request",
        entityId: request.rows[0].id,
        summary: `Requested ₹${amount.toFixed(2)} bank withdrawal`,
        after: {
          amount, method: "bank", bankName, accountHolderName,
          accountNumberMasked: maskAccountNumber(accountNumber), ifscCode,
          wageringRequired: progress.required, wageringCompleted: progress.wagered, deposited: progress.deposited
        },
        ip: requestMeta(req).ip
      });
      return { request: request.rows[0], balance };
    });
    res.status(201).json({
      request: serialize(result.request),
      balance: result.balance,
      message: "Withdrawal request submitted. After Master Admin approval the amount is transferred to your bank account."
    });
  } catch (error) { next(error); }
});

router.post("/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM withdrawal_requests WHERE id=$1 AND account_id=$2 FOR UPDATE", [req.params.id, req.account.id]);
      const request = row.rows[0];
      if (!request) throw Object.assign(new Error("Withdrawal request not found."), { status: 404, code: "not_found" });
      if (request.status !== "pending") throw Object.assign(new Error("Only pending requests can be cancelled."), { status: 409, code: "not_pending" });
      const account = await lockAccount(client, req.account.id);
      const balance = round2(Number(account.balance) + Number(request.amount));
      await client.query("UPDATE accounts SET balance=$1, updated_at=now() WHERE id=$2", [balance, req.account.id]);
      await walletTransaction(client, {
        accountId: req.account.id,
        type: "withdrawal_refund",
        amount: Number(request.amount),
        balanceAfter: balance,
        description: "Withdrawal request cancelled",
        referenceType: "withdrawal_request",
        referenceId: request.id
      });
      await client.query("UPDATE withdrawal_requests SET status='cancelled', reviewed_at=now() WHERE id=$1", [request.id]);
      await appendAudit(client, { actorId: req.account.id, action: "withdrawal.cancelled", entityType: "withdrawal_request", entityId: request.id, summary: "Cancelled withdrawal request", ip: requestMeta(req).ip });
      return { request: { ...request, status: "cancelled" }, balance };
    });
    res.json({ request: serialize(result.request), balance: result.balance, message: "Withdrawal request cancelled and amount returned to your wallet." });
  } catch (error) { next(error); }
});

export default router;
