import express from "express";
import { query, withTransaction } from "../db.js";
import { requireMaster, requireStaff } from "../middleware/auth.js";
import { appendAudit, requestMeta } from "../lib/audit.js";
import { lockAccount, walletTransaction } from "../services/wallet.js";
import { round2 } from "../services/gameEngine.js";
import { encryptJson } from "../lib/fieldCrypto.js";
import { withdrawalBankDetails } from "./withdrawals.js";

const router = express.Router();
router.use(requireStaff);
router.use(requireMaster);

function maskAccountNumber(value) {
  const number = String(value || "");
  return number.length > 4 ? `${"*".repeat(Math.min(8, number.length - 4))}${number.slice(-4)}` : "****";
}

function maskUpi(value) {
  const upi = String(value || "");
  if (!upi) return null;
  const [name, domain] = upi.split("@");
  if (!domain) return "***";
  return `${name.slice(0, 2)}***@${domain}`;
}

/**
 * Legacy rows created before migration 008 stored plaintext bank fields. When
 * an admin reads them, encrypt the details into bank_details_encrypted and
 * scrub the plaintext columns so the database no longer retains clear text.
 */
async function migrateLegacyBankRow(row) {
  if (row.bank_details_encrypted) return row;
  const hasPlain = row.bank_account_number || row.bank_account_holder || row.bank_name || row.bank_ifsc || row.upi_id;
  if (!hasPlain) return row;
  const details = withdrawalBankDetails(row);
  const encrypted = encryptJson(details);
  await query(
    `UPDATE withdrawal_requests
     SET bank_details_encrypted = $1, destination = destination_masked,
         bank_account_holder = NULL, bank_name = NULL, bank_account_number = NULL, bank_ifsc = NULL, upi_id = NULL
     WHERE id = $2 AND bank_details_encrypted IS NULL`,
    [encrypted, row.id]
  );
  return { ...row, bank_details_encrypted: encrypted, bank_account_holder: null, bank_name: null, bank_account_number: null, bank_ifsc: null, upi_id: null };
}

function serializeKyc(row) {
  return {
    id: row.id, accountId: row.account_id, player: row.display_name, email: row.email,
    legalName: row.legal_name, dateOfBirth: row.date_of_birth, country: row.country,
    address: row.address, documentType: row.document_type, documentReference: row.document_reference,
    status: row.status, reviewNote: row.review_note, submittedAt: row.submitted_at, reviewedAt: row.reviewed_at
  };
}

export function serializeAdminWithdrawal(row, reveal = false) {
  const details = withdrawalBankDetails(row);
  const accountNumber = details.accountNumber || row.bank_account_number || row.destination || "";
  return {
    id: row.id, accountId: row.account_id, player: row.display_name, email: row.email,
    amount: Number(row.amount), method: row.method, destination: row.destination_masked || maskAccountNumber(accountNumber),
    destinationMasked: row.destination_masked,
    bankDetails: {
      accountHolderName: details.accountHolderName || row.bank_account_holder || null,
      bankName: details.bankName || row.bank_name || null,
      accountNumber: reveal ? accountNumber : maskAccountNumber(accountNumber),
      ifscCode: details.ifscCode || row.bank_ifsc || null,
      upiId: reveal ? (details.upiId || row.upi_id || null) : maskUpi(details.upiId || row.upi_id),
      revealed: reveal
    },
    wagering: {
      required: Number(row.wagering_required || 0),
      completed: Number(row.wagering_completed || 0),
      depositTotal: Number(row.deposit_total || 0)
    },
    status: row.status,
    requestedAt: row.requested_at, reviewedAt: row.reviewed_at, paidAt: row.paid_at,
    paymentReference: row.payment_reference, reviewNote: row.review_note
  };
}

router.get("/kyc", async (req, res, next) => {
  try {
    const result = await query(
      `SELECT v.*, a.display_name, a.email FROM account_verifications v
       JOIN accounts a ON a.id=v.account_id ORDER BY
       CASE v.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, v.submitted_at DESC LIMIT 100`
    );
    res.json({ verifications: result.rows.map(serializeKyc) });
  } catch (error) { next(error); }
});

router.post("/kyc/:id/approve", async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM account_verifications WHERE id=$1 FOR UPDATE", [req.params.id]);
      const verification = row.rows[0];
      if (!verification) throw Object.assign(new Error("Verification not found."), { status: 404, code: "not_found" });
      if (verification.status === "approved") throw Object.assign(new Error("Already approved."), { status: 409, code: "already_reviewed" });
      await client.query("UPDATE account_verifications SET status='approved', reviewed_by=$1, reviewed_at=now(), review_note=$2, updated_at=now() WHERE id=$3", [req.account.id, String(req.body?.note || "").slice(0, 300) || null, verification.id]);
      await client.query("UPDATE kyc_documents SET status='approved', reviewed_by=$1, reviewed_at=now() WHERE verification_id=$2 AND status='pending'", [req.account.id, verification.id]);
      await client.query("INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)", [verification.account_id, "Identity verified", "Your identity verification was approved. You can now request withdrawals.", "/account/verification"]);
      await appendAudit(client, { actorId: req.account.id, action: "kyc.approved", entityType: "account_verification", entityId: verification.id, summary: "Approved identity verification", ip: requestMeta(req).ip });
      return { ...verification, status: "approved" };
    });
    res.json({ verification: serializeKyc(result), message: "Verification approved." });
  } catch (error) { next(error); }
});

