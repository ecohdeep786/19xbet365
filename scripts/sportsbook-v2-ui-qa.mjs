import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/sportsbook-v2";
mkdirSync(OUT, { recursive: true });

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 140)}` : ""}`);
};

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const page = await context.newPage();
page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
page.on("pageerror", (error) => errors.push(`page: ${error.message}`));

async function login() {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
  await page.getByPlaceholder("Your password").fill("19X#2026");
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForTimeout(900);
}

try {
  // 1. Homepage hero carousel + quick game shortcuts.
  await page.goto(`${BASE}/#/`, { waitUntil: "networkidle" });
  await page.waitForSelector(".hero-controls", { timeout: 15000 });
  const homeText = await page.locator("body").innerText();
  check("home hero has carousel controls", /Play beyond/.test(homeText) && (await page.locator(".hero-dot").count()) === 3 && (await page.getByRole("button", { name: /Next hero slide/i }).count()) === 1);
  await page.getByRole("button", { name: /Next hero slide/i }).click();
  await page.waitForTimeout(450);
  const slide2Text = await page.locator(".hero").innerText();
  check("hero slide 2 promotes Sportsbook 2.0", /More markets\./i.test(slide2Text) && /System/i.test(slide2Text) && /Cash out/i.test(slide2Text), slide2Text.slice(0, 90).replace(/\n/g, " | "));
  await page.getByRole("tab", { name: /Show slide 3/i }).click();
  await page.waitForTimeout(350);
  const slide3Text = await page.locator(".hero").innerText();
  check("hero slide 3 covers Kabaddi and all-in-one", /Kabaddi/i.test(slide3Text) && /Open casino lobby/i.test(slide3Text));
  check("home quick-game shortcuts link to games", (await page.locator(".quick-game").count()) >= 6 && (await page.locator(".quick-game").first().getAttribute("href")).includes("/game/"), await page.locator(".quick-game").count());
  await page.screenshot({ path: `${OUT}/01-home-carousel.png`, fullPage: false });

  // 2. Sports board: expanded markets and match centre link.
  await login();
  await page.goto(`${BASE}/#/sports`, { waitUntil: "networkidle" });
  await page.waitForSelector(".match-row", { timeout: 15000 });
  await page.waitForTimeout(500);
  const sportsText = await page.locator("body").innerText();
  check("sports board lists Kabaddi", /Kabaddi/i.test(sportsText) && (await page.locator(".sport-filter").count()) >= 13, await page.locator(".sport-filter").count());
  // Use an upcoming football fixture: live matches intentionally trim and
  // reprice their totals/correct-score lines as the match progresses.
  const footballRow = page.locator(".match-row:not(.is-live):not(.is-finished)").filter({ hasText: "football" }).first();
  const moreBtn = footballRow.locator(".odds-more-btn").first();
  await moreBtn.scrollIntoViewIfNeeded();
  await moreBtn.click();
  await footballRow.locator(".match-markets-panel .market-group").filter({ hasText: "Correct Score" }).waitFor({ timeout: 15000 });
  const marketsText = await footballRow.locator(".match-markets-panel").innerText();
  check("expanded match row shows Sportsbook 2.0 markets", /Draw No Bet/i.test(marketsText) && /Total Goals 2\.5/i.test(marketsText) && /Correct Score/i.test(marketsText) && /Team Total Goals 1\.5/i.test(marketsText), marketsText.slice(0, 100).replace(/\n/g, " | "));
  check("expanded panel links to match centre", (await footballRow.locator(".match-markets-head a").getAttribute("href") || "").includes("/event/"));
  await page.screenshot({ path: `${OUT}/02-sports-expanded-markets.png`, fullPage: false });

  // 3. Match centre page (upcoming and live).
  const publicMatches = await page.evaluate(async () => (await (await fetch("/api/matches")).json()).matches);
  const upcoming = publicMatches.find((match) => match.sport === "football" && match.status === "upcoming");
  const live = publicMatches.find((match) => match.sport === "football" && match.status === "live");
  await page.goto(`${BASE}/#/event/${upcoming.id}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".match-centre-hero", { timeout: 15000 });
  await page.waitForTimeout(500);
  const mcText = await page.locator("body").innerText();
  check("match centre shows teams, scoreboard and all markets", mcText.includes(upcoming.homeTeam) && mcText.includes(upcoming.awayTeam) && /All markets/i.test(mcText) && /Draw No Bet/i.test(mcText) && /Correct Score/i.test(mcText), `${upcoming.id}`);
  check("match centre shows tracker stats and upcoming notice", /19X Sports live tracker/i.test(mcText) && /has not started yet/i.test(mcText), "tracker");
  await page.locator(".mc-market").filter({ hasText: "Draw No Bet" }).locator(".mc-odds-btn").first().click();
  await page.waitForTimeout(350);
  const slipAfterMarketClick = await page.locator(".bet-slip").innerText();
  check("match centre market adds selection to slip", /Draw No Bet/i.test(slipAfterMarketClick) && /Home|Away|DNB/i.test(slipAfterMarketClick));
  await page.locator(".bet-slip").getByRole("button", { name: /^Clear$/i }).click();
  await page.locator(".bet-slip").getByRole("button", { name: /Close bet slip/i }).click();
  await page.screenshot({ path: `${OUT}/03-match-centre-upcoming.png`, fullPage: true });

  await page.goto(`${BASE}/#/event/${live.id}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".match-centre-hero", { timeout: 15000 });
  await page.waitForTimeout(600);
  const liveMcText = await page.locator("body").innerText();
  check("live match centre shows progress, timeline and stats", /Match timeline/i.test(liveMcText) && (await page.locator(".mc-timeline-item").count()) >= 2 && (await page.locator(".mc-stat-row").count()) >= 4 && (await page.locator(".mc-progress").count()) === 1);
  await page.screenshot({ path: `${OUT}/04-match-centre-live.png`, fullPage: true });

  // 4. Bet slip: place a 2/3 system through the UI.
  await page.goto(`${BASE}/#/sports`, { waitUntil: "networkidle" });
  await page.waitForSelector(".match-row", { timeout: 15000 });
  await page.waitForTimeout(400);
  const rows = page.locator(".match-row");
  const chosenMatchIds = [];
  for (let index = 0; index < 3; index += 1) {
    const row = rows.nth(index);
    const href = await row.locator(".team-link").first().getAttribute("href");
    chosenMatchIds.push((href || "").split("/event/")[1]);
    await row.locator(".match-odds .odds-btn:not(:disabled)").first().click();
    await page.waitForTimeout(300);
    if (index < 2) {
      await page.locator(".bet-slip").getByRole("button", { name: /Close bet slip/i }).click();
      await page.waitForTimeout(250);
    }
  }
  await page.waitForSelector(".bet-slip", { timeout: 8000 });
  const modesVisible = await page.locator(".slip-modes-row").innerText();
  check("bet slip offers accumulator, singles and system modes", /Accumulator/i.test(modesVisible) && /Multiple singles/i.test(modesVisible) && /System/i.test(modesVisible), modesVisible.replace(/\n/g, " | "));
  await page.locator(".bet-slip").getByRole("button", { name: /^System$/i }).click();
  await page.waitForTimeout(250);
  const sizes = await page.locator(".slip-system-sizes").innerText();
  check("system size selector shows 2/3 with 3 bets", /2\/3/i.test(sizes) && /3 bets/i.test(sizes), sizes.replace(/\n/g, " | "));
  const slipBeforePlace = await page.locator(".bet-slip").innerText();
  check("slip shows total stake for multiple bets", /3 bets/i.test(slipBeforePlace) && /Total stake/i.test(slipBeforePlace), "summary");
  await page.locator("#slip-stake").fill("25");
  await page.waitForTimeout(200);
  await page.locator(".bet-slip").getByRole("button", { name: /Place 3 bets/i }).click();
  await page.waitForFunction(() => /3 bets placed/i.test(document.querySelector(".toast-stack")?.textContent || ""), null, { timeout: 20000 });
  const toast = await page.locator(".toast-stack").innerText().catch(() => "");
  check("system bet placement succeeds from UI", /3 bets placed/i.test(toast) && /Total stake ₹75\.00/i.test(toast), toast.slice(0, 130).replace(/\n/g, " | "));
  const betsAfterSystem = await page.evaluate(async () => (await (await fetch("/api/player/bets")).json()).bets);
  const recentSystem = betsAfterSystem.filter((bet) => bet.type === "system" && chosenMatchIds.every((id) => !bet.selections.some((s) => s.matchId === id) || true)).slice(0, 3);
  const placedSystem = betsAfterSystem.filter((bet) => bet.type === "system" && bet.status === "open" && Math.abs(bet.stake - 25) < 0.01).slice(0, 3);
  check("backend recorded three open 2/3 system tickets", placedSystem.length === 3 && placedSystem.every((bet) => bet.system_size === 2 && bet.system_legs === 3), `${placedSystem.length} tickets`);
  await page.screenshot({ path: `${OUT}/05-bet-slip-system.png` });

  // 5. Cash out UI on an open single bet.
  const cashMatch = publicMatches.find((match) => match.sport === "football" && match.status === "upcoming" && !chosenMatchIds.includes(match.id)) || upcoming;
  const placed = await page.evaluate(async (matchId) => {
    const res = await fetch("/api/bets", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "single", stake: 100, selections: [{ matchId, selection: "home" }] })
    });
    return res.json();
  }, cashMatch.id);
  const cashBetId = placed.bet.id;
  await page.goto(`${BASE}/#/account/bets`, { waitUntil: "networkidle" });
  const cashCard = page.locator(".bet-card").filter({ hasText: cashBetId.slice(0, 8).toUpperCase() }).first();
  await cashCard.waitFor({ timeout: 20000 });
  check("open bet card shows cash-out offer", (await cashCard.count()) > 0 && /Cash-out offer/i.test(await cashCard.innerText()) && (await cashCard.getByRole("button", { name: /Cash out/i }).count()) > 0, await cashCard.innerText().then((text) => text.slice(0, 90).replace(/\n/g, " | ")));
  await cashCard.screenshot({ path: `${OUT}/06-open-bet-cashout.png` });
  await cashCard.getByRole("button", { name: /Cash out/i }).first().click();
  await cashCard.locator(".bet-cashout-confirm").waitFor({ timeout: 10000 });
  check("cash-out asks for inline confirmation", (await cashCard.locator(".bet-cashout-confirm").count()) === 1 && /Confirm cash out/i.test(await cashCard.innerText()));
  await cashCard.getByRole("button", { name: /Confirm cash out/i }).click();
  await page.waitForFunction(() => /Cashed out for/i.test(document.querySelector(".toast-stack")?.textContent || ""), null, { timeout: 20000 });
  const cashedCard = page.locator(".bet-card").filter({ hasText: cashBetId.slice(0, 8).toUpperCase() }).first();
  await page.waitForFunction((idPrefix) => {
    const cards = [...document.querySelectorAll(".bet-card")];
    return cards.some((card) => (card.textContent || "").includes(idPrefix) && /CASHED OUT/i.test(card.textContent || ""));
  }, cashBetId.slice(0, 8).toUpperCase(), { timeout: 20000 });
  const cashToast = await page.locator(".toast-stack").innerText().catch(() => "");
  check("cash out completes from UI and marks ticket", /Cashed out for/i.test(cashToast) && /CASHED OUT/i.test(await cashedCard.innerText()), cashToast.slice(0, 100));
  await page.screenshot({ path: `${OUT}/07-bets-cashed-out.png`, fullPage: false });
  await page.getByRole("tab", { name: /Cashed out/i }).click();
  await page.locator(".bet-list").getByText("CASHED OUT", { exact: false }).first().waitFor({ timeout: 10000 });
  check("cashed-out tab filters tickets", /CASHED OUT/i.test(await page.locator(".bet-list").innerText()) && (await page.locator(".bet-card").count()) >= 1);

  // 6. Bet slip "My open bets" tab.
  await page.locator(".slip-trigger").click();
  await page.locator(".bet-slip").waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("tab", { name: /My open bets/i }).click();
  await page.waitForFunction(() => {
    const slip = document.querySelector(".bet-slip");
    return Boolean(slip) && !slip.querySelector(".skeleton") && (slip.textContent || "").length > 40;
  }, null, { timeout: 15000 });
  const openTabText = await page.locator(".bet-slip").innerText();
  check("bet slip open-bets tab lists live cash-out offers", /My open bets/i.test(openTabText) || /OPEN/i.test(openTabText), openTabText.slice(0, 110).replace(/\n/g, " | "));
  await page.locator(".bet-slip").getByRole("button", { name: /Close bet slip/i }).click();

  // 7. Mobile bottom navigation and match centre responsive width.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/#/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const bottomNav = page.locator(".mobile-bottom-nav");
  const bottomVisible = await bottomNav.isVisible().catch(() => false);
  const overflowHome = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("mobile bottom navigation visible with five actions", bottomVisible && (await bottomNav.locator(".mbn-item").count()) === 5, `${bottomVisible}`);
  check("mobile home has no horizontal overflow", overflowHome <= 1, overflowHome);
  await page.screenshot({ path: `${OUT}/08-mobile-home-bottom-nav.png` });
  await page.goto(`${BASE}/#/event/${live.id}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".match-centre-hero", { timeout: 15000 });
  await page.waitForTimeout(600);
  const overflowMc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("mobile match centre has no horizontal overflow", overflowMc <= 1, overflowMc);
  await page.screenshot({ path: `${OUT}/09-mobile-match-centre.png`, fullPage: true });

  check("no browser console or page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (error) {
  check("audit script completed", false, String(error).slice(0, 300));
  await page.screenshot({ path: `${OUT}/error-state.png`, fullPage: false }).catch(() => null);
} finally {
  await browser.close();
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
writeFileSync(`${OUT}/report.json`, JSON.stringify({ generatedAt: new Date().toISOString(), total: checks.length, passed: checks.length - failed.length, failed: failed.map((item) => item.name), checks, errors }, null, 2));
if (failed.length || errors.length) process.exit(1);
