import { mkdirSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = process.env.SMOKE_OUT || "C:/Users/Administrator/19xbet365/capture/live-feed";
mkdirSync(OUT, { recursive: true });

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 120)}` : ""}`);
};

const feedRes = await fetch(`${BASE}/api/live`, { signal: AbortSignal.timeout(45000) });
const feed = await feedRes.json();
check("GET /api/live returns 200", feedRes.status === 200, feedRes.status);
check("live feed identifies ESPN source & attribution", /espn/i.test(feed.source || "") && /espn/i.test(feed.attribution || ""), `${feed.source} / ${feed.attribution}`);
check("live feed reports freshness metadata", typeof feed.stale === "boolean" && typeof feed.liveCount === "number" && "updatedAt" in feed, `live=${feed.liveCount} total=${feed.total} stale=${feed.stale}`);
const matches = Array.isArray(feed.matches) ? feed.matches : [];
check("live feed returns real matches", matches.length > 0, matches.length);
check("live feed includes multiple sports", new Set(matches.map((match) => match.sport)).size >= 2, [...new Set(matches.map((match) => match.sport))].join(","));
check("real feed matches are marked source=espn", matches.every((match) => match.source === "espn" && match.demo === false), "source/demo flags");
check("real feed matches do not expose betting odds", matches.every((match) => match.odds && match.odds.home == null && match.odds.draw == null && match.odds.away == null), "odds null");
check("live feed includes live cricket", matches.some((match) => match.sport === "cricket" && match.status === "live"), matches.filter((match) => match.sport === "cricket" && match.status === "live").length);
const liveCricket = matches.find((match) => match.sport === "cricket" && match.status === "live" && match.scoreHome);
check("live cricket carries real score text", Boolean(liveCricket && /(\d+\/\d+|ov)/.test(String(liveCricket.scoreHome) + String(liveCricket.scoreAway))), liveCricket ? `${liveCricket.homeTeam} ${liveCricket.scoreHome} v ${liveCricket.awayTeam} ${liveCricket.scoreAway}` : "none");

// Detail endpoint
const target = liveCricket || matches.find((match) => match.sport === "cricket") || matches[0];
let detailPayload = null;
if (target) {
  const detailRes = await fetch(`${BASE}/api/live/matches/${encodeURIComponent(target.id)}`, { signal: AbortSignal.timeout(30000) });
  detailPayload = await detailRes.json();
  check("GET /api/live/matches/:id returns 200", detailRes.status === 200, detailRes.status);
  check("detail returns match payload", detailPayload.match?.id === target.id, detailPayload.match?.id);
  if (target.sport === "cricket") {
    check("cricket detail returns ESPN attribution", /espn/i.test(detailPayload.detail?.attribution || ""), detailPayload.detail?.attribution || detailPayload.detailError);
    check("cricket detail returns scorecard teams/innings", Array.isArray(detailPayload.detail?.teams) && detailPayload.detail.teams.some((team) => (team.innings || []).length > 0), detailPayload.detail?.teams?.map((team) => `${team.name}:${(team.innings || []).length}`).join(" | ") || detailPayload.detailError);
    check("cricket detail exposes ball-by-ball commentary or a clear error", Boolean(detailPayload.detail?.commentary?.length) || Boolean(detailPayload.detailError), detailPayload.detail?.commentary?.length ?? detailPayload.detailError);
    check("cricket detail exposes playing XI or squads", (detailPayload.detail?.playingXI?.length || 0) + (detailPayload.detail?.squads?.length || 0) > 0, `${detailPayload.detail?.playingXI?.length || 0} XI / ${detailPayload.detail?.squads?.length || 0} squads`);
  }
}
const missingRes = await fetch(`${BASE}/api/live/matches/espn-cricket-does-not-exist`);
check("unknown live match returns 404", missingRes.status === 404, missingRes.status);

// Browser QA
const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("pageerror", (error) => errors.push(error.message));