router.post("/kyc/:id/reject", async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (reason.length < 4) throw Object.assign(new Error("Enter a rejection reason."), { status: 400, code: "invalid_reason" });
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM account_verifications WHERE id=$1 FOR UPDATE", [req.params.id]);
      const verification = row.rows[0];
      if (!verification) throw Object.assign(new Error("Verification not found."), { status: 404, code: "not_found" });
      if (verification.status === "approved") throw Object.assign(new Error("Approved verification cannot be rejected."), { status: 409, code: "already_reviewed" });
      await client.query("UPDATE account_verifications SET status='rejected', reviewed_by=$1, reviewed_at=now(), review_note=$2, updated_at=now() WHERE id=$3", [req.account.id, reason, verification.id]);
      await client.query("UPDATE kyc_documents SET status='rejected', reviewed_by=$1, reviewed_at=now() WHERE verification_id=$2 AND status='pending'", [req.account.id, verification.id]);
      await client.query("INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)", [verification.account_id, "Identity verification needs attention", reason, "/account/verification"]);
      await appendAudit(client, { actorId: req.account.id, action: "kyc.rejected", entityType: "account_verification", entityId: verification.id, summary: `Rejected identity verification: ${reason}`, ip: requestMeta(req).ip });
      return { ...verification, status: "rejected" };
    });
    res.json({ verification: serializeKyc(result), message: "Verification rejected." });
  } catch (error) { next(error); }
});

router.get("/withdrawals", async (req, res, next) => {
  try {
    const result = await query(
      `SELECT w.*, a.display_name, a.email FROM withdrawal_requests w
       JOIN accounts a ON a.id=w.account_id ORDER BY
       CASE w.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, w.requested_at DESC LIMIT 100`
    );
    const rows = await Promise.all(result.rows.map((row) => migrateLegacyBankRow(row).catch(() => row)));
    res.json({ requests: rows.map((row) => serializeAdminWithdrawal(row)) });
  } catch (error) { next(error); }
});

// Bank details are masked by default. Revealing the full account number / UPI
// requires an explicit reason and is written to the immutable audit trail.
router.post("/withdrawals/:id/reveal-bank", async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (reason.length < 4) {
      throw Object.assign(new Error("Enter a reason for revealing the full bank details (minimum 4 characters)."), { status: 400, code: "reason_required" });
    }
    const found = await query(
      `SELECT w.*, a.display_name, a.email FROM withdrawal_requests w JOIN accounts a ON a.id=w.account_id WHERE w.id = $1`,
      [req.params.id]
    );
    if (!found.rows[0]) throw Object.assign(new Error("Withdrawal request not found."), { status: 404, code: "not_found" });
    const row = await migrateLegacyBankRow(found.rows[0]);
    const details = withdrawalBankDetails(row);
    await withTransaction(async (client) => {
      await appendAudit(client, {
        actorId: req.account.id,
        action: "withdrawal.bank_details_revealed",
        entityType: "withdrawal_request",
        entityId: row.id,
        summary: `Revealed bank payout details for withdrawal ${row.id}: ${reason}`,
        after: { reason, accountNumberMasked: maskAccountNumber(details.accountNumber), bankName: details.bankName || null },
        ip: requestMeta(req).ip
      });
    });
    res.json({
      request: serializeAdminWithdrawal(row, true),
      bankDetails: {
        accountHolderName: details.accountHolderName || null,
        bankName: details.bankName || null,
        accountNumber: details.accountNumber || null,
        ifscCode: details.ifscCode || null,
        upiId: details.upiId || null
      },
      message: "Bank details revealed. This access has been recorded in the audit trail."
    });
  } catch (error) { next(error); }
});

