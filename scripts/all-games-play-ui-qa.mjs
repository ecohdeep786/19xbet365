import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/all-games-play";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const consoleErrors = [];
page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
page.on("pageerror", (error) => consoleErrors.push(error.message));

await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
await page.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
await page.getByPlaceholder("Your password").fill("19X#2026");
await page.getByRole("button", { name: /^Sign in/i }).click();
await page.waitForTimeout(900);

const games = await page.evaluate(async () => (await (await fetch("/api/games")).json()).games.filter((game) => game.playable));
const results = [];

async function balance() {
  const text = await page.locator(".header-balance span").first().innerText();
  return Number(text.replace(/[^0-9.]/g, ""));
}

for (const game of games) {
  const entry = { id: game.id, name: game.name, category: game.category, ok: false };
  try {
    await page.goto(`${BASE}/#/game/${game.id}`, { waitUntil: "networkidle" });
    await page.waitForSelector(".game-stage-panel", { timeout: 12000 });
    await page.waitForTimeout(350);
    const before = await balance();
    const stageBefore = await page.locator(".game-stage-panel").innerText();
    const cleanedStage = stageBefore.replace(/\b(?:[A-Z][a-z]+\s+)?Coin\b|Coinflip|Coin Flip/gi, "");
    const fakeMoney = /\btokens?\b|\bcoins?\b|simulated|illustrative|fake money/i.test(cleanedStage);
    const action = page.locator(".game-action").first();
    if (game.id === "crash-orbit" || game.id === "airball-crash") {
      await page.locator(".crash-action").first().click();
      await page.waitForTimeout(500);
      const cash = page.locator(".crash-action.cashout");
      if (await cash.count()) await cash.click({ timeout: 1200 }).catch(() => null);
      // Wait for the round to settle (a fast bust can occur before the first poll).
      await page.waitForFunction(async (id) => {
        const data = await (await fetch(`/api/player/rounds?limit=1&game=${encodeURIComponent(id)}`)).json();
        const round = data.rounds?.[0];
        return !round || round.status !== "open";
      }, game.id, { timeout: 15000 }).catch(() => null);
      await page.waitForTimeout(350);
    } else if (game.id === "mines-vault") {
      await page.getByRole("button", { name: /Arm vault/i }).click();
      await page.waitForTimeout(450);
      const tile = page.locator(".mine-tile:not([disabled])").first();
      await tile.click();
      await page.waitForTimeout(650);
      const cash = page.getByRole("button", { name: /Cash out/i }).first();
      if (await cash.count()) await cash.click().catch(() => null);
      await page.waitForTimeout(900);
    } else if (game.id === "blackjack-azure") {
      await page.locator(".game-action").filter({ hasText: /Deal/i }).first().click();
      await page.waitForTimeout(450);
      const stand = page.locator(".game-action").filter({ hasText: /Stand/i }).first();
      if (await stand.count()) await stand.click();
      await page.waitForTimeout(1300);
    } else if (game.id === "video-poker-deluxe") {
      await page.locator(".game-action").filter({ hasText: /Deal/i }).first().click();
      await page.waitForTimeout(450);
      const draw = page.locator(".game-action").filter({ hasText: /Draw/i }).first();
      if (await draw.count()) await draw.click();
      await page.waitForTimeout(900);
    } else if (game.id === "lotto-636") {
      for (let i = 0; i < 6; i += 1) await page.locator(".lotto-number").nth(i).click();
      await action.click();
      await page.waitForTimeout(900);
    } else {
      await action.click();
      await page.waitForTimeout(game.category === "virtuals" ? 3200 : 1300);
    }
    let round = null;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      round = await page.evaluate(async (id) => (await (await fetch(`/api/player/rounds?limit=1&game=${encodeURIComponent(id)}`)).json()).rounds?.[0] || null, game.id);
      if (round && round.status !== "open") break;
      await page.waitForTimeout(500);
    }
    const after = await balance();
    const expected = Math.round((before - Number(round?.bet || 0) + Number(round?.payout || 0)) * 100) / 100;
    const stageAfter = await page.locator(".game-stage-panel").innerText();
    const hasResultUi = /win|won|no return|no win|lost|settled|result|crash|cash|target|floors|bingo|matched|bonus|paid|returned|jili|dice|round/i.test(stageAfter);
    entry.round = round ? { bet: Number(round.bet), payout: Number(round.payout), status: round.status, outcome: round.outcome?.summary } : null;
    entry.before = before;
    entry.after = after;
    entry.fakeMoney = fakeMoney;
    entry.hasResultUi = hasResultUi;
    entry.ok = Boolean(round) && round.status === "settled" && Number(round.bet) > 0 && Math.abs(after - expected) < 0.02 && hasResultUi && !fakeMoney;
    if (!entry.ok) {
      entry.stageTail = stageAfter.slice(-260).replace(/\n/g, " | ");
      entry.toast = await page.locator(".toast-stack").innerText().catch(() => "");
    }
  } catch (error) {
    entry.error = String(error).slice(0, 220);
  }
  results.push(entry);
  console.log(`${entry.ok ? "PASS" : "FAIL"} ${game.id} (${game.category})${entry.round ? ` bet=${entry.round.bet} payout=${entry.round.payout}` : ""}${entry.error ? ` — ${entry.error}` : ""}${!entry.ok && entry.stageTail ? ` — ${entry.stageTail.slice(0, 120)}` : ""}`);
}

await page.screenshot({ path: `${OUT}/final-state.jpeg` });
await browser.close();
const failed = results.filter((item) => !item.ok);
const report = { generatedAt: new Date().toISOString(), total: results.length, passed: results.length - failed.length, failed, results, consoleErrors };
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(`\n${report.passed}/${report.total} games played end-to-end via UI; console errors: ${consoleErrors.length}`);
if (failed.length || consoleErrors.length) {
  console.log(JSON.stringify({ failed, consoleErrors: consoleErrors.slice(0, 5) }, null, 2).slice(0, 3000));
  process.exit(1);
}
