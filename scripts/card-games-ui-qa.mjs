import crypto from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import { ensureCollectionQr } from "./test-qr.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/card-games";
mkdirSync(OUT, { recursive: true });

// Use a fresh funded player so the audit is not blocked by the seeded
// account's cumulative daily wager limit after other test suites run.
const stamp = Date.now();
const playerEmail = `cards.${stamp}@19xbet365.test`;
const playerPassword = "CardsQA#2026";
await ensureCollectionQr(BASE);
let setupCookie = "";
async function apiSetup(path, options = {}, expected = 200) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(setupCookie ? { Cookie: setupCookie } : {}), ...(options.headers || {}) }
  });
  for (const c of res.headers.getSetCookie?.() || []) setupCookie = c.split(";")[0];
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (res.status !== expected) throw new Error(`${path}: ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}
await apiSetup("/api/auth/register", { method: "POST", body: JSON.stringify({ email: playerEmail, password: playerPassword, displayName: "Card Games QA" }) }, 201);
const order = await apiSetup("/api/deposits", { method: "POST", body: JSON.stringify({ amount: 2000 }) }, 201);
const depositRaw = JSON.stringify({ eventId: `cards-${stamp}`, reference: order.deposit.reference, utr: `C${String(stamp).slice(-10)}`, amount: 2000, currency: "INR" });
const depositSig = crypto.createHmac("sha256", process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret").update(depositRaw).digest("hex");
const depositRes = await fetch(`${BASE}/api/deposits/qr/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-19x-signature": depositSig }, body: depositRaw });
if (!depositRes.ok) throw new Error(`Card QA deposit setup failed: ${depositRes.status}`);

const games = [
  { id: "andar-bahar", pick: "Bahar", outcome: "Andar Bahar" },
  { id: "teen-patti", pick: "Dealer", outcome: "Teen Patti" },
  { id: "dragon-tiger", pick: "Tiger", outcome: "Dragon Tiger" },
  { id: "seven-up-down", pick: "Exact 7", outcome: "7 Up 7 Down" }
];

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 140)}` : ""}`);
};

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("pageerror", (error) => errors.push(error.message));
page.on("dialog", (dialog) => dialog.dismiss());

try {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill(playerEmail);
  await page.getByPlaceholder("Your password").fill(playerPassword);
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForFunction(() => !window.location.hash.includes("/login"), null, { timeout: 15000 });
  await page.waitForTimeout(700);

  for (const game of games) {
    await page.goto(`${BASE}/#/game/${game.id}`, { waitUntil: "networkidle" });
    await page.waitForSelector(".game-action", { timeout: 15000 });
    await page.waitForTimeout(400);
    const stageText = await page.locator(".game-stage-panel").innerText();
    check(`${game.id}: stage renders playable table`, /19X server RNG/i.test(stageText) && !/\btokens?\b|\bcoins?\b|simulated|demo/i.test(stageText.replace(/Coinflip|Coins/gi, "")), stageText.slice(0, 80).replace(/\n/g, " | "));
    const before = await page.evaluate(async () => (await (await fetch("/api/player/overview")).json()).user.balance);
    await page.locator(".card-pick").filter({ hasText: game.pick }).first().click();
    await page.waitForTimeout(150);
    await page.locator(".game-action").first().click();
    await page.waitForTimeout(1300);
    const resultVisible = (await page.locator(".instant-result").count()) === 1 || (await page.locator(".game-stage-panel").innerText()).length > 60;
    const round = await page.evaluate(async (id) => (await (await fetch(`/api/player/rounds?limit=1&game=${id}`)).json()).rounds?.[0] || null, game.id);
    const after = await page.evaluate(async () => (await (await fetch("/api/player/overview")).json()).user.balance);
    const expected = Math.round((Number(before) - Number(round?.bet || 0) + Number(round?.payout || 0)) * 100) / 100;
    check(`${game.id}: round settles and wallet reconciles`, resultVisible && round?.status === "settled" && Number(round.bet) > 0 && Math.abs(after - expected) < 0.02, round ? `${round.status} bet=${round.bet} payout=${round.payout} balance=${after}` : "no round");
    const postText = await page.locator(".game-stage-panel").innerText();
    check(`${game.id}: result presentation shows cards/dice outcome`, /result-win|result-loss|won|win|no win|push|matching|called|landed|dealt|draw|dice/i.test(postText), postText.slice(-130).replace(/\n/g, " | "));
    await page.screenshot({ path: `${OUT}/${game.id}.png`, fullPage: false });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/#/game/teen-patti`, { waitUntil: "networkidle" });
  await page.waitForSelector(".game-action", { timeout: 15000 });
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("mobile Teen Patti has no horizontal overflow", overflow <= 1, overflow);
  await page.screenshot({ path: `${OUT}/teen-patti-mobile.png`, fullPage: true });
  check("no browser console or page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (error) {
  check("card game audit completed", false, String(error).slice(0, 260));
  await page.screenshot({ path: `${OUT}/error-state.png`, fullPage: false }).catch(() => null);
} finally {
  await browser.close();
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
writeFileSync(`${OUT}/report.json`, JSON.stringify({ generatedAt: new Date().toISOString(), total: checks.length, passed: checks.length - failed.length, failed: failed.map((item) => item.name), checks, errors }, null, 2));
if (failed.length || errors.length) process.exit(1);
