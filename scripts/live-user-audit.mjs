import crypto from "node:crypto";
import { ensureCollectionQr } from "./test-qr.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const WEBHOOK_SECRET = process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret";
const OUT = "C:/Users/Administrator/19xbet365/capture/live-audit-2026-11-25";
mkdirSync(OUT, { recursive: true });

const stamp = Date.now();
const email = `audit.${stamp}@19xbet365.test`;
const password = "Audit#2026";
const utrBase = String(stamp).slice(-9);
const utr1 = `3${utrBase}01`;
const utr2 = `3${utrBase}02`;
const bank = {
  holder: "Audit Player",
  bankName: "State Bank of India",
  account: "123456789012",
  ifsc: "SBIN0001234",
  upi: "audit.player@upi"
};
const payoutRef = `UTR-WD-${utrBase}`;

const checks = [];
const pageErrors = [];
const consoleErrors = [];
const state = {};

function check(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 500) });
  if (!pass) console.log(`FAIL ${name}: ${String(detail).slice(0, 300)}`);
}

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });

async function openPage(label, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, baseURL: BASE });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(`[${label}] ${message.text()}`); });
  page.on("pageerror", (error) => pageErrors.push(`[${label}] ${error.message}`));
  return { context, page };
}

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: `${OUT}/${name}.jpeg`, quality: 82, type: "jpeg", fullPage });
}
async function txt(page) { return page.locator("body").innerText(); }
async function go(page, path) {
  await page.goto(path, { waitUntil: "networkidle" });
  await page.waitForTimeout(450);
}
async function login(page, emailValue, passwordValue) {
  await go(page, "/#/login");
  await page.getByPlaceholder("you@example.com").fill(emailValue);
  await page.getByPlaceholder("Your password").fill(passwordValue);
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForTimeout(1200);
}
async function webhook(payload) {
  const raw = JSON.stringify(payload);
  const signature = crypto.createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex");
  const res = await fetch(`${BASE}/api/deposits/qr/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-19x-signature": signature },
    body: raw
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`webhook failed: ${res.status} ${JSON.stringify(data)}`);
  return data;
}
async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

try {
  const uploadedQr = await ensureCollectionQr(BASE);
  // -------------------------------------------------------------------------
  // 1. Visitor: public sections
  // -------------------------------------------------------------------------
  const { context: visitorCtx, page: visitor } = await openPage("visitor");
  await go(visitor, "/#/");
  const homeText = await txt(visitor);
  check("home renders", /Play beyond|Live right now/i.test(homeText));
  check("home shows UPI QR deposit message", /UPI QR deposits|Internal QR deposits/i.test(homeText), "QR trust band");
  check("home game count still present", /59/.test(homeText));
  await shot(visitor, "01-home-visitor");

  const publicRoutes = [
    ["/#/sports", /Sportsbook|Upcoming|Live/i, "sports"],
    ["/#/live", /Live/i, "live sports"],
    ["/#/virtuals", /Virtual/i, "virtuals"],
    ["/#/fantasy", /Fantasy/i, "fantasy"],
    ["/#/casino", /Casino|Slots/i, "casino"],
    ["/#/live-casino", /Live casino|Live Casino/i, "live casino"],
    ["/#/slots", /Slots/i, "slots"],
    ["/#/instant", /Instant|Originals/i, "instant"],
    ["/#/bingo", /Bingo/i, "bingo category"],
    ["/#/poker", /Poker/i, "poker category"],
    ["/#/tv-games", /TV|Game show|Wheel/i, "tv games category"],
    ["/#/lotto", /Lotto/i, "lotto category"],
    ["/#/toto", /Toto/i, "toto category"],
    ["/#/scratch-cards", /Scratch/i, "scratch category"],
    ["/#/hunting-fishing", /Fishing|Hunting/i, "fishing category"],
    ["/#/quick-play", /Quick/i, "quick play category"],
    ["/#/promotions", /Instant UPI Deposits|UPI|Promotions/i, "promotions"],
    ["/#/tournaments", /Tournament/i, "tournaments"],
    ["/#/statistics", /settled|Statistics/i, "statistics"],
    ["/#/help", /Help|Getting started/i, "help"],
    ["/#/about", /About 19xbet365/i, "about"],
    ["/#/terms", /Terms and Conditions/i, "terms"],
    ["/#/privacy", /Privacy Policy/i, "privacy"],
    ["/#/responsible-gaming", /Responsible Gaming/i, "responsible page"],
    ["/#/aml", /AML/i, "aml"],
    ["/#/bonus-terms", /Bonus Terms/i, "bonus terms"]
  ];
  const routeFailures = [];
  for (const [path, pattern, label] of publicRoutes) {
    await go(visitor, path);
    const body = await txt(visitor);
    const ok = pattern.test(body) && !/page not found/i.test(body) && !/404/i.test(body) && !/something went wrong/i.test(body);
    if (!ok) routeFailures.push(`${label}(${path})`);
  }
  check("all public and category routes render", routeFailures.length === 0, routeFailures.join(", "));
  state.publicRoutesChecked = publicRoutes.length;

  // Game catalogue page before login prompts sign-in.
  await go(visitor, "/#/game/nova-fruits");
  check("game page shows sign-in gate for visitors", /Sign in to play/i.test(await txt(visitor)));

  // -------------------------------------------------------------------------
  // 2. New player registration: empty wallet -> deposit first
  // -------------------------------------------------------------------------
  await go(visitor, "/#/register");
  await visitor.getByPlaceholder("How should we call you?").fill("Audit Player");
  await visitor.getByPlaceholder("you@example.com").fill(email);
  await visitor.getByPlaceholder("Create password").fill(password);
  await visitor.getByPlaceholder("Repeat password").fill(password);
  await visitor.getByLabel(/I am 18 or older/i).check();
  await visitor.getByRole("button", { name: /Create account/i }).click();
  await visitor.waitForURL(/\/account/, { timeout: 15000 });
  await visitor.waitForTimeout(1000);
  const accountText = await txt(visitor);
  state.startBalance = (await visitor.locator(".account-balance-block strong").first().innerText().catch(() => "")) || "";
  check("registration completes", visitor.url().includes("#/account"), visitor.url());
  check("new player starts with an empty wallet", /0\.00/.test(state.startBalance), state.startBalance);
  check("empty wallet shows deposit-first prompt", /Deposit first to start playing/i.test(accountText));
  check("player dashboard renders", /Welcome back|AT A GLANCE/i.test(accountText));
  await shot(visitor, "02-new-player-dashboard");

  // Trying to play before depositing is rejected with a deposit instruction.
  await go(visitor, "/#/game/dice-roll");
  await visitor.waitForSelector(".game-action", { timeout: 15000 });
  await visitor.locator(".game-action").first().click();
  await visitor.waitForTimeout(1200);
  const blockedBody = await txt(visitor);
  const blockedToast = await visitor.locator(".toast-stack").innerText().catch(() => "");
  check("playing before deposit is blocked with deposit instruction", /Add money via UPI QR|wallet is empty|Deposit first/i.test(`${blockedBody} ${blockedToast}`), `${blockedToast.slice(0, 160)}`);
  await shot(visitor, "03-deposit-required-gate");

  // 3. Deposit flow 1: generate QR -> submit UTR -> signed QR webhook auto-verifies.
  await go(visitor, "/#/account/deposit");
  const depositInitialText = await txt(visitor);
  check("deposit page explains UPI QR flow and INR wallet", /Add money via UPI QR|Choose an amount, generate a payment QR/i.test(depositInitialText) && /INR|Indian Rupees/i.test(depositInitialText));
  await visitor.locator(".deposit-form input[type='number']").fill("1000");
  await visitor.getByRole("button", { name: /Get payment QR/i }).click();
  await visitor.waitForSelector(".qr-order .qr-frame img", { timeout: 15000 });
  await visitor.waitForTimeout(400);
  const qrSrc = await visitor.locator(".qr-order .qr-frame img").getAttribute("src");
  const ref1Text = await visitor.locator(".qr-reference").innerText();
  const ref1 = (ref1Text.match(/19X-[A-Z0-9]{8}/) || [])[0] || "";
  state.ref1 = ref1;
  check("admin-uploaded collection QR is shown on the deposit page", typeof qrSrc === "string" && qrSrc === uploadedQr && qrSrc.startsWith("data:image/png;base64,"), String(qrSrc).slice(0, 40));
  check("QR order reference and amount displayed", /^19X-[A-Z0-9]{8}$/.test(ref1) && /₹1,000\.00/.test(await visitor.locator(".qr-order-meta").innerText()), ref1);
  await shot(visitor, "04-deposit-qr");

  await visitor.getByPlaceholder(/4268/).fill(utr1);
  await visitor.getByRole("button", { name: /Submit UTR/i }).click();
  await visitor.waitForSelector(".qr-verify-state", { timeout: 10000 });
  check("UTR submission moves order to verification", /Verifying your payment/i.test(await visitor.locator(".qr-order").innerText()));
  await shot(visitor, "05-deposit-verifying");

  const webhook1 = await webhook({ eventId: `audit-${stamp}-1`, reference: ref1, utr: utr1, amount: 1000, currency: "INR" });
  check("signed QR notification credits the order", webhook1.ok === true && webhook1.credited === 1000, JSON.stringify(webhook1).slice(0, 160));
  await visitor.waitForSelector(".qr-success", { timeout: 12000 });
  await visitor.waitForTimeout(600);
  const successText = await visitor.locator(".qr-order").innerText();
  const balanceAfterAuto = await visitor.locator(".account-balance-block strong").first().innerText();
  check("player page auto-updates to credited", /1,000\.00 credited|Payment credited/i.test(successText), successText.slice(0, 120));
  check("wallet balance updated after auto verification", /1,000\.00/.test(balanceAfterAuto), balanceAfterAuto);
  check("order history shows credited stage", /Payment credited/i.test(await visitor.locator(".deposit-history").innerText()));
  await shot(visitor, "06-deposit-credited");

  // 4. Deposit flow 2: player submits UTR; Master Admin verifies & credits manually.
  await visitor.getByRole("button", { name: /New deposit/i }).click();
  await visitor.waitForTimeout(400);
  await visitor.locator(".deposit-form input[type='number']").fill("1000");
  await visitor.getByRole("button", { name: /Get payment QR/i }).click();
  await visitor.waitForTimeout(1000);
  const ref2 = ((await visitor.locator(".qr-reference").innerText()).match(/19X-[A-Z0-9]{8}/) || [])[0] || "";
  state.ref2 = ref2;
  await visitor.getByPlaceholder(/4268/).fill(utr2);
  await visitor.getByRole("button", { name: /Submit UTR/i }).click();
  await visitor.waitForSelector(".qr-verify-state", { timeout: 10000 });
  check("second QR order awaiting manual verification", /^19X-[A-Z0-9]{8}$/.test(ref2) && ref2 !== ref1, ref2);

  // 5. KYC submission.
  await go(visitor, "/#/account/verification");
  await visitor.getByLabel(/Full legal name/).fill("Audit Player");
  await visitor.getByLabel(/Date of birth/).fill("1994-05-12");
  await visitor.getByLabel(/Country/).fill("India");
  await visitor.getByLabel(/Document type/).selectOption("national_id");
  await visitor.getByLabel(/Residential address/).fill("14 Meridian Street, Mumbai");
  await visitor.getByLabel(/Document reference/).fill(`KYC-AUDIT-${stamp}`);
  await visitor.getByRole("button", { name: /Submit verification/i }).click();
  await visitor.waitForTimeout(1000);
  check("KYC verification submitted", /under review|pending/i.test(await txt(visitor)), (await txt(visitor)).slice(0, 120));
  await shot(visitor, "07-kyc-pending");
  await visitorCtx.close();

  // 6. Admin session 1: manual QR approval + KYC approval.
  const { context: admin1Ctx, page: admin1 } = await openPage("admin1");
  await login(admin1, "admin@19xbet365.test", "19X#2026");
  await go(admin1, "/#/admin/deposits");
  await admin1.waitForTimeout(700);
  const queueText = await txt(admin1);
  check("admin sees QR orders with UTR", queueText.includes(ref1) && queueText.includes(utr1) && queueText.includes(ref2) && queueText.includes(utr2), `${ref1}/${ref2}`);
  check("admin sees auto-verification indicator", /Automatic QR verification webhook is active/i.test(queueText));
  const row2 = admin1.locator(".deposit-admin-row").filter({ hasText: ref2 }).first();
  await row2.getByRole("button", { name: /Verify & credit/i }).click();
  await admin1.waitForSelector(".modal", { timeout: 5000 });
  await admin1.waitForTimeout(300);
  await shot(admin1, "08-admin-deposit-verify-modal");
  const modalText = await admin1.locator(".modal").innerText();
  const modalUtr = await admin1.locator(".modal input").first().inputValue();
  const modalAmount = await admin1.locator(".modal input[type='number']").inputValue();
  check("approval modal prefills UTR and received amount", modalUtr === utr2 && Number(modalAmount) === 1000 && /₹1,000\.00/.test(modalText), `${modalUtr}/${modalAmount}/${modalText.slice(0, 90)}`);
  await admin1.locator(".modal").getByRole("button", { name: /Verify & credit wallet/i }).click();
  await admin1.waitForTimeout(1300);
  const adminToast = await admin1.locator(".toast-stack").innerText().catch(() => "");
  check("admin manual verification credits order", /Deposit verified|credited/i.test(adminToast), adminToast.slice(0, 160));
  const queueAfter = await txt(admin1);
  const row2After = admin1.locator(".deposit-admin-row").filter({ hasText: ref2 }).first();
  check("admin order now shows credited with verification source", /Credited/i.test(await row2After.innerText()) && /Master Admin verification/i.test(await row2After.innerText()), (await row2After.innerText()).slice(0, 180));
  await shot(admin1, "09-admin-deposit-credited");

  await go(admin1, "/#/admin/compliance");
  await admin1.getByRole("button", { name: "KYC review" }).click();
  await admin1.waitForTimeout(500);
  const kycRow = admin1.locator(".compliance-row").filter({ hasText: email }).first();
  check("admin sees KYC submission", (await kycRow.count()) > 0);
  await kycRow.getByRole("button", { name: /^Approve$/ }).click();
  await admin1.waitForTimeout(1100);
  check("admin approves KYC", /approved/i.test(await admin1.locator(".compliance-row").filter({ hasText: email }).first().innerText()));
  await shot(admin1, "10-admin-kyc-approved");
  await admin1Ctx.close();

  // -------------------------------------------------------------------------
  // 7. Player session 2: balance 2,000 -> play -> wager 3x -> request withdrawal
  // -------------------------------------------------------------------------
  const { context: player2Ctx, page: player2 } = await openPage("player2");
  await login(player2, email, password);
  const player2Balance = await player2.locator(".account-balance-block strong").first().innerText();
  check("both deposits credited before play", /2,000\.00/.test(player2Balance), player2Balance);
  check("empty wallet prompt no longer shown", !/Deposit first to start playing/i.test(await txt(player2)));

  // Play Dice Roll UI.
  await go(player2, "/#/game/dice-roll");
  await player2.waitForSelector(".game-action", { timeout: 15000 });
  await player2.locator(".game-action").first().click();
  await player2.waitForTimeout(1500);
  const diceText = await player2.locator(".game-stage-panel").innerText();
  check("dice round settles with real balance", /win|no win|rolled|roll/i.test(diceText), diceText.slice(-160).replace(/\n/g, " | "));
  await shot(player2, "11-dice-played");

  // Place a sports bet UI.
  await go(player2, "/#/sports");
  await player2.waitForSelector(".match-row .odds-btn:not([disabled])", { timeout: 15000 });
  await player2.locator(".match-row .odds-btn:not([disabled])").first().click();
  await player2.waitForSelector(".bet-slip[role='dialog']", { timeout: 10000 });
  await player2.locator("#slip-stake").fill("100");
  await player2.waitForTimeout(200);
  await player2.getByRole("button", { name: /^Place bet$/i }).click();
  await player2.waitForTimeout(1400);
  const betToast = await player2.locator(".toast-stack").innerText().catch(() => "");
  check("sports bet placed through UI", /Bet placed|Potential return/i.test(betToast), betToast.slice(0, 180));
  await shot(player2, "12-sports-bet");

  // Extra football markets: expand a full-market fixture, select Double Chance and place a bet.
  let marketPanel = null;
  const sportsRowCount = Math.min(await player2.locator(".match-row").count(), 16);
  for (let index = 0; index < sportsRowCount; index += 1) {
    const row = player2.locator(".match-row").nth(index);
    const button = row.locator(".odds-more-btn");
    if (!(await button.count())) continue;
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await player2.waitForTimeout(200);
    const panel = row.locator(".match-markets-panel");
    const text = await panel.innerText().catch(() => "");
    if (/Double Chance/i.test(text) && /Total Goals 2\.5/i.test(text) && /Both Teams To Score/i.test(text)) {
      marketPanel = panel;
      break;
    }
    await button.click();
    await player2.waitForTimeout(120);
  }
  check("football fixture exposes extra markets", Boolean(marketPanel));
  if (marketPanel) {
    const marketPanelText = await marketPanel.innerText();
    check("extra markets show Double Chance, Total Goals and BTTS", /Double Chance/i.test(marketPanelText) && /Total Goals 2\.5/i.test(marketPanelText) && /Both Teams To Score/i.test(marketPanelText), marketPanelText.slice(0, 140));
    await shot(player2, "12a-sports-markets");
    await marketPanel.locator(".market-group").filter({ hasText: /Double Chance/i }).locator(".odds-btn").first().click();
    await player2.waitForSelector(".bet-slip[role='dialog']", { timeout: 10000 });
    const extraSlipText = await player2.locator(".bet-slip").innerText();
    check("bet slip shows the selected Double Chance market", /Double Chance/i.test(extraSlipText) && /or Draw/i.test(extraSlipText), extraSlipText.slice(0, 160));
    await player2.locator("#slip-stake").fill("10");
    await player2.getByRole("button", { name: /^Place bet$/i }).click();
    await player2.waitForTimeout(1300);
    const extraToast = await player2.locator(".toast-stack").innerText().catch(() => "");
    check("extra-market bet placed through UI", /Bet placed|Potential return/i.test(extraToast), extraToast.slice(0, 160));
  }

  // Blackjack table UI: deal, observe all four actions and settle.
  await go(player2, "/#/game/blackjack-azure");
  await player2.waitForSelector(".game-action", { timeout: 15000 });
  await player2.locator(".game-action").filter({ hasText: /Deal/i }).first().click();
  await player2.waitForTimeout(800);
  const bjControls = await player2.locator(".game-control-grid").innerText();
  check("blackjack table exposes Hit, Stand, Double and Split controls", /Hit/i.test(bjControls) && /Stand/i.test(bjControls) && /Double/i.test(bjControls) && /Split/i.test(bjControls), bjControls.slice(0, 200));
  await player2.locator(".game-action").filter({ hasText: /Stand/i }).first().click();
  await player2.waitForTimeout(900);
  const bjStage = await player2.locator(".game-stage-panel").innerText();
  check("blackjack hand settles from the table UI", /Deal again|won|Dealer|Push|Bust/i.test(`${bjStage} ${await player2.locator(".game-control-grid").innerText()}`), bjStage.slice(-160).replace(/\n/g, " | "));
  await shot(player2, "12b-blackjack");

  // Wager 6,000 tokens: 120 rounds x 50 on Limbo 1.2x.
  const beforeWagerCfg = await player2.evaluate(async () => (await (await fetch("/api/withdrawals/config")).json()).config);
  check("wagering requirement is 3x deposits before play", beforeWagerCfg.wagerMultiplier === 3 && beforeWagerCfg.wagering.required === 6000 && beforeWagerCfg.wagering.wagered < 6000, JSON.stringify(beforeWagerCfg.wagering));
  const limboResult = await player2.evaluate(async () => {
    let ok = 0; let last = null;
    for (let i = 0; i < 120; i += 1) {
      const res = await fetch("/api/games/limbo-velocity/play", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stake: 50, params: { target: 1.2 } })
      });
      if (!res.ok) return { ok, error: `${res.status} ${await res.text()}` };
      last = await res.json();
      ok += 1;
    }
    return { ok, balance: last?.balance };
  }, null);
  check("120 limbo rounds settled for turnover", limboResult.ok === 120, JSON.stringify(limboResult));
  const afterWagerCfg = await player2.evaluate(async () => (await (await fetch("/api/withdrawals/config")).json()).config);
  check("3x wagering unlocks withdrawal", afterWagerCfg.wagering.eligible === true && afterWagerCfg.wagering.wagered >= 6000 && afterWagerCfg.wagering.remaining === 0 && afterWagerCfg.kycStatus === "approved", JSON.stringify(afterWagerCfg.wagering));
  state.balanceBeforeWithdrawal = afterWagerCfg.wagering ? await player2.evaluate(async () => (await (await fetch("/api/player/overview")).json()).user.balance) : null;

  // Withdraw page: bank form visible after requirements.
  await go(player2, "/#/account/withdraw");
  await player2.waitForTimeout(700);
  const withdrawText = await txt(player2);
  check("withdraw page shows unlocked wagering progress", /Wagering complete/i.test(withdrawText) && /Unlocked/i.test(withdrawText), withdrawText.match(/Wagering[^\n]*/)?.[0] || "");
  check("withdraw form collects full bank details", /Account holder name/i.test(withdrawText) && /Bank name/i.test(withdrawText) && /Confirm account number/i.test(withdrawText) && /IFSC code/i.test(withdrawText));
  await shot(player2, "13-withdraw-unlocked");

  await player2.getByLabel(/^Amount/).fill("500");
  await player2.getByLabel(/Account holder name/i).fill(bank.holder);
  await player2.getByLabel(/Bank name/i).fill(bank.bankName);
  await player2.getByLabel(/^Account number/i).fill(bank.account);
  await player2.getByLabel(/^Confirm account number/i).fill(bank.account);
  await player2.getByLabel(/IFSC code/i).fill(bank.ifsc);
  await player2.getByLabel(/UPI ID/i).fill(bank.upi);
  await player2.getByRole("button", { name: /Request withdrawal/i }).click();
  await player2.waitForTimeout(1400);
  const withdrawToast = await player2.locator(".toast-stack").innerText().catch(() => "");
  check("withdrawal request submitted", /Withdrawal requested|submitted/i.test(withdrawToast), withdrawToast.slice(0, 160));
  const withdrawPageAfter = await txt(player2);
  check("withdrawal history shows pending request and masked account", /pending/i.test(withdrawPageAfter) && /9012/.test(withdrawPageAfter) && !withdrawPageAfter.includes(bank.account), "masked bank");
  await shot(player2, "14-withdraw-pending");

  // Wallet + account subpages.
  await go(player2, "/#/account/wallet");
  await player2.waitForTimeout(800);
  const walletText = await txt(player2);
  check("wallet ledger shows QR deposits, stakes and withdrawal", /QR deposit/i.test(walletText) && /Withdrawal request/i.test(walletText) && /Game stake/i.test(walletText), "ledger rows");
  await shot(player2, "15-player-wallet");
  const accountPages = [
    ["/#/account/profile", /Profile|Display name/i, "profile"],
    ["/#/account/notifications", /Notifications/i, "notifications"],
    ["/#/account/referrals", /Referral|Invite/i, "referrals"],
    ["/#/account/security", /Security|Password/i, "security"],
    ["/#/account/bets", /My bets|Bets/i, "bets"],
    ["/#/account/activity", /Activity|Rounds/i, "activity"]
  ];
  const accountFailures = [];
  for (const [path, pattern, label] of accountPages) {
    await go(player2, path);
    const body = await txt(player2);
    if (!pattern.test(body) || /something went wrong/i.test(body)) accountFailures.push(label);
  }
  check("all account subpages render", accountFailures.length === 0, accountFailures.join(", "));

  // Responsible play + support.
  await go(player2, "/#/account/responsible");
  await player2.locator("input[type='number']").first().fill("5000");
  await player2.getByRole("button", { name: /Save my limits/i }).click();
  await player2.waitForTimeout(900);
  check("responsible-play limit saves", /saved|limit/i.test(await txt(player2)));
  await shot(player2, "16-responsible");
  await go(player2, "/#/support");
  await player2.getByRole("tab", { name: "New ticket" }).click();
  await player2.getByPlaceholder("Short summary").fill("Money flow audit ticket");
  await player2.getByPlaceholder(/Tell us what happened/i).fill("Testing the QR deposit, wagering and bank withdrawal journey as a real player.");
  await player2.getByRole("button", { name: /Open ticket/i }).click();
  await player2.waitForTimeout(900);
  check("support ticket opens", /Money flow audit ticket/i.test(await txt(player2)));

  // Mobile overflow on money pages.
  await player2.setViewportSize({ width: 390, height: 844 });
  const mobileOverflows = {};
  for (const [path, label] of [["/#/account/withdraw", "withdraw"], ["/#/account/wallet", "wallet"], ["/#/account/deposit", "deposit"]]) {
    await go(player2, path);
    await player2.waitForTimeout(400);
    mobileOverflows[label] = await overflow(player2);
    if (label === "deposit") await shot(player2, "17-mobile-deposit");
    if (label === "withdraw") await shot(player2, "18-mobile-withdraw");
  }
  check("money pages have no mobile overflow", Object.values(mobileOverflows).every((value) => value <= 1), JSON.stringify(mobileOverflows));
  await player2.setViewportSize({ width: 1440, height: 900 });
  await player2Ctx.close();

  // -------------------------------------------------------------------------
  // 8. Admin session 2: payout review with full bank details + mark paid + audit
  // -------------------------------------------------------------------------
  const { context: admin2Ctx, page: admin2 } = await openPage("admin2");
  await login(admin2, "admin@19xbet365.test", "19X#2026");
  await go(admin2, "/#/admin/compliance");
  await admin2.waitForTimeout(800);
  const wdRow = admin2.locator(".compliance-row").filter({ hasText: email }).first();
  const wdText = await wdRow.innerText();
  check("admin bank details are masked by default with wagering snapshot", wdText.includes(bank.holder) && wdText.includes(bank.bankName) && wdText.includes(bank.account.slice(-4)) && !wdText.includes(bank.account) && !wdText.includes(bank.upi) && /6,000/.test(wdText), wdText.replace(/\n/g, " | ").slice(0, 240));
  await wdRow.getByRole("button", { name: /Reveal bank details/i }).click();
  await admin2.waitForSelector(".modal", { timeout: 5000 });
  await admin2.locator(".modal").getByPlaceholder(/Verifying payout account/i).fill("Payout verification QA");
  await admin2.locator(".modal").getByRole("button", { name: /Reveal details/i }).click();
  await admin2.waitForTimeout(900);
  const wdTextRevealed = await admin2.locator(".compliance-row").filter({ hasText: email }).first().innerText();
  check("admin sees complete bank details after audited reveal", wdTextRevealed.includes(bank.holder) && wdTextRevealed.includes(bank.bankName) && wdTextRevealed.includes(bank.account) && wdTextRevealed.includes(bank.ifsc) && wdTextRevealed.includes(bank.upi) && /6,000/.test(wdTextRevealed), wdTextRevealed.replace(/\n/g, " | ").slice(0, 240));
  await shot(admin2, "19-admin-withdrawal-review");
  await admin2.locator(".compliance-row").filter({ hasText: email }).first().getByRole("button", { name: /^Approve$/ }).click();
  await admin2.waitForTimeout(1000);
  const wdRowApproved = admin2.locator(".compliance-row").filter({ hasText: email }).first();
  check("admin approves bank withdrawal", /approved/i.test(await wdRowApproved.innerText()));
  await wdRowApproved.getByRole("button", { name: /Mark paid/i }).click();
  await admin2.waitForSelector(".modal", { timeout: 5000 });
  const payModalText = await admin2.locator(".modal").innerText();
  check("payout modal repeats full bank details", payModalText.includes(bank.account) && payModalText.includes(bank.ifsc) && /500/.test(payModalText));
  await admin2.locator(".modal").getByPlaceholder(/UTR \/ bank reference/i).fill(payoutRef);
  await shot(admin2, "20-admin-withdrawal-pay-modal");
  await admin2.locator(".modal").getByRole("button", { name: /Record bank payment/i }).click();
  await admin2.waitForTimeout(1200);
  const wdRowPaid = admin2.locator(".compliance-row").filter({ hasText: email }).first();
  check("admin marks withdrawal paid with bank reference", /paid/i.test(await wdRowPaid.innerText()) && (await wdRowPaid.innerText()).includes(payoutRef), (await wdRowPaid.innerText()).replace(/\n/g, " | ").slice(0, 200));
  await shot(admin2, "21-admin-withdrawal-paid");

  await go(admin2, "/#/admin/audit");
  await admin2.waitForTimeout(700);
  const auditText = await txt(admin2);
  check("audit trail records money-flow actions", /deposit\.credited|withdrawal\.paid|withdrawal\.approved/i.test(auditText), auditText.slice(0, 180));
  await go(admin2, "/#/admin/settings");
  const settingsText = await txt(admin2);
  check("admin settings expose QR upload and wagering controls", /depositQrImageData/i.test(settingsText) && /withdrawalWagerMultiplier/i.test(settingsText) && /depositQrExpiryMinutes/i.test(settingsText));
  await go(admin2, "/#/admin");
  await admin2.waitForTimeout(600);
  check("admin command centre loads", /Command centre|Overview/i.test(await txt(admin2)));
  await admin2Ctx.close();

  // -------------------------------------------------------------------------
  // 9. Player session 3: paid history + final wallet + mobile drawer
  // -------------------------------------------------------------------------
  const { context: player3Ctx, page: player3 } = await openPage("player3");
  await login(player3, email, password);
  await go(player3, "/#/account/withdraw");
  await player3.waitForTimeout(700);
  const finalWithdrawText = await txt(player3);
  check("player sees paid withdrawal with bank reference and masked account", /paid/i.test(finalWithdrawText) && finalWithdrawText.includes(payoutRef) && /9012/.test(finalWithdrawText) && !finalWithdrawText.includes(bank.account), "paid history");
  await shot(player3, "22-player-withdraw-paid");
  await go(player3, "/#/account/wallet");
  await player3.waitForTimeout(700);
  const finalWalletText = await txt(player3);
  check("final wallet records deposits and paid withdrawal", /QR deposit/i.test(finalWalletText) && /Withdrawal request/i.test(finalWalletText) && /Withdrawal paid|paid/i.test(finalWalletText));
  await shot(player3, "23-player-wallet-final");

  // Mobile drawer.
  await player3.setViewportSize({ width: 390, height: 844 });
  await go(player3, "/#/");
  await player3.getByRole("button", { name: "Open menu" }).click();
  await player3.waitForTimeout(400);
  check("mobile drawer opens", await player3.locator(".mobile-drawer[role='dialog']").isVisible());
  await shot(player3, "24-mobile-drawer");
  await player3.keyboard.press("Escape");
  await player3.waitForTimeout(300);
  check("mobile drawer closes on Escape", !(await player3.locator(".mobile-drawer-backdrop.open").isVisible().catch(() => false)));
  await player3Ctx.close();

  check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 4).join(" | "));
  check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 6).join(" | "));
} catch (error) {
  checks.push({ name: "audit script", pass: false, detail: String(error?.stack || error).slice(0, 600) });
  console.error(error);
} finally {
  const pass = checks.filter((item) => item.pass).length;
  const report = { email, password, state, pass, total: checks.length, checks, consoleErrors, pageErrors };
  writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ pass, total: checks.length, failed: checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`), consoleErrors: consoleErrors.slice(0, 5), pageErrors: pageErrors.slice(0, 3) }, null, 2));
  await browser.close();
  if (pass !== checks.length) process.exitCode = 1;
}
