import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const BASE = "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/apple-dark";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERR " + e.message.slice(0, 160)));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE " + m.text().slice(0, 160)); });

async function waitReady() {
  for (let i = 0; i < 24; i++) {
    const sk = await page.locator(".skeleton:visible").count().catch(() => 0);
    if (sk === 0) break;
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(550);
}
async function go(route) {
  await page.goto("about:blank");
  await page.goto(`${BASE}/#${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  await waitReady();
}
const analyzeFn = () => {
  const vw = window.innerWidth;
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const effBg = (el) => {
    const layers = [];
    let n = el;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n);
      const bg = parse(cs.backgroundColor);
      if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 0.99) break; }
      n = n.parentElement;
    }
    let base = { r: 0, g: 0, b: 0, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = blend(layers[i], base);
    return base;
  };
  const desc = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".") : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (cls ? "." + cls : "");
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), x: Math.round(r.left), right: Math.round(r.right) }; };
  const isVisible = (el, cs, r) => cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.05 && r.width > 1 && r.height > 1 && r.bottom > -2 && r.top < window.innerHeight + 200;
  const allowLight = (el) => el.closest("img,svg,canvas,video,picture") || el.matches(".tg-card,.sicbo-die,.playing-card,.table-card,.video-poker-card,.twofa-qr,.qr-upload-preview,.filter-chip.active,.slot-pay-glyph,.rank,.mini-avatar,.avatar,.game-art,.game-card-art,.quick-game-art,.help-hero-mark,.promo-hero-mark,.chip-white,.white-face") || el.closest(".qr-frame,.qr-upload-preview,.twofa-qr,.tg-cards,.sicbo-dice-row,.playing-cards,.table-cards");
  const light = [];
  const all = document.querySelectorAll("body *");
  for (const el of all) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!isVisible(el, cs, r)) continue;
    const bg = parse(cs.backgroundColor);
    if (!bg || bg.a < 0.55 || lum(bg) < 0.68) continue;
    if (allowLight(el)) continue;
    const area = r.width * r.height;
    if (area < 1100) continue;
    light.push({ el: desc(el), bg: cs.backgroundColor, ...rectOf(el), area: Math.round(area) });
  }
  light.sort((a, b) => b.area - a.area);
  // low contrast text
  const low = [];
  for (const el of all) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!isVisible(el, cs, r)) continue;
    if (el.closest("svg,button:disabled,[disabled],.btn:disabled,.skeleton")) continue;
    const direct = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!direct) continue;
    const fg = parse(cs.color); if (!fg || fg.a < 0.3) continue;
    const bg = effBg(el);
    const f = blend(fg, bg);
    const L1 = lum(f), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize); const weight = parseInt(cs.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need && (r.width * r.height) > 20) {
      low.push({ el: desc(el), ratio: +ratio.toFixed(2), need, size: +size.toFixed(1), color: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`, text: (el.textContent || "").trim().slice(0, 40) });
    }
  }
  low.sort((a, b) => a.ratio - b.ratio);
  // overflow elements
  const overflow = [];
  const docOver = document.documentElement.scrollWidth - vw;
  if (docOver > 1) {
    for (const el of all) {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      if (cs.display === "none" || cs.visibility === "hidden" || r.width < 2) continue;
      if (r.right > vw + 1 || r.left < -1) {
        // skip children of scroll containers
        let p = el.parentElement, inScroll = false;
        while (p) { const pc = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(pc.overflowX) && p !== document.body && p !== document.documentElement) { inScroll = true; break; } p = p.parentElement; }
        if (!inScroll) overflow.push({ el: desc(el), ...rectOf(el) });
      }
    }
  }
  return {
    title: document.title,
    h1: (document.querySelector("h1")?.textContent || "").trim().slice(0, 60),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    docOver, docH: document.documentElement.scrollHeight, light: light.slice(0, 14), lightCount: light.length,
    low: low.slice(0, 14), lowCount: low.length, overflow: overflow.slice(0, 14),
  };
};

const report = {};
async function audit(route, name) {
  await go(route);
  let res;
  try { res = await page.evaluate(analyzeFn); } catch (e) { res = { error: e.message.slice(0, 120) }; }
  report[name || route] = { route, ...res };
  const r = report[name || route];
  console.log(`${name || route} | h1=${(r.h1 || "").slice(0, 34)} | light=${r.lightCount} low=${r.lowCount} over=${r.docOver} | ${r.light?.[0]?.el || ""}`);
}
const publicRoutes = ["/", "/sports", "/live", "/fantasy", "/casino", "/live-casino", "/slots", "/instant", "/bingo", "/poker", "/tv-games", "/lotto", "/toto", "/scratch-cards", "/hunting-fishing", "/other-games", "/quick-play", "/esports", "/virtuals", "/results", "/statistics", "/promotions", "/tournaments", "/search", "/help", "/about", "/terms", "/privacy", "/responsible-gaming", "/bonus-terms", "/cookies", "/aml", "/affiliates", "/login", "/register", "/forgot-password", "/game/nova-fruits", "/game/crash-orbit", "/game/seven-up-down", "/game/andar-bahar", "/game/holdem-prime", "/game/sicbo-nova", "/game/plinko-drop", "/game/keno-blitz"];
for (const r of publicRoutes) await audit(r);
// live match detail if available
await go("/live");
const liveHref = await page.locator('a[href*="/live/"]').first().getAttribute("href").catch(() => null);
if (liveHref) await audit(liveHref.replace(/^.*#/, ""), "live-detail");
await go("/sports");
const evHref = await page.locator('a[href*="/event/"]').first().getAttribute("href").catch(() => null);
if (evHref) await audit(evHref.replace(/^.*#/, ""), "event-detail");

// login player
await go("/login");
await page.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
await page.getByPlaceholder("Your password").fill("19X#2026");
await page.getByRole("button", { name: /^Sign in/i }).click();
await page.waitForTimeout(2200);
console.log("login url", page.url(), "token?", await page.evaluate(() => !!localStorage.getItem("19x_token") || Object.keys(localStorage).join(",")));
for (const r of ["/account", "/account/profile", "/account/wallet", "/account/deposit", "/account/withdraw", "/account/verification", "/account/bets", "/account/activity", "/account/notifications", "/account/security", "/account/referrals", "/account/responsible", "/support"]) await audit(r);
await page.screenshot({ path: `${OUT}/audit-account-last.png` });

// logout + admin
await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
await page.waitForTimeout(500);
await go("/login");
await page.getByPlaceholder("you@example.com").fill("admin@19xbet365.test");
await page.getByPlaceholder("Your password").fill("19X#2026");
await page.getByRole("button", { name: /^Sign in/i }).click();
await page.waitForTimeout(2200);
console.log("admin login url", page.url());
for (const r of ["/admin", "/admin/revenue", "/admin/network", "/admin/accounts", "/admin/roles", "/admin/games", "/admin/fantasy", "/admin/compliance", "/admin/content", "/admin/credits", "/admin/deposits", "/admin/support", "/admin/transfers", "/admin/security", "/admin/audit", "/admin/settings", "/admin/system"]) await audit(r);

report.__errors = errors;
writeFileSync(`${OUT}/audit-report.json`, JSON.stringify(report, null, 2));
console.log("ERRORS", errors.length, errors.slice(0, 12));
await browser.close();
