import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { requestMeta } from "../lib/audit.js";
import {
  assertDepositAvailable, cancelDepositOrder, createDepositOrder, getDepositSettings,
  getPlayerDeposit, listPlayerDeposits, publicDepositConfig, processQrPaymentWebhook, serializeDeposit,
  submitDepositUtr, verifyWebhookSignature
} from "../services/deposits.js";

const router = express.Router();

router.get("/config", requireAuth, async (req, res, next) => {
  try {
    const depositSettings = await getDepositSettings();
    res.json(publicDepositConfig(depositSettings));
  } catch (error) {
    next(error);
  }
});

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const rows = await listPlayerDeposits(req.account.id, 30);
    res.json({ deposits: rows.map((row) => serializeDeposit(row)) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const row = await getPlayerDeposit(req.account.id, req.params.id);
    if (!row) throw Object.assign(new Error("Deposit order not found."), { status: 404, code: "not_found" });
    res.json({ deposit: serializeDeposit(row) });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAuth, async (req, res, next) => {
  try {
    if (req.account.emailVerified === false) {
      throw Object.assign(new Error("Verify your email address before adding money. Resend the verification link from your account."), { status: 403, code: "email_verification_required" });
    }
    const depositSettings = await getDepositSettings();
    assertDepositAvailable(depositSettings);
    const row = await createDepositOrder({
      accountId: req.account.id,
      amount: req.body?.amount,
      ip: requestMeta(req).ip
    });
    res.status(201).json({
      deposit: serializeDeposit(row),
      message: `Payment QR generated for ₹${Number(row.amount).toFixed(2)}. Scan it with any UPI app, then submit your UTR.`
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/utr", requireAuth, async (req, res, next) => {
  try {
    if (req.account.emailVerified === false) {
      throw Object.assign(new Error("Verify your email address before adding money. Resend the verification link from your account."), { status: 403, code: "email_verification_required" });
    }
    const result = await submitDepositUtr({
      id: req.params.id,
      accountId: req.account.id,
      utr: req.body?.utr,
      ip: requestMeta(req).ip
    });
    res.json({
      deposit: serializeDeposit(result.deposit),
      message: result.unchanged
        ? "This payment reference is already being verified."
        : "UTR submitted. Your payment is now being verified; funds are credited to your wallet automatically once confirmed."
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    const row = await cancelDepositOrder({
      id: req.params.id,
      accountId: req.account.id,
      ip: requestMeta(req).ip
    });
    res.json({ deposit: serializeDeposit(row), message: "Payment QR cancelled." });
  } catch (error) {
    next(error);
  }
});

/**
 * Signed QR payment verification callback.
 *
 * The payment notification relay (bank/UPI notification service) signs the
 * raw JSON body with HMAC-SHA256 using QR_PAYMENT_WEBHOOK_SECRET and sends the
 * hex digest in the `x-19x-signature` header. Matching orders are credited
 * automatically and idempotently.
 */
router.post("/qr/webhook", async (req, res, next) => {
  try {
    const signature = verifyWebhookSignature(
      req.rawBody || Buffer.alloc(0),
      req.headers["x-19x-signature"],
      req.headers["x-19x-timestamp"] || null
    );
    if (!signature.ok) {
      if (signature.reason === "not_configured") {
        return res.status(503).json({ error: "verification_not_configured", message: "QR payment verification webhook is not configured on this server." });
      }
      if (signature.reason === "stale_timestamp" || signature.reason === "invalid_timestamp") {
        return res.status(401).json({ error: signature.reason, message: "Webhook timestamp is missing, invalid or outside the allowed replay window." });
      }
      return res.status(401).json({ error: "invalid_signature", message: "Webhook signature verification failed." });
    }
    const body = req.body || {};
    const result = await processQrPaymentWebhook({
      eventId: body.eventId || body.event_id || body.id,
      reference: body.reference || body.orderReference,
      utr: body.utr || body.paymentReference,
      amount: body.amount ?? body.paidAmount,
      currency: body.currency || "INR",
      payload: body,
      ip: requestMeta(req).ip
    });
    if (!result.ok) {
      return res.status(result.status || 409).json({ error: result.code, message: result.message, duplicate: result.duplicate });
    }
    return res.json({
      ok: true,
      duplicate: result.duplicate,
      credited: result.credited,
      reference: result.deposit?.reference,
      referenceId: result.deposit?.id,
      status: result.deposit?.status,
      balance: result.balance
    });
  } catch (error) {
    next(error);
  }
});

export default router;