try {
  await page.goto(`${BASE}/#/live`, { waitUntil: "networkidle" });
  await page.waitForSelector(".live-match-card", { timeout: 25000 });
  const cardCount = await page.locator(".live-match-card").count();
  const bodyText = await page.locator("body").innerText();
  check("live page renders real match cards", cardCount > 0, cardCount);
  check("live page shows real feed attribution", /REAL FEED/i.test(bodyText) && /ESPN/i.test(bodyText), "badge + attribution");
  check("live page separates 19X in-play sportsbook", /In-play sports markets/i.test(bodyText) && /19X Sports/i.test(bodyText), "in-play section");
  check("live page has sport filters", (await page.getByRole("button", { name: /Cricket/i }).count()) > 0 && (await page.getByRole("button", { name: /Football/i }).count()) > 0, "filters");
  await page.screenshot({ path: `${OUT}/live-page-1440.jpeg`, fullPage: false });

  // Filter to cricket and open a live cricket match with score
  await page.locator(".live-filters .filter-chip", { hasText: "Cricket" }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/live-cricket-1440.jpeg`, fullPage: true });

  const targetId = target?.id;
  await page.goto(`${BASE}/#/live/${encodeURIComponent(targetId)}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".live-match-hero", { timeout: 25000 });
  const heroText = await page.locator(".live-match-hero").innerText();
  check("match centre renders team scores", target && (heroText.includes(target.homeTeam) || heroText.includes(target.awayTeam)), heroText.slice(0, 120).replace(/\n/g, " | "));
  check("match centre shows REAL FEED attribution", /REAL FEED/i.test(await page.locator("body").innerText()), "badge");
  if (target?.sport === "cricket") {
    await page.waitForTimeout(900);
    const tabs = page.locator(".live-tabs button");
    check("match centre shows cricket tabs", (await tabs.count()) === 3, await tabs.count());
    await page.screenshot({ path: `${OUT}/match-centre-commentary-1440.jpeg`, fullPage: true });
    await page.getByRole("tab", { name: /Scorecard/i }).click();
    await page.waitForTimeout(350);
    const scorecardText = await page.locator(".live-tab-panel").innerText();
    check("scorecard tab renders innings table", /Innings|Overs|Run rate/i.test(scorecardText), scorecardText.slice(0, 100).replace(/\n/g, " | "));
    await page.screenshot({ path: `${OUT}/match-centre-scorecard-1440.jpeg`, fullPage: true });
    await page.getByRole("tab", { name: /Squads/i }).click();
    await page.waitForTimeout(350);
    const squadsText = await page.locator(".live-tab-panel").innerText();
    check("squads tab renders players or clear empty state", /Playing XI|Squads not published/i.test(squadsText), squadsText.slice(0, 90).replace(/\n/g, " | "));
    await page.screenshot({ path: `${OUT}/match-centre-squads-1440.jpeg`, fullPage: true });
  }

  // Mobile layout
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobile.on("console", (message) => { if (message.type() === "error") errors.push(`mobile: ${message.text()}`); });
  mobile.on("pageerror", (error) => errors.push(`mobile: ${error.message}`));
  await mobile.goto(`${BASE}/#/live`, { waitUntil: "networkidle" });
  await mobile.waitForSelector(".live-match-card", { timeout: 25000 });
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("mobile live page has no horizontal overflow", overflow <= 2, overflow);
  await mobile.screenshot({ path: `${OUT}/live-page-390.jpeg`, fullPage: false });
  if (targetId) {
    await mobile.goto(`${BASE}/#/live/${encodeURIComponent(targetId)}`, { waitUntil: "networkidle" });
    await mobile.waitForSelector(".live-match-hero", { timeout: 25000 });
    await mobile.waitForTimeout(700);
    const matchOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check("mobile match centre has no horizontal overflow", matchOverflow <= 2, matchOverflow);
    await mobile.screenshot({ path: `${OUT}/match-centre-390.jpeg`, fullPage: false });
  }

  // Home live strip
  const home = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  home.on("pageerror", (error) => errors.push(`home: ${error.message}`));
  await home.goto(`${BASE}/#/`, { waitUntil: "networkidle" });
  await home.waitForSelector(".home-live-band", { timeout: 20000 });
  const homeText = await home.locator("body").innerText();
  check("home shows real live sport band", /Real live sport|Live cricket & real scores/i.test(homeText), "band visible");
  await home.screenshot({ path: `${OUT}/home-live-band-1440.jpeg`, fullPage: false });
  await home.close();

  check("no browser console/page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await browser.close();
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exit(1);
