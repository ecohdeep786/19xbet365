import crypto from "node:crypto";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const webhookSecret = process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret";
const stamp = Date.now();
const playerEmail = `money.qa.${stamp}@19xbet365.test`;
const playerPassword = "MoneyQA#2026";

function makeClient() {
  let cookie = "";
  async function raw(path, { method = "GET", body, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    for (const item of res.headers.getSetCookie?.() || []) cookie = item.split(";")[0];
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }
  async function expect(path, options, expected) {
    const result = await raw(path, options);
    const allowed = Array.isArray(expected) ? expected : [expected];
    if (!allowed.includes(result.status)) {
      throw new Error(`${path}: expected ${allowed.join("/")}, got ${result.status}: ${JSON.stringify(result.data)}`);
    }
    return result.data;
  }
  return { raw, expect };
}

async function webhook(payload, { secret = webhookSecret, signature } = {}) {
  const rawBody = JSON.stringify(payload);
  const sig = signature !== undefined ? signature : crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const res = await fetch(`${base}/api/deposits/qr/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(sig ? { "x-19x-signature": sig } : {}) },
    body: rawBody
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const checks = {};
let webhookResponse = null;
try {
  const player = makeClient();
  const admin = makeClient();

  // 1. New player starts empty and must deposit before playing.
  const registered = await player.expect("/api/auth/register", {
    method: "POST",
    body: { email: playerEmail, password: playerPassword, displayName: "Money Flow QA" }
  }, 201);
  checks.newPlayerStartsEmpty = Number(registered.user.balance) === 0;
  const noFundsPlay = await player.raw("/api/games/limbo-velocity/play", { method: "POST", body: { stake: 10, params: { target: 2 } } });
  checks.depositRequiredBeforePlay = noFundsPlay.status === 400 && noFundsPlay.data.error === "insufficient_balance" && /deposit/i.test(noFundsPlay.data.message);

  // 2. QR config + generated order.
  const config = await player.expect("/api/deposits/config", {}, 200);
  checks.qrConfig = config.mode === "qr" && /@/.test(config.upiId) && config.min === 50 && config.max === 100000 && config.webhookConfigured === true;
  const first = await player.expect("/api/deposits", { method: "POST", body: { amount: 500 } }, 201);
  const order1 = first.deposit;
  checks.qrOrderCreated = order1.stage === "awaiting_payment" && order1.status === "pending" && /^19X-[A-Z0-9]{8}$/.test(order1.reference);
  checks.qrImageGenerated = typeof order1.qrImage === "string" && order1.qrImage.startsWith("data:image/png;base64,");
  checks.qrPayloadEncodesAmountAndRef = String(order1.qrPayload).startsWith("upi://pay?")
    && String(order1.qrPayload).includes("am=500.00") && String(order1.qrPayload).includes(encodeURIComponent(order1.reference))
    && String(order1.qrPayload).includes(encodeURIComponent(config.upiId));

  // 3. Submit UTR, block duplicate while verifying, bad webhook signatures/amounts.
  const utrBase = String(stamp).slice(-9);
  const utr1 = `4${utrBase}01`;
  const submitted = await player.expect(`/api/deposits/${order1.id}/utr`, { method: "POST", body: { utr: utr1 } }, 200);
  checks.utrSubmitted = submitted.deposit.stage === "verifying" && submitted.deposit.utr === utr1;
  const blockedNew = await player.raw("/api/deposits", { method: "POST", body: { amount: 100 } });
  checks.verifyingBlocksNewQr = blockedNew.status === 409 && blockedNew.data.error === "verification_pending";

  const badSig = await webhook({ eventId: `evt-${stamp}-bad`, reference: order1.reference, utr: utr1, amount: 500 }, { signature: "0".repeat(64) });
  checks.webhookRejectsBadSignature = badSig.status === 401;
  const noSig = await webhook({ eventId: `evt-${stamp}-none`, reference: order1.reference, utr: utr1, amount: 500 }, { signature: "" });
  checks.webhookRejectsMissingSignature = noSig.status === 401;
  const wrongAmount = await webhook({ eventId: `evt-${stamp}-mismatch`, reference: order1.reference, utr: utr1, amount: 499 });
  checks.webhookRejectsAmountMismatch = wrongAmount.status === 422 && wrongAmount.data.error === "amount_mismatch";
  const afterMismatch = await player.expect("/api/player/overview", {}, 200);
  checks.mismatchDoesNotCredit = Number(afterMismatch.user.balance) === 0;

  // 4. Signed webhook verification credits the paid amount 1:1 and is idempotent.
  const verifiedEvent = { eventId: `evt-${stamp}-ok`, reference: order1.reference, utr: utr1, amount: 500, currency: "INR" };
  webhookResponse = await webhook(verifiedEvent);
  checks.webhookCreditsDeposit = webhookResponse.status === 200 && webhookResponse.data.duplicate === false && webhookResponse.data.credited === 500;
  const replay = await webhook(verifiedEvent);
  checks.webhookIdempotent = replay.status === 200 && replay.data.duplicate === true;
  const afterWebhook = await player.expect("/api/player/overview", {}, 200);
  checks.firstDepositBalance = Number(afterWebhook.user.balance) === 500;
  const order1After = await player.expect(`/api/deposits/${order1.id}`, {}, 200);
  checks.orderStageCredited = order1After.deposit.stage === "credited" && order1After.deposit.verificationSource === "webhook" && order1After.deposit.creditedAmount === 500;

  const txns1 = await player.expect("/api/player/transactions?limit=10", {}, 200);
  checks.depositLedger = txns1.transactions.some((item) => item.type === "deposit" && Number(item.amount) === 500 && item.description.includes(order1.reference));
  checks.noBonusApplied = !txns1.transactions.some((item) => item.type === "deposit_bonus");

  // 5. Duplicate UTR is rejected on another order; cancel works before payment.
  const dupOrder = await player.expect("/api/deposits", { method: "POST", body: { amount: 100 } }, 201);
  const dupUtr = await player.raw(`/api/deposits/${dupOrder.deposit.id}/utr`, { method: "POST", body: { utr: utr1 } });
  checks.duplicateUtrRejected = dupUtr.status === 409 && dupUtr.data.error === "duplicate_utr";
  const cancelled = await player.expect(`/api/deposits/${dupOrder.deposit.id}/cancel`, { method: "POST" }, 200);
  checks.cancelBeforePayment = cancelled.deposit.stage === "cancelled";

  // 6. Admin manual verification path with UTR + received amount.
  await admin.expect("/api/auth/login", { method: "POST", body: { email: "admin@19xbet365.test", password: "19X#2026" } }, 200);
  const second = await player.expect("/api/deposits", { method: "POST", body: { amount: 250 } }, 201);
  const order2 = second.deposit;
  const queue = await admin.expect("/api/admin/deposits?status=pending", {}, 200);
  const queued = queue.deposits.find((item) => item.id === order2.id);
  checks.adminQueueShowsOrder = Boolean(queued) && queued.stage === "awaiting_payment" && queued.qrImage?.startsWith("data:image/png");
  checks.adminWebhookIndicator = queue.verification?.webhookConfigured === true;
  const approveWithoutUtr = await admin.raw(`/api/admin/deposits/${order2.id}/approve`, { method: "POST", body: { paidAmount: 250, note: "No UTR" } });
  checks.manualApproveRequiresUtr = approveWithoutUtr.status === 400 && approveWithoutUtr.data.error === "utr_required";
  const utr2 = `4${utrBase}02`;
  const manual = await admin.expect(`/api/admin/deposits/${order2.id}/approve`, {
    method: "POST",
    body: { utr: utr2, paidAmount: 250, note: "Matched in QA bank statement" }
  }, 200);
  checks.adminManualApproval = manual.credited === 250 && manual.deposit.stage === "credited" && manual.deposit.verificationSource === "admin";
  const afterManual = await player.expect("/api/player/overview", {}, 200);
  checks.secondDepositBalance = Number(afterManual.user.balance) === 750;

  // 7. Reject flow.
  const third = await player.expect("/api/deposits", { method: "POST", body: { amount: 100 } }, 201);
  await player.expect(`/api/deposits/${third.deposit.id}/utr`, { method: "POST", body: { utr: `4${utrBase}03` } }, 200);
  const rejected = await admin.expect(`/api/admin/deposits/${third.deposit.id}/reject`, { method: "POST", body: { reason: "UTR not found in statement" } }, 200);
  checks.adminRejectFlow = rejected.deposit.status === "rejected";
  const afterReject = await player.expect("/api/player/overview", {}, 200);
  checks.rejectDoesNotCredit = Number(afterReject.user.balance) === 750;

  // 8. Deposit mode disable/restore.
  await admin.expect("/api/admin/settings/depositMode", { method: "PATCH", body: { value: "disabled" } }, 200);
  const blockedDisabled = await player.raw("/api/deposits", { method: "POST", body: { amount: 100 } });
  checks.disabledModeBlocksQr = blockedDisabled.status === 403 && blockedDisabled.data.error === "deposits_disabled";
  await admin.expect("/api/admin/settings/depositMode", { method: "PATCH", body: { value: "qr" } }, 200);

  // 9. KYC + 3x wagering gate.
  const kyc = await player.expect("/api/verification", {
    method: "POST",
    body: {
      legalName: "Money Flow QA", dateOfBirth: "1994-05-12", country: "India",
      address: "14 Meridian Street, Mumbai", documentType: "national_id", documentReference: "KYC-MONEY-QA"
    }
  }, 201);
  const kycQueue = await admin.expect("/api/admin/compliance/kyc", {}, 200);
  const kycItem = kycQueue.verifications.find((item) => item.email === playerEmail);
  checks.kycSubmitted = Boolean(kycItem) && kyc.verification.status === "pending";
  await admin.expect(`/api/admin/compliance/kyc/${kycItem.id}/approve`, { method: "POST", body: { note: "QA KYC approved" } }, 200);

  const configBeforeWager = await player.expect("/api/withdrawals/config", {}, 200);
  checks.wageringRequiredIsThreeTimes = configBeforeWager.config.wagerMultiplier === 3
    && configBeforeWager.config.wagering.deposited === 750
    && configBeforeWager.config.wagering.required === 2250
    && configBeforeWager.config.wagering.wagered === 0
    && configBeforeWager.config.wagering.eligible === false;
  const bankPayload = {
    amount: 500, accountHolderName: "Money Flow QA", bankName: "State Bank of India",
    accountNumber: "123456789012", confirmAccountNumber: "123456789012", ifscCode: "SBIN0001234", upiId: "moneyqa@upi"
  };
  const earlyWithdrawal = await player.raw("/api/withdrawals", { method: "POST", body: bankPayload });
  checks.withdrawalBlockedBeforeWagering = earlyWithdrawal.status === 403 && earlyWithdrawal.data.error === "wagering_required";

  // Wager 2250 tokens (90 x 25) on Limbo at 1.2x (82.5% win chance, 99% RTP).
  let limboRounds = 0;
  for (let i = 0; i < 90; i += 1) {
    await player.expect("/api/games/limbo-velocity/play", { method: "POST", body: { stake: 25, params: { target: 1.2 } } }, 201);
    limboRounds += 1;
  }
  const configAfterWager = await player.expect("/api/withdrawals/config", {}, 200);
  checks.wageringProgressTracked = configAfterWager.config.wagering.wagered === 2250
    && configAfterWager.config.wagering.remaining === 0
    && configAfterWager.config.wagering.eligible === true
    && limboRounds === 90;

  // 10. Bank detail validation, withdrawal request, admin approval, payout.
  const badIfsc = await player.raw("/api/withdrawals", { method: "POST", body: { ...bankPayload, ifscCode: "BAD" } });
  checks.ifscValidated = badIfsc.status === 400 && badIfsc.data.error === "invalid_ifsc";
  const mismatch = await player.raw("/api/withdrawals", { method: "POST", body: { ...bankPayload, confirmAccountNumber: "999999999999" } });
  checks.accountConfirmValidated = mismatch.status === 400 && mismatch.data.error === "account_number_mismatch";

  const balanceBeforeWithdrawal = Number((await player.expect("/api/player/overview", {}, 200)).user.balance);
  const withdrawal = await player.expect("/api/withdrawals", { method: "POST", body: bankPayload }, 201);
  checks.withdrawalRequested = withdrawal.request.status === "pending" && withdrawal.request.method === "bank"
    && withdrawal.request.accountNumberMasked === "********9012" && withdrawal.request.bankName === "State Bank of India"
    && Math.abs(withdrawal.balance - (balanceBeforeWithdrawal - 500)) < 0.01;
  const duplicatePending = await player.raw("/api/withdrawals", { method: "POST", body: { ...bankPayload, amount: 50 } });
  checks.secondPendingWithdrawalBlocked = duplicatePending.status === 400 || duplicatePending.status === 409;

  const adminWithdrawals = await admin.expect("/api/admin/compliance/withdrawals", {}, 200);
  const adminItem = adminWithdrawals.requests.find((item) => item.id === withdrawal.request.id);
  checks.adminSeesMaskedBankDetailsByDefault = Boolean(adminItem)
    && adminItem.bankDetails.accountHolderName === "Money Flow QA"
    && adminItem.bankDetails.bankName === "State Bank of India"
    && adminItem.bankDetails.accountNumber === "********9012"
    && adminItem.bankDetails.ifscCode === "SBIN0001234"
    && adminItem.bankDetails.upiId === "mo***@upi"
    && adminItem.wagering.required === 2250 && adminItem.wagering.completed === 2250
    && adminItem.wagering.depositTotal === 750;
  const revealed = await admin.expect(`/api/admin/compliance/withdrawals/${withdrawal.request.id}/reveal-bank`, { method: "POST", body: { reason: "QA payout verification" } }, 200);
  checks.adminRevealShowsFullBankDetails = revealed.bankDetails?.accountNumber === "123456789012"
    && revealed.bankDetails?.upiId === "moneyqa@upi"
    && revealed.bankDetails?.ifscCode === "SBIN0001234";

  await admin.expect(`/api/admin/compliance/withdrawals/${withdrawal.request.id}/approve`, { method: "POST", body: { note: "Approved bank payout" } }, 200);
  const paid = await admin.expect(`/api/admin/compliance/withdrawals/${withdrawal.request.id}/paid`, { method: "POST", body: { paymentReference: `UTR-WD-${stamp}` } }, 200);
  checks.adminApprovedAndPaid = paid.request.status === "paid" && paid.request.paymentReference === `UTR-WD-${stamp}`;
  const finalRequests = await player.expect("/api/withdrawals", {}, 200);
  const playerHistory = finalRequests.requests.find((item) => item.id === withdrawal.request.id);
  checks.playerSeesPaidWithMaskedBank = playerHistory?.status === "paid" && playerHistory.accountNumberMasked === "********9012" && !JSON.stringify(playerHistory).includes("123456789012");
  const finalTxns = await player.expect("/api/player/transactions?limit=20", {}, 200);
  checks.withdrawalLedger = finalTxns.transactions.some((item) => item.type === "withdrawal_request" && Number(item.amount) === -500);
  const finalOverview = await player.expect("/api/player/overview", {}, 200);
  checks.finalBalanceMatchesLedger = Math.abs((Number(finalOverview.user.balance) - (balanceBeforeWithdrawal - 500))) < 0.01;

  const pass = Object.values(checks).every(Boolean);
  console.log(JSON.stringify({ playerEmail, order1: order1.reference, order1Credited: 500, manualCredited: 250, wagerRequirement: 2250, withdrawal: 500, checks, pass }, null, 2));
  if (!pass) process.exitCode = 1;
} catch (error) {
  console.error(error.stack || error.message);
  if (webhookResponse) console.error("last webhook:", JSON.stringify(webhookResponse));
  process.exitCode = 1;
}
