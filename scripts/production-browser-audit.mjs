import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = (process.env.SMOKE_BASE_URL || "").replace(/\/$/, "");
const EMAIL = process.env.SMOKE_ADMIN_EMAIL || "";
const PASSWORD = process.env.SMOKE_ADMIN_PASSWORD || "";
if (!BASE) { console.error("SMOKE_BASE_URL is required"); process.exit(1); }
const OUT = process.env.SMOKE_OUT || "C:/Users/Administrator/19xbet365/capture/live-2026-12-20";
mkdirSync(OUT, { recursive: true });

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 140)}` : ""}`);
};

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await context.newPage();
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("pageerror", (error) => errors.push(error.message));

async function go(path) {
  await page.goto(`${BASE}/#${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(750);
}

let liveMatchId = null;
let houseMatchId = null;
try {
  const feed = await (await fetch(`${BASE}/api/live`, { signal: AbortSignal.timeout(45000) })).json();
  const match = (feed.matches || []).find((item) => item.sport === "cricket" && item.status === "live" && item.scoreHome)
    || (feed.matches || []).find((item) => item.sport === "cricket");
  liveMatchId = match?.id || null;
  check("production live feed is fresh and attributed", Boolean(feed.available) && !feed.stale && /espn/i.test(feed.attribution || ""), `${feed.total} total / ${feed.liveCount} live`);
} catch (error) {
  check("production live feed is reachable", false, error.message);
}
try {
  const board = await (await fetch(`${BASE}/api/matches`, { signal: AbortSignal.timeout(30000) })).json();
  houseMatchId = (board.matches || []).find((item) => item.sport === "football" && item.markets?.groups?.length)?.id || (board.matches || [])[0]?.id || null;
} catch { /* handled by the match-centre check below */ }

try {
  await go("/live");
  await page.waitForSelector(".live-match-card", { timeout: 25000 });
  const liveText = await page.locator("body").innerText();
  check("live page shows real ESPN match cards", (await page.locator(".live-match-card").count()) > 0 && /REAL FEED/i.test(liveText) && /ESPN/i.test(liveText), await page.locator(".live-match-card").count());
  check("live page separates 19X in-play sportsbook", /In-play sports markets/i.test(liveText) && /19X Sports/i.test(liveText), "in-play section");
  check("live page uses token terminology", !/\bcoins\b/i.test(liveText), "tokens only");
  await page.screenshot({ path: `${OUT}/live-sports-1440.jpeg` });

  if (liveMatchId) {
    await go(`/live/${encodeURIComponent(liveMatchId)}`);
    await page.waitForSelector(".live-match-hero", { timeout: 25000 });
    await page.waitForTimeout(1000);
    const heroText = await page.locator(".live-match-hero").innerText();
    check("live cricket match centre renders real scorecard header", /LIVE|FINAL|UPCOMING/i.test(heroText) && heroText.length > 40, heroText.slice(0, 90).replace(/\n/g, " | "));
    await page.screenshot({ path: `${OUT}/live-cricket-match-centre-1440.jpeg`, fullPage: true });
    await page.getByRole("tab", { name: /Scorecard/i }).click();
    await page.waitForTimeout(500);
    const scorecard = await page.locator(".live-tab-panel").innerText();
    check("live cricket scorecard tab renders innings", /Innings/i.test(scorecard) && /Overs/i.test(scorecard), scorecard.slice(0, 90).replace(/\n/g, " | "));
    await page.screenshot({ path: `${OUT}/live-cricket-scorecard-1440.jpeg`, fullPage: true });
  }

  await go("/");
  await page.waitForTimeout(1200);
  const homeText = await page.locator("body").innerText();
  check("production home shows real live sport band", /Live cricket scores/i.test(homeText) && /UPI QR deposits/i.test(homeText), "home band");
  check("production home shows hero carousel and quick games", (await page.locator(".hero-dot").count()) === 3 && (await page.locator(".quick-game").count()) >= 6, `dots=${await page.locator(".hero-dot").count()} quick=${await page.locator(".quick-game").count()}`);
  check("home uses token terminology", !/\bcoins\b/i.test(homeText), "tokens only");
  await page.screenshot({ path: `${OUT}/home-live-band-1440.jpeg` });

  await go("/sports");
  await page.waitForTimeout(500);
  const sportsText = await page.locator("body").innerText();
  check("sportsbook shows accurate counts and Results tab", !/1,568/.test(sportsText) && /Results/i.test(sportsText), "sports counts");
  let marketPanelOk = false;
  const footballRow = page.locator(".match-row").filter({ hasText: /football/i }).first();
  const moreButton = (await footballRow.count()) ? footballRow.locator(".odds-more-btn").first() : page.locator(".match-row .odds-more-btn").first();
  if (await moreButton.count()) {
    await moreButton.scrollIntoViewIfNeeded();
    await moreButton.click();
    await page.waitForTimeout(350);
    const panelText = await page.locator(".match-markets-panel").first().innerText().catch(() => "");
    marketPanelOk = /Draw No Bet/i.test(panelText) && /Total Goals|Correct Score/i.test(panelText);
  }
  check("production sportsbook exposes Kabaddi and Sportsbook 2.0 markets", /Kabaddi/i.test(sportsText) && marketPanelOk, "markets panel");
  await page.screenshot({ path: `${OUT}/sports-board-1440.jpeg` });

  if (houseMatchId) {
    await go(`/event/${encodeURIComponent(houseMatchId)}`);
    await page.waitForSelector(".match-centre-hero", { timeout: 20000 });
    await page.waitForTimeout(600);
    const matchCentreText = await page.locator("body").innerText();
    const matchCentreMarkets = await page.locator(".mc-market").count();
    check("production match centre renders all markets and 19X tracker", /All markets/i.test(matchCentreText) && matchCentreMarkets >= 4 && /19X Sports live tracker/i.test(matchCentreText), `markets=${matchCentreMarkets}`);
    await page.screenshot({ path: `${OUT}/match-centre-1440.jpeg`, fullPage: true });
  } else {
    check("production match centre renders all markets and 19X tracker", false, "no house match available");
  }

  await go("/support");
  await page.waitForTimeout(600);
  const supportText = await page.locator("body").innerText();
  check(
    "production support page offers direct contact without sign-in",
    /Contact 19xbet365 support/i.test(supportText)
      && (/Chat on WhatsApp/i.test(supportText) || /Email support/i.test(supportText))
      && /Sign in to open a ticket/i.test(supportText),
    supportText.slice(0, 120).replace(/\n/g, " | ")
  );
  await page.screenshot({ path: `${OUT}/support-1440.jpeg` });

  if (EMAIL && PASSWORD) {
    await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
    await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
    await page.getByPlaceholder("you@example.com").fill(EMAIL);
    await page.getByPlaceholder("Your password").fill(PASSWORD);
    await page.getByRole("button", { name: /^Sign in/i }).click();
    await page.waitForTimeout(1300);
    await go("/admin/system");
    const systemText = await page.locator("body").innerText();
    check("live admin system shows INR platform and enforced controls", /INR wallet/i.test(systemText) && /Active platform controls/i.test(systemText) && !/Real money disabled|foundation/i.test(systemText), "system posture");
    check("live admin system shows live sports feed service", /Live sports feed/i.test(systemText), "feed service");
    await page.screenshot({ path: `${OUT}/admin-system-1440.jpeg`, fullPage: true });

    await go("/admin/deposits");
    await page.waitForSelector(".deposit-events-panel", { timeout: 15000 });
    await page.waitForTimeout(500);
    const depositsText = await page.locator("body").innerText();
    check("live admin deposits shows webhook reconciliation log", /Webhook reconciliation log/i.test(depositsText), "reconciliation panel");
    await page.screenshot({ path: `${OUT}/admin-deposits-reconciliation-1440.jpeg`, fullPage: true });

    await go("/admin/revenue");
    const revenueText = await page.locator("body").innerText();
    check("live admin revenue uses INR/QR copy", /UPI QR deposits are verified and credited to the player wallet/i.test(revenueText) && /INR|₹/.test(revenueText) && !/sandboxed|sandbox\/manual-review/i.test(revenueText), "revenue copy");
    check("live admin revenue uses INR values", /INR|₹/.test(revenueText) && !/\bcoins\b/i.test(revenueText) && !/\btokens\b/i.test(revenueText), "INR terminology");

    await go("/admin/settings");
    const settingsText = await page.locator("body").innerText();
    check("live admin settings lists enforceable operational controls", /maintenanceMode/i.test(settingsText) && /registrationsEnabled/i.test(settingsText) && /maxGameStake/i.test(settingsText) && /supportWhatsapp/i.test(settingsText) && !/withdrawalWagerMultiplier/i.test(settingsText) && /BANK_DETAILS_ENCRYPTION_KEY is required/i.test(settingsText) === false, "settings");
    check("live admin settings exposes collection QR upload", /Deposit QR & payment collection/i.test(settingsText) && /Upload QR/i.test(settingsText) && (await page.locator(".qr-upload-control").count()) > 0, "QR upload control");
    const settingsHtml = await page.locator("body").innerText();
    check("live admin settings has no placeholder UPI baked into page", !/Payment collection is being set up/i.test(settingsHtml), "settings clean");
    await page.screenshot({ path: `${OUT}/admin-settings-1440.jpeg`, fullPage: true });
    await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  }

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobile.on("pageerror", (error) => errors.push(`mobile: ${error.message}`));
  await mobile.goto(`${BASE}/#/live`, { waitUntil: "networkidle" });
  await mobile.waitForSelector(".live-match-card", { timeout: 25000 });
  const mobileOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("production mobile live page has no horizontal overflow", mobileOverflow <= 1, mobileOverflow);
  await mobile.screenshot({ path: `${OUT}/live-sports-390.jpeg` });
  if (liveMatchId) {
    await mobile.goto(`${BASE}/#/live/${encodeURIComponent(liveMatchId)}`, { waitUntil: "networkidle" });
    await mobile.waitForSelector(".live-match-hero", { timeout: 25000 });
    await mobile.waitForTimeout(900);
    const matchOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("production mobile cricket match centre has no horizontal overflow", matchOverflow <= 1, matchOverflow);
    await mobile.screenshot({ path: `${OUT}/live-cricket-match-centre-390.jpeg` });
  }
  await mobile.goto(`${BASE}/#/`, { waitUntil: "networkidle" });
  await mobile.waitForTimeout(800);
  const mobileHomeOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("production mobile home shows bottom navigation without overflow", (await mobile.locator(".mobile-bottom-nav").isVisible().catch(() => false)) && mobileHomeOverflow <= 1, `overflow=${mobileHomeOverflow}`);
  if (houseMatchId) {
    await mobile.goto(`${BASE}/#/event/${encodeURIComponent(houseMatchId)}`, { waitUntil: "networkidle" });
    await mobile.waitForSelector(".match-centre-hero", { timeout: 20000 });
    await mobile.waitForTimeout(600);
    const mobileMatchCentreOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("production mobile match centre has no horizontal overflow", mobileMatchCentreOverflow <= 1, mobileMatchCentreOverflow);
  }
  await mobile.close();
  check("no production browser console/page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await browser.close();
}

const report = { generatedAt: new Date().toISOString(), base: BASE, checks, errors, pass: checks.every((item) => item.pass) && errors.length === 0 };
writeFileSync(`${OUT}/production-browser-report.json`, JSON.stringify(report, null, 2));
console.log(`\n${checks.filter((item) => item.pass).length}/${checks.length} production browser checks passed`);
if (!report.pass) process.exit(1);
