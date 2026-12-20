import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import { testCollectionQr } from "./test-qr.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/qr-upload-journey";
mkdirSync(OUT, { recursive: true });
const stamp = Date.now();
const playerEmail = `realmoney.${stamp}@19xbet365.test`;
const playerPassword = "RealMoney#2026";
const utr = `5${String(stamp).slice(-11)}`;

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 130)}` : ""}`);
};

const qrDataUrl = await testCollectionQr("19xbet365 collection QA");
const qrPath = `${OUT}/collection-qr.png`;
writeFileSync(qrPath, Buffer.from(qrDataUrl.split(",")[1], "base64"));

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const adminContext = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const admin = await adminContext.newPage();
admin.on("pageerror", (error) => errors.push(`admin: ${error.message}`));
admin.on("console", (message) => { if (message.type() === "error") errors.push(`admin: ${message.text()}`); });
const playerContext = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const player = await playerContext.newPage();
player.on("pageerror", (error) => errors.push(`player: ${error.message}`));
player.on("console", (message) => { if (message.type() === "error") errors.push(`player: ${message.text()}`); });

async function adminLogin(page) {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill("admin@19xbet365.test");
  await page.getByPlaceholder("Your password").fill("19X#2026");
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForTimeout(1000);
}

try {
  // 1. Admin uploads the payment collection QR through Configuration UI.
  await adminLogin(admin);
  await admin.goto(`${BASE}/#/admin/settings`, { waitUntil: "networkidle" });
  await admin.waitForSelector(".qr-upload-control", { timeout: 15000 });
  const qrRow = admin.locator(".setting-row").filter({ hasText: "depositQrImageData" });
  await qrRow.locator("input[type='file']").setInputFiles(qrPath);
  await admin.waitForTimeout(900);
  const preview = qrRow.locator(".qr-upload-preview");
  check("admin sees uploaded QR preview before saving", (await preview.count()) === 1 && String(await preview.getAttribute("src")).startsWith("data:image/png;base64,"), "preview");
  await qrRow.getByRole("button", { name: /^Save$/ }).click();
  await admin.waitForTimeout(1000);
  const toastText = await admin.locator(".toast-stack").innerText().catch(() => "");
  check("admin saves upload collection QR", /Configuration saved|Setting updated/i.test(toastText), toastText.slice(0, 100));
  const savedQr = await qrRow.locator(".qr-upload-preview").getAttribute("src");
  await admin.reload({ waitUntil: "networkidle" });
  await admin.waitForSelector(".qr-upload-control", { timeout: 15000 });
  const reloadedQr = await admin.locator(".setting-row").filter({ hasText: "depositQrImageData" }).locator(".qr-upload-preview").getAttribute("src");
  check("uploaded QR persists after reload", reloadedQr === savedQr && String(reloadedQr).startsWith("data:image/png;base64,"), "persisted");
  await admin.screenshot({ path: `${OUT}/01-admin-upload-qr.jpeg`, fullPage: true });

  // 2. Fresh player registers, adds money using the admin-uploaded QR and submits UTR.
  await player.goto(`${BASE}/#/register`, { waitUntil: "networkidle" });
  await player.getByPlaceholder("How should we call you?").fill("Real Money QA");
  await player.getByPlaceholder("you@example.com").fill(playerEmail);
  await player.getByPlaceholder("Create password").fill(playerPassword);
  await player.getByPlaceholder("Repeat password").fill(playerPassword);
  await player.getByLabel(/I am 18 or older/i).check();
  await player.getByRole("button", { name: /Create account/i }).click();
  await player.waitForURL(/\/account/, { timeout: 15000 });
  await player.waitForTimeout(900);
  check("new player starts with zero balance", /0\.00/.test(await player.locator(".account-balance-block strong").first().innerText()), "0.00");

  await player.goto(`${BASE}/#/account/deposit`, { waitUntil: "networkidle" });
  await player.waitForTimeout(800);
  const depositText = await player.locator("body").innerText();
  check("deposit page shows collection QR notice", /Pay using the collection QR below/i.test(depositText) && !/Payment collection is being set up/i.test(depositText), "collection notice");
  await player.locator(".deposit-form input[type='number']").fill("500");
  await player.getByRole("button", { name: /Get payment QR/i }).click();
  await player.waitForSelector(".qr-order .qr-frame img", { timeout: 15000 });
  const orderQr = await player.locator(".qr-order .qr-frame img").getAttribute("src");
  check("player deposit page displays the admin-uploaded QR", orderQr === savedQr, String(orderQr).slice(0, 40));
  const reference = ((await player.locator(".qr-reference").innerText()).match(/19X-[A-Z0-9]{8}/) || [])[0] || "";
  const orderMeta = await player.locator(".qr-order-meta").innerText();
  check("deposit order shows INR amount and reference", /₹500\.00/.test(orderMeta) && /^19X-[A-Z0-9]{8}$/.test(reference), `${reference} ${orderMeta.replace(/\n/g, " | ").slice(0, 80)}`);
  await player.screenshot({ path: `${OUT}/02-player-uploaded-qr.jpeg`, fullPage: true });
  await player.getByPlaceholder(/4268/).fill(utr);
  await player.getByRole("button", { name: /Submit UTR/i }).click();
  await player.waitForSelector(".qr-verify-state", { timeout: 10000 });
  check("player UTR submitted for verification", /Verifying your payment/i.test(await player.locator(".qr-order").innerText()), utr);

  // 3. Master Admin verifies the UPI payment and credits wallet.
  await admin.goto(`${BASE}/#/admin/deposits`, { waitUntil: "networkidle" });
  await admin.waitForTimeout(900);
  const depositsText = await admin.locator("body").innerText();
  check("admin deposits page shows uploaded QR active", /Uploaded collection QR is active/i.test(depositsText), "QR active callout");
  const row = admin.locator(".deposit-admin-row").filter({ hasText: reference }).first();
  check("admin sees player deposit order with UTR", (await row.count()) > 0 && (await row.innerText()).includes(utr), reference);
  await row.getByRole("button", { name: /Verify & credit/i }).click();
  await admin.waitForSelector(".modal", { timeout: 5000 });
  await admin.waitForTimeout(300);
  await admin.locator(".modal").getByRole("button", { name: /Verify & credit wallet/i }).click();
  await admin.waitForTimeout(1300);
  const adminToast = await admin.locator(".toast-stack").innerText().catch(() => "");
  check("admin credits the verified payment", /Deposit verified|credited to the wallet/i.test(adminToast), adminToast.slice(0, 120));
  await admin.screenshot({ path: `${OUT}/03-admin-verified-deposit.jpeg`, fullPage: true });

  // 4. Player wallet updates automatically to ₹500 and plays a real settled round.
  await player.waitForSelector(".qr-success", { timeout: 15000 });
  await player.waitForTimeout(600);
  const successText = await player.locator(".qr-order").innerText();
  check("player wallet credits ₹500 after verification", /₹500\.00 credited/i.test(successText), successText.slice(0, 100));
  const overviewBefore = await player.evaluate(async () => (await (await fetch("/api/player/overview")).json()).user.balance);
  check("player wallet balance is 500 INR", Number(overviewBefore) === 500, overviewBefore);
  await player.screenshot({ path: `${OUT}/04-player-deposit-credited.jpeg`, fullPage: true });

  await player.goto(`${BASE}/#/game/dice-roll`, { waitUntil: "networkidle" });
  await player.waitForSelector(".game-action", { timeout: 15000 });
  await player.waitForTimeout(500);
  const gameInitialText = await player.locator("body").innerText();
  check("game page shows INR wallet and stake", /₹500\.00/.test(gameInitialText), "wallet ₹500");
  check("game page has no fake-money/demo wording", !/\btokens?\b|\bcoins?\b|simulated|demo/i.test(gameInitialText), "clean game copy");
  await player.screenshot({ path: `${OUT}/05-game-before-play.jpeg`, fullPage: true });
  await player.locator(".game-action").first().click();
  await player.waitForTimeout(1800);
  const gameAfterText = await player.locator("body").innerText();
  const roundData = await player.evaluate(async () => (await (await fetch("/api/player/rounds?limit=1&game=dice-roll")).json()).rounds?.[0] || null);
  check("game round settles end to end", Boolean(roundData) && roundData.status === "settled" && Number(roundData.bet) > 0, roundData ? `${roundData.status} bet=${roundData.bet} payout=${roundData.payout}` : "no round");
  check("game shows win/loss result and updated wallet", /win|won|no win|lost/i.test(gameAfterText) && /₹/.test(gameAfterText), gameAfterText.slice(-120).replace(/\n/g, " | "));
  const overviewAfter = await player.evaluate(async () => (await (await fetch("/api/player/overview")).json()).user.balance);
  const expected = Math.round((Number(overviewBefore) - Number(roundData?.bet || 0) + Number(roundData?.payout || 0)) * 100) / 100;
  check("wallet balance matches settled game round", Math.abs(Number(overviewAfter) - expected) < 0.01, `${overviewBefore} -> ${overviewAfter} expected ${expected}`);
  await player.screenshot({ path: `${OUT}/06-game-settled.jpeg`, fullPage: true });
  await player.goto(`${BASE}/#/account/wallet`, { waitUntil: "networkidle" });
  await player.waitForTimeout(700);
  const walletText = await player.locator("body").innerText();
  check("wallet ledger shows deposit and game stake in INR", /UPI QR deposit/i.test(walletText) && /Game stake/i.test(walletText) && /₹/.test(walletText), "wallet ledger");
  await player.screenshot({ path: `${OUT}/07-player-wallet-inr.jpeg`, fullPage: true });

  check("no browser console/page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await adminContext.close().catch(() => null);
  await playerContext.close().catch(() => null);
  await browser.close().catch(() => null);
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
writeFileSync(`${OUT}/report.json`, JSON.stringify({ generatedAt: new Date().toISOString(), checks, errors, pass: failed.length === 0 && errors.length === 0 }, null, 2));
if (failed.length || errors.length) process.exit(1);