router.post("/withdrawals/:id/approve", async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE", [req.params.id]);
      const request = row.rows[0];
      if (!request) throw Object.assign(new Error("Withdrawal request not found."), { status: 404, code: "not_found" });
      if (request.status !== "pending") throw Object.assign(new Error("Only pending requests can be approved."), { status: 409, code: "not_pending" });
      const account = await client.query("SELECT id, display_name, email FROM accounts WHERE id = $1", [request.account_id]);
      const details = withdrawalBankDetails(request);
      await client.query("UPDATE withdrawal_requests SET status='approved', reviewed_by=$1, reviewed_at=now(), review_note=$2 WHERE id=$3", [req.account.id, String(req.body?.note || "").slice(0, 300) || null, request.id]);
      await client.query("INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)", [request.account_id, "Withdrawal approved", `${Number(request.amount).toFixed(2)} tokens approved. The amount will be transferred to your bank account.`, "/account/withdraw"]);
      await appendAudit(client, { actorId: req.account.id, action: "withdrawal.approved", entityType: "withdrawal_request", entityId: request.id, summary: `Approved withdrawal of ${Number(request.amount).toFixed(2)} tokens`, after: { bankName: details.bankName || null, accountHolderName: details.accountHolderName || null, accountNumberMasked: maskAccountNumber(details.accountNumber || request.destination), ifscCode: details.ifscCode || null }, ip: requestMeta(req).ip });
      return { ...request, status: "approved", display_name: account.rows[0]?.display_name, email: account.rows[0]?.email };
    });
    res.json({ request: serializeAdminWithdrawal(result), message: "Withdrawal approved. Transfer the funds and record the bank reference." });
  } catch (error) { next(error); }
});

router.post("/withdrawals/:id/reject", async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (reason.length < 4) throw Object.assign(new Error("Enter a rejection reason."), { status: 400, code: "invalid_reason" });
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE", [req.params.id]);
      const request = row.rows[0];
      if (!request) throw Object.assign(new Error("Withdrawal request not found."), { status: 404, code: "not_found" });
      if (!["pending", "approved"].includes(request.status)) throw Object.assign(new Error("This request cannot be rejected."), { status: 409, code: "not_pending" });
      const account = await lockAccount(client, request.account_id);
      const balance = round2(Number(account.balance) + Number(request.amount));
      await client.query("UPDATE accounts SET balance=$1, updated_at=now() WHERE id=$2", [balance, request.account_id]);
      await walletTransaction(client, { accountId: request.account_id, type: "withdrawal_refund", amount: Number(request.amount), balanceAfter: balance, description: "Withdrawal request rejected", referenceType: "withdrawal_request", referenceId: request.id });
      await client.query("UPDATE withdrawal_requests SET status='rejected', reviewed_by=$1, reviewed_at=now(), review_note=$2 WHERE id=$3", [req.account.id, reason, request.id]);
      await client.query("INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)", [request.account_id, "Withdrawal rejected", `${reason} The tokens were returned to your wallet.`, "/account/withdraw"]);
      await appendAudit(client, { actorId: req.account.id, action: "withdrawal.rejected", entityType: "withdrawal_request", entityId: request.id, summary: `Rejected withdrawal: ${reason}`, ip: requestMeta(req).ip });
      const player = await client.query("SELECT display_name, email FROM accounts WHERE id = $1", [request.account_id]);
      return { ...request, status: "rejected", display_name: player.rows[0]?.display_name, email: player.rows[0]?.email };
    });
    res.json({ request: serializeAdminWithdrawal(result), message: "Withdrawal rejected and tokens returned." });
  } catch (error) { next(error); }
});

router.post("/withdrawals/:id/paid", async (req, res, next) => {
  try {
    const reference = String(req.body?.paymentReference || "").trim().slice(0, 120);
    if (reference.length < 4) throw Object.assign(new Error("Enter the bank payment reference / UTR."), { status: 400, code: "invalid_reference" });
    const result = await withTransaction(async (client) => {
      const row = await client.query("SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE", [req.params.id]);
      const request = row.rows[0];
      if (!request) throw Object.assign(new Error("Withdrawal not found."), { status: 404, code: "not_found" });
      if (request.status !== "approved") throw Object.assign(new Error("Approve the request before marking it paid."), { status: 409, code: "not_approved" });
      await client.query("UPDATE withdrawal_requests SET status='paid', paid_at=now(), payment_reference=$1 WHERE id=$2", [reference, request.id]);
      await client.query("INSERT INTO notifications (account_id, title, body, type, link) VALUES ($1,$2,$3,'system',$4)", [request.account_id, "Withdrawal paid to bank", `${Number(request.amount).toFixed(2)} tokens were transferred to your bank account. Bank reference: ${reference}.`, "/account/withdraw"]);
      await appendAudit(client, { actorId: req.account.id, action: "withdrawal.paid", entityType: "withdrawal_request", entityId: request.id, summary: `Marked bank withdrawal paid: ${reference}`, ip: requestMeta(req).ip });
      const player = await client.query("SELECT display_name, email FROM accounts WHERE id = $1", [request.account_id]);
      return { ...request, status: "paid", payment_reference: reference, display_name: player.rows[0]?.display_name, email: player.rows[0]?.email };
    });
    res.json({ request: serializeAdminWithdrawal(result), message: "Withdrawal marked paid." });
  } catch (error) { next(error); }
});

export default router;
