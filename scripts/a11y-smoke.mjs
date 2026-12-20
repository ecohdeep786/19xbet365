import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/a11y-audit";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
page.on("pageerror", (error) => consoleErrors.push(error.message));

const findings = [];
const results = [];

async function auditRoute(path, label) {
  await page.goto(`${BASE}/#${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(650);
  const result = await page.evaluate(() => {
    function accessibleName(el) {
      const aria = el.getAttribute("aria-label");
      if (aria && aria.trim()) return aria.trim();
      const labelledby = el.getAttribute("aria-labelledby");
      if (labelledby) {
        const text = labelledby.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ").trim();
        if (text) return text;
      }
      const text = (el.innerText || el.textContent || "").trim();
      if (text) return text;
      const title = el.getAttribute("title");
      if (title && title.trim()) return title.trim();
      const img = el.querySelector("img[alt]");
      if (img?.getAttribute("alt")?.trim()) return img.getAttribute("alt").trim();
      return "";
    }
    const unnamedButtons = [];
    const unnamedLinks = [];
    const unlabeledInputs = [];
    const imagesMissingAlt = [];
    const duplicateIds = [];
    for (const el of document.querySelectorAll("button, [role='button']")) {
      if (el.getAttribute("aria-hidden") === "true") continue;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (!accessibleName(el)) unnamedButtons.push(el.outerHTML.slice(0, 140));
    }
    for (const el of document.querySelectorAll("a[href]")) {
      if (el.getAttribute("aria-hidden") === "true") continue;
      if (!accessibleName(el)) unnamedLinks.push(el.outerHTML.slice(0, 140));
    }
    for (const el of document.querySelectorAll("input:not([type='hidden']), select, textarea")) {
      if (el.getAttribute("aria-hidden") === "true") continue;
      const aria = el.getAttribute("aria-label") || el.getAttribute("title");
      const labelledby = el.getAttribute("aria-labelledby");
      const wrapped = el.closest("label");
      const explicit = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
      if (!aria && !labelledby && !wrapped && !explicit) {
        unlabeledInputs.push(el.outerHTML.slice(0, 140));
      }
    }
    for (const img of document.querySelectorAll("img")) {
      if (!img.hasAttribute("alt")) imagesMissingAlt.push(img.outerHTML.slice(0, 140));
    }
    const ids = new Map();
    for (const el of document.querySelectorAll("[id]")) {
      ids.set(el.id, (ids.get(el.id) || 0) + 1);
    }
    for (const [id, count] of ids.entries()) if (count > 1) duplicateIds.push(`${id} x${count}`);
    return {
      title: document.title,
      h1Count: document.querySelectorAll("h1").length,
      unnamedButtons,
      unnamedLinks,
      unlabeledInputs,
      imagesMissingAlt,
      duplicateIds
    };
  });
  const clean = !result.unnamedButtons.length && !result.unnamedLinks.length && !result.unlabeledInputs.length && !result.imagesMissingAlt.length && !result.duplicateIds.length;
  results.push({ label, path, clean, ...result });
  if (!clean) findings.push({ label, path, ...result });
  console.log(`${clean ? "PASS" : "FAIL"} ${label}: ${result.unnamedButtons.length} unnamed buttons, ${result.unnamedLinks.length} unnamed links, ${result.unlabeledInputs.length} unlabeled inputs, ${result.imagesMissingAlt.length} images missing alt, ${result.duplicateIds.length} duplicate ids`);
  return result;
}

async function uiLogin(email, password) {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Your password").fill(password);
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForTimeout(1000);
}

let liveMatchId = null;
try {
  const feed = await (await fetch(`${BASE}/api/live`)).json();
  const liveCricket = (feed.matches || []).find((match) => match.sport === "cricket" && match.status === "live");
  liveMatchId = liveCricket?.id || null;
} catch { /* live feed optional */ }

const publicRoutes = ["/", "/sports", "/event/m001", "/live", "/casino", "/game/blackjack-azure", "/game/andar-bahar", "/login", "/register", "/help", "/promotions", "/tournaments", "/results", "/statistics"];
for (const path of publicRoutes) await auditRoute(path, path);
if (liveMatchId) await auditRoute(`/live/${encodeURIComponent(liveMatchId)}`, "live match centre");

// Extra football markets: screen-reader labels must not duplicate the market name.
let marketLabelCheck = { pass: false, detail: "No football match with markets found" };
await page.goto(`${BASE}/#/sports`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const moreButton = page.locator(".odds-more-btn").first();
if (await moreButton.count()) {
  await moreButton.click();
  await page.waitForTimeout(250);
  const names = await page.locator(".match-markets-panel .odds-btn .sr-only").allInnerTexts();
  const duplicates = names.filter((name) => /(Both Teams To Score[^,]*Both Teams To Score|Total Goals 2\.5[^,]*Total Goals 2\.5|Double Chance[^,]*Double Chance)/i.test(name));
  marketLabelCheck = { pass: names.length > 0 && duplicates.length === 0, detail: { count: names.length, duplicates } };
  console.log(`${marketLabelCheck.pass ? "PASS" : "FAIL"} extra market screen-reader labels are unique`);
  await page.screenshot({ path: `${OUT}/sports-extra-markets-a11y.jpeg` });
}

await uiLogin("player@19xbet365.test", "19X#2026");
for (const path of ["/account", "/account/profile", "/account/deposit", "/account/withdraw", "/account/wallet", "/account/responsible", "/account/verification", "/account/security"]) {
  await auditRoute(path, `player ${path}`);
}

await uiLogin("admin@19xbet365.test", "19X#2026");
for (const path of ["/admin", "/admin/deposits", "/admin/compliance", "/admin/settings", "/admin/system", "/admin/accounts"]) {
  await auditRoute(path, `admin ${path}`);
}

await browser.close();
const report = {
  generatedAt: new Date().toISOString(),
  routesChecked: results.length,
  cleanRoutes: results.filter((item) => item.clean).length,
  marketLabelCheck,
  consoleErrors,
  findings,
  pass: findings.length === 0 && marketLabelCheck.pass && consoleErrors.length === 0
};
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: report.pass, routesChecked: report.routesChecked, cleanRoutes: report.cleanRoutes, findings: findings.length, consoleErrors: consoleErrors.length, marketLabelCheck }));
if (!report.pass) process.exit(1);
