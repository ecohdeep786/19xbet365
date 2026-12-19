/**
 * Verifies the production UI fails closed when the API is unreachable:
 * no local demo data, no simulated login, no fabricated balances.
 */
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const checks = [];
function check(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 200) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
}

await context.route("**/api/**", (route) => route.abort("failed"));

// Home must show the outage state, not catalogue or balance data.
await page.goto(`${base}/#/`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".error-state, .empty-state", { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(600);
const homeText = await page.locator("body").innerText();
check("Home shows an outage state instead of local data", /can't reach 19xbet365|could not be loaded|couldn't load/i.test(homeText), homeText.slice(0, 120));
check("Home does not claim 55 playable titles from a local bundle", !/55 playable originals/i.test(homeText));

// A visitor cannot sign in through a local preview shortcut.
await page.goto(`${base}/#/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(400);
await page.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
await page.getByPlaceholder("Your password").fill("anything-123");
await page.getByRole("button", { name: /^Sign in/i }).click();
await page.waitForTimeout(700);
const afterLoginUrl = page.url();
const loginText = await page.locator("body").innerText();
check("Offline sign-in is refused with a network error", /can't reach 19xbet365 right now/i.test(loginText), loginText.match(/We can't reach[^\n]*/)?.[0] || loginText.slice(0, 120));
check("Offline sign-in does not navigate into an account", afterLoginUrl.includes("#/login"), afterLoginUrl);

// A deep-linked game must not render a simulated local engine.
await page.goto(`${base}/#/game/dice-roll`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(700);
const gameText = await page.locator("body").innerText();
check("Game route fails closed", /can't reach 19xbet365|could not be loaded|couldn't load/i.test(gameText) && !/Roll for/i.test(gameText), gameText.slice(0, 120));

const failed = checks.filter((item) => !item.pass);
console.log(JSON.stringify({ checks, passed: checks.length - failed.length, total: checks.length, pass: failed.length === 0 }, null, 2));
await browser.close();
if (failed.length) process.exitCode = 1;
