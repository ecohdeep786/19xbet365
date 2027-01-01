import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import { ensureCollectionQr } from "./test-qr.mjs";

const BASE = "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/apple-dark/e2e";
mkdirSync(OUT, { recursive: true });

const stamp = Date.now();
const email = `darkqa${stamp}@19xbet365.test`;
const password = "DarkQA#2026";
const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail || "").slice(0, 160) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + String(detail).slice(0, 140) : ""}`);
};

// ---- admin API helper -------------------------------------------------------
let adminCookie = "";
async function adminReq(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(adminCookie ? { Cookie: adminCookie } : {}),
      ...(options.headers || {})
    }
  });
  for (const c of res.headers.getSetCookie?.() || []) adminCookie = c.split(";")[0];
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw new Error(`admin ${path}: ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

await ensureCollectionQr(BASE);
await adminReq("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@19xbet365.test", password: "19X#2026" }) });

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
const pageErrors = [];
const consoleErrors = [];
const badResponses = [];
page.on("pageerror", (e) => pageErrors.push(e.message.slice(0, 200)));
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
page.on("response", (r) => { if (r.status() >= 400) { const entry = `${r.status()} ${r.url().replace(BASE, "")}`; badResponses.push(entry); if (r.status() >= 500) r.text().then((t) => consoleErrors.push(`${entry} body=${String(t).slice(0, 240)}`)).catch(() => null); } });

async function settle(ms = 500) {
  await page.waitForTimeout(ms);
  for (let i = 0; i < 20; i++) {
    const len = await page.evaluate(() => (document.querySelector(".site-main, .admin-main, .auth-panel")?.innerText || "").length).catch(() => 0);
    if (len > 60) break;
    await page.waitForTimeout(250);
  }
  for (let i = 0; i < 24; i++) {
    const sk = await page.locator(".skeleton:visible").count().catch(() => 0);
    if (sk === 0) break;
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(250);
}
async function go(route, ms = 600) {
  await page.goto("about:blank");
  await page.goto(`${BASE}/#${route}`, { waitUntil: "domcontentloaded" });
  await settle(ms);
}
async function shot(name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
async function api(path, options = {}) {
  return page.evaluate(async ({ path, options }) => {
    const res = await fetch(path, {
      ...options,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
    });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }, { path, options });
}
const darkProbe = () => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const allowLight = (el) => el.closest("img,svg,canvas,video,.qr-frame,.twofa-qr,.qr-upload-preview,.tg-card,.sicbo-die,.playing-card,.table-card,.video-poker-card,.avatar,.game-art,.game-card-art,.quick-game-art,.slot-pay-glyph,.filter-chip.active,.segmented button.active");
  const light = [];
  for (const el of document.querySelectorAll("main *, header *, footer *, .admin-app *")) {
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05 || r.width < 2 || r.height < 2) continue;
    const bg = parse(cs.backgroundColor);
    if (!bg || bg.a < 0.55 || lum(bg) < 0.6) continue;
    if (allowLight(el)) continue;
    if (r.width * r.height < 2500) continue;
    light.push(`${el.tagName.toLowerCase()}.${String(el.className || "").split(/\s+/).slice(0, 2).join(".")} ${cs.backgroundColor} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const bodyBg = parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  return {
    bodyLum: +lum(bodyBg).toFixed(3),
    htmlBg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    light: light.slice(0, 5),
    headerH: Math.round(document.querySelector(".site-header")?.getBoundingClientRect().height || 0)
  };
};
async function darkCheck(label) {
  const r = await page.evaluate(darkProbe);
  check(`dark: ${label}`, r.bodyLum < 0.06 && r.light.length === 0 && r.overflow <= 1, JSON.stringify(r));
  return r;
}
const field = (label) => page.locator("label.field").filter({ hasText: label }).locator("input, textarea, select").first();

try {
  // ---------- 1. Guest public journey ----------------------------------------
  await go("/");
  await darkCheck("home guest");
  const homeH1 = (await page.locator("h1").first().innerText().catch(() => "")).replace(/\s+/g, " ");
  check("home hero visible", /Play beyond|More markets|Cricket, kabaddi/i.test(homeH1), homeH1.slice(0, 60));
  check("guest header shows Sign in + Join", (await page.getByRole("link", { name: /Sign in/i }).count()) > 0 && (await page.getByRole("link", { name: /Join 19X/i }).count()) > 0);
  await shot("01-home-guest");
  await page.getByRole("link", { name: /Sign in/i }).first().click();
  await page.waitForFunction(() => location.hash.startsWith("#/login"), null, { timeout: 5000 });
  await settle();
  check("header Sign in navigates to login", page.url().includes("#/login"));
  await darkCheck("login");
  await shot("02-login");
  await page.getByRole("link", { name: /Create an account/i }).click();
  await page.waitForFunction(() => location.hash.startsWith("#/register"), null, { timeout: 5000 });
  await settle();
  await darkCheck("register");

  // ---------- 2. Register as a real new player --------------------------------
  await page.getByPlaceholder("How should we call you?").fill("Dark QA");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Create password").fill(password);
  await page.getByPlaceholder("Repeat password").fill(password);
  const boxes = page.locator(".checkline input[type=checkbox]");
  await boxes.nth(1).check();
  await page.getByRole("button", { name: /Create account/i }).click();
  await page.waitForFunction(() => location.hash.startsWith("#/account"), null, { timeout: 9000 }).catch(() => null);
  await settle(700);
  check("registration lands in account", page.url().includes("#/account"), page.url());
  await darkCheck("account overview new user");
  await shot("03-account-new");

  // ---------- 3. Deposit: QR -> UTR -> admin verification --------------------
  await go("/account/deposit");
  await darkCheck("deposit form");
  const preset1000 = page.locator(".deposit-presets button").filter({ hasText: /1,000/ });
  if (await preset1000.count()) await preset1000.first().click();
  else await page.locator(".deposit-form input[type='number']").fill("1000");
  await page.getByRole("button", { name: /Get payment QR/i }).click();
  await page.waitForSelector(".qr-frame img", { timeout: 8000 });
  await page.waitForTimeout(500);
  const qrInfo = await page.evaluate(() => {
    const img = document.querySelector(".qr-frame img");
    const cs = getComputedStyle(img.closest(".qr-frame"));
    return { src: img?.getAttribute("src")?.slice(0, 24), frameBg: cs.backgroundColor, w: img?.naturalWidth };
  });
  check("deposit QR rendered from uploaded collection QR", qrInfo.src?.startsWith("data:image") && qrInfo.w > 100, JSON.stringify(qrInfo));
  const order = (await api("/api/deposits")).data.deposits[0];
  check("deposit order awaiting payment", order?.status === "pending" && Number(order.amount) === 1000, `${order?.reference}`);
  await shot("04-deposit-qr");
  const utr = `4${String(stamp).slice(-9)}01`;
  await page.locator(".qr-utr-form input").fill(utr);
  await page.getByRole("button", { name: /Submit UTR/i }).click();
  await page.waitForFunction(() => /Verifying your payment/i.test(document.body.innerText), null, { timeout: 8000 });
  check("UTR submitted enters verifying state", true, utr);
  await shot("05-deposit-verifying");
  const approveDeposit = await adminReq(`/api/admin/deposits/${order.id}/approve`, { method: "POST", body: JSON.stringify({ utr, paidAmount: 1000, note: "Dark E2E matched collection statement" }) });
  check("admin verifies deposit", approveDeposit.deposit?.stage === "credited" || approveDeposit.deposit?.status === "approved", JSON.stringify(approveDeposit.deposit?.stage));
  await page.waitForFunction(() => /Payment credited/i.test(document.querySelector(".qr-success, .qr-order")?.innerText || ""), null, { timeout: 16000 }).catch(() => null);
  await page.waitForTimeout(700);
  const creditedText = await page.locator(".qr-order").innerText().catch(() => "");
  check("deposit UI updates to credited without reload", (await page.locator(".qr-success").count()) === 1 && /credited/i.test(creditedText), creditedText.split("\n").slice(0, 4).join(" | "));
  const overviewAfterDeposit = (await api("/api/player/overview")).data;
  check("wallet credited ₹1,000", Math.abs(Number(overviewAfterDeposit.user.balance) - 1000) < 0.01, `balance=${overviewAfterDeposit.user.balance}`);
  await shot("06-deposit-credited");

  // ---------- 4. Play an original game through the UI -------------------------
  await go("/game/nova-fruits", 900);
  await darkCheck("game page Nova Fruits");
  const balanceBeforeSpin = Number((await api("/api/player/overview")).data.user.balance);
  const spinBtn = page.locator(".game-action").first();
  await spinBtn.waitFor({ timeout: 8000 });
  await spinBtn.click();
  await page.waitForFunction(() => /REELS SETTLED|BONUS COMPLETE|No paying line/i.test(document.body.innerText), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const balanceAfterSpin = Number((await api("/api/player/overview")).data.user.balance);
  const wagerAfterSpin = (await api("/api/withdrawals/config")).data.config.wagering;
  check("slot spin settles and affects wallet/wagering", balanceAfterSpin !== balanceBeforeSpin && wagerAfterSpin.wagered > 0, `balance ${balanceBeforeSpin} -> ${balanceAfterSpin}, wagered ${wagerAfterSpin.wagered}`);
  await shot("07-game-played");

  // ---------- 5. Sportsbook bet slip through the UI ---------------------------
  await go("/sports", 900);
  await darkCheck("sportsbook");
  const oddsRows = page.locator(".match-row");
  let picked = 0;
  for (let i = 0; i < Math.min(await oddsRows.count(), 6) && picked < 2; i++) {
    const btn = oddsRows.nth(i).locator(".match-odds .odds-btn:not(:disabled)").first();
    if (await btn.count()) {
      await btn.click();
      picked += 1;
      await page.waitForTimeout(350);
      if (picked < 2) {
        await page.locator(".bet-slip").getByRole("button", { name: /Close bet slip/i }).click();
        await page.waitForTimeout(300);
      }
    }
  }
  check("odds buttons add selections to bet slip", picked === 2, `picked=${picked}`);
  await page.waitForSelector(".bet-slip", { timeout: 6000 });
  const slipBg = await page.evaluate(() => getComputedStyle(document.querySelector(".bet-slip")).backgroundColor);
  const slipLum = await page.evaluate(() => {
    const m = getComputedStyle(document.querySelector(".bet-slip")).backgroundColor.match(/\d+/g).map(Number);
    return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
  });
  check("bet slip uses dark surface", slipLum < 0.2, `${slipBg}`);
  await page.locator("#slip-stake").fill("50");
  const placeBtn = page.locator(".bet-slip").getByRole("button", { name: /^Place/i }).first();
  const placeLabel = (await placeBtn.innerText()).trim();
  await placeBtn.click();
  await page.waitForFunction(() => /bets? placed|Bet placed|placed/i.test(document.querySelector(".toast-stack")?.innerText || ""), null, { timeout: 9000 }).catch(() => null);
  const bets = (await api("/api/player/bets")).data.bets || [];
  const newestBet = bets[0];
  check("sports bet placed from UI", Boolean(newestBet) && Number(newestBet.stake) === 50 && newestBet.type !== "system", `${placeLabel} | ${newestBet?.type} ₹${newestBet?.stake}`);
  await shot("08-bet-slip-placed");
  await page.locator(".bet-slip").getByRole("button", { name: /Close bet slip/i }).click().catch(() => null);
  await go("/account/bets");
  await darkCheck("my bets");
  check("placed bet visible in My bets", (await page.locator(".bet-card").count()) >= 1 && (await page.locator(".bet-card").first().innerText()).includes(String(newestBet?.id || "").slice(0, 8).toUpperCase()), `cards=${await page.locator(".bet-card").count()}`);
  await shot("09-my-bets");

  // ---------- 6. Withdrawal gate + KYC + full payout flow ---------------------
  await go("/account/withdraw");
  await page.waitForSelector(".wager-panel", { timeout: 8000 }).catch(() => null);
  await darkCheck("withdraw locked");
  const lockText = await page.locator(".site-main").innerText();
  check("withdrawals gated before wagering/KYC", /Bank withdrawal is locked|Wagering requirement/i.test(lockText) && (await page.locator(".withdrawal-form").count()) === 0, lockText.split("\n").filter((l) => /Required turnover|locked|Wagering/i.test(l)).slice(0, 2).join(" | "));
  await shot("10-withdraw-locked");

  await go("/account/verification");
  await darkCheck("verification form");
  await field("Full legal name").fill("Dark QA Player");
  await field("Date of birth").fill("1994-05-12");
  await field("Country").fill("India");
  await field("Residential address").fill("14 Meridian Street, Mumbai");
  await field("Document reference").fill("KYC-DARK-QA-01");
  await page.getByRole("button", { name: /Submit verification/i }).click();
  await page.waitForFunction(() => /pending/i.test(document.querySelector(".account-page-head")?.innerText || ""), null, { timeout: 8000 }).catch(() => null);
  check("KYC submitted from UI", /pending/i.test(await page.locator(".account-page-head").innerText()));
  await shot("11-kyc-pending");
  const kycQueue = await adminReq("/api/admin/compliance/kyc");
  const kycItem = kycQueue.verifications.find((v) => v.email === email);
  check("KYC visible in admin queue", Boolean(kycItem), kycItem?.id);
  await adminReq(`/api/admin/compliance/kyc/${kycItem.id}/approve`, { method: "POST", body: JSON.stringify({ note: "Dark E2E KYC approved" }) });

  // Complete remaining wagering at Limbo 1.2x (server-authoritative, 99% RTP)
  let rounds = 0;
  for (let i = 0; i < 160; i++) {
    const cfg = (await api("/api/withdrawals/config")).data.config.wagering;
    if (cfg.remaining <= 0) break;
    const play = await api("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 25, params: { target: 1.2 } }) });
    if (play.status !== 201) { check("limbo wager round", false, JSON.stringify(play.data).slice(0, 120)); break; }
    rounds += 1;
  }
  const wagerDone = (await api("/api/withdrawals/config")).data.config.wagering;
  check("3x wagering requirement completed", wagerDone.eligible === true && wagerDone.wagered >= wagerDone.required, `wagered ${wagerDone.wagered}/${wagerDone.required} in ${rounds} rounds`);
  await go("/account/withdraw");
  await settle(500);
  const unlocked = await page.locator(".site-main").innerText();
  check("withdraw form unlocks after KYC + wagering", (await page.locator(".withdrawal-form").count()) === 1 && /Unlocked/i.test(unlocked), unlocked.split("\n").filter((l) => /Unlocked|Available/i.test(l)).slice(0, 2).join(" | "));
  await shot("12-withdraw-unlocked");

  await field("Amount").fill("500");
  await field("Account holder name").fill("Dark QA Player");
  await field("Bank name").fill("State Bank of India");
  await field("IFSC code").fill("SBIN0001234");
  await field("Account number").fill("123456789012");
  await field("Confirm account number").fill("123456789012");
  await page.getByRole("button", { name: /Request withdrawal/i }).click();
  await page.waitForFunction(() => /Withdrawal requested|pending/i.test(document.querySelector(".toast-stack")?.innerText || document.body.innerText), null, { timeout: 9000 }).catch(() => null);
  await page.waitForTimeout(900);
  const wdList = (await api("/api/withdrawals")).data.requests;
  const wd = wdList.find((r) => r.status === "pending");
  check("bank withdrawal requested from UI", Boolean(wd) && Number(wd.amount) === 500 && wd.accountNumberMasked === "********9012", JSON.stringify({ id: wd?.id, status: wd?.status, masked: wd?.accountNumberMasked }));
  check("player UI shows masked account only", !JSON.stringify(wdList).includes("123456789012"));
  await shot("13-withdraw-pending");

  await adminReq(`/api/admin/compliance/withdrawals/${wd.id}/approve`, { method: "POST", body: JSON.stringify({ note: "Dark E2E payout approved" }) });
  const paid = await adminReq(`/api/admin/compliance/withdrawals/${wd.id}/paid`, { method: "POST", body: JSON.stringify({ paymentReference: `UTR-DARK-${stamp}` }) });
  check("admin marks withdrawal paid", paid.request?.status === "paid");
  await go("/account/withdraw");
  await settle(400);
  const paidText = await page.locator(".site-main").innerText();
  check("player sees paid withdrawal + bank ref", /paid/i.test(paidText) && /UTR-DARK-/.test(paidText) && /90\*{0,4}12|\*{8}9012/.test(paidText), paidText.split("\n").filter((l) => /paid|Bank ref|9012/i.test(l)).slice(0, 3).join(" | "));
  await shot("14-withdraw-paid");
  await go("/account/wallet");
  await darkCheck("wallet after payout");
  await shot("15-wallet-after-payout");

  // ---------- 7. Mobile real-user checks --------------------------------------
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await mctx.newPage();
  const mErrors = [];
  m.on("pageerror", (e) => mErrors.push(e.message.slice(0, 160)));
  async function mgo(route, ms = 500) {
    await m.goto("about:blank");
    await m.goto(`${BASE}/#${route}`, { waitUntil: "domcontentloaded" });
    await m.waitForTimeout(ms + 400);
    let quiet = 0;
    for (let i = 0; i < 24; i++) {
      const sk = await m.locator(".skeleton:visible").count().catch(() => 0);
      const len = await m.evaluate(() => (document.querySelector(".site-main")?.innerText || "").length).catch(() => 0);
      if (sk === 0 && len > 80) quiet += 1; else quiet = 0;
      if (quiet >= 2) break;
      await m.waitForTimeout(300);
    }
    await m.waitForTimeout(250);
  }
  async function mDark(label) {
    const r = await m.evaluate(darkProbe);
    check(`dark mobile: ${label}`, r.bodyLum < 0.06 && r.light.length === 0 && r.overflow <= 1, JSON.stringify(r));
  }
  await mgo("/");
  await mDark("home guest");
  const mHeader = await m.evaluate(() => {
    const box = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display === "none" || r.width === 0 ? null : { x: Math.round(r.left), r: Math.round(r.right), y: Math.round(r.top), b: Math.round(r.bottom) }; };
    return { logo: box(".logo"), menu: box(".mobile-menu-btn"), login: box(".header-login"), join: box(".header-join"), slip: box(".slip-trigger") };
  });
  const headerFits = mHeader.menu && mHeader.logo && mHeader.slip && mHeader.menu.x >= 0 && mHeader.slip.r <= 390 && mHeader.join && mHeader.join.r <= 390 && mHeader.logo.r <= mHeader.join.x;
  check("mobile guest header fits one row", Boolean(headerFits), JSON.stringify(mHeader));
  const mNav = await m.evaluate(() => [...document.querySelectorAll(".mobile-bottom-nav a, .mobile-bottom-nav button")].map((a) => a.innerText.trim().replace(/\s+/g, " ")));
  check("mobile bottom nav has 5 items", mNav.length === 5, mNav.join(", "));
  await m.locator(".mobile-menu-btn").click();
  await m.waitForTimeout(400);
  const drawerOpen = await m.evaluate(() => { const d = document.querySelector(".mobile-drawer"); return d ? { open: document.querySelector(".mobile-drawer-backdrop")?.classList.contains("open"), x: Math.round(d.getBoundingClientRect().left), bg: getComputedStyle(d).backgroundColor, w: Math.round(d.getBoundingClientRect().width) } : null; });
  check("mobile menu drawer opens dark", drawerOpen?.open && drawerOpen.x >= 0 && drawerOpen.w > 200, JSON.stringify(drawerOpen));
  await m.screenshot({ path: `${OUT}/16-mobile-drawer.png` });
  await m.locator(".mobile-drawer-backdrop").click({ position: { x: 380, y: 400 } }).catch(() => null);
  await m.screenshot({ path: `${OUT}/17-mobile-home.png` });
  await mgo("/casino", 900);
  await mDark("casino");
  await mgo("/sports", 900);
  await mDark("sports");
  await mgo("/login", 700);
  await mDark("login");
  await m.getByPlaceholder("you@example.com").fill(email);
  await m.getByPlaceholder("Your password").fill(password);
  await m.getByRole("button", { name: /^Sign in/i }).click();
  await m.waitForFunction(() => location.hash.startsWith("#/account"), null, { timeout: 9000 }).catch(() => null);
  await m.waitForTimeout(1200);
  check("mobile login succeeds", m.url().includes("#/account"), m.url());
  await mDark("account");
  await m.screenshot({ path: `${OUT}/18-mobile-account.png` });
  const mAcctLayout = await m.evaluate(() => {
    const hero = document.querySelector(".account-hero");
    const tabs = document.querySelector(".account-nav-card");
    const main = document.querySelector(".account-main");
    const nav = document.querySelector(".mobile-bottom-nav");
    return {
      heroH: Math.round(hero?.getBoundingClientRect().height || 0),
      tabsBottom: Math.round(tabs?.getBoundingClientRect().bottom || 0),
      contentTop: Math.round(main?.getBoundingClientRect().top || 0),
      navTop: Math.round(nav?.getBoundingClientRect().top || 9999)
    };
  });
  check("mobile account chrome is compact (content starts early)", mAcctLayout.heroH > 0 && mAcctLayout.heroH <= 150 && mAcctLayout.contentTop <= 260, JSON.stringify(mAcctLayout));
  const mNavUser = await m.evaluate(() => [...document.querySelectorAll(".mobile-bottom-nav a, .mobile-bottom-nav button")].map((a) => a.innerText.trim().replace(/\s+/g, " ")));
  const mAcct = await m.evaluate(() => { const e = document.querySelector(".account-trigger"); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), r: Math.round(r.right), display: getComputedStyle(e).display }; });
  check("mobile logged-in header swaps to account, fits", Boolean(mAcct && mAcct.r <= 390 && mAcct.display !== "none"), JSON.stringify(mAcct));
  console.log("mobile nav (user):", mNavUser.join(" | "));
  await mgo("/account/deposit");
  await m.waitForSelector(".deposit-form", { timeout: 9000 });
  await m.waitForTimeout(400);
  await mDark("deposit");
  const mDepositOrder = await m.evaluate(() => {
    const form = document.querySelector(".deposit-form-panel")?.getBoundingClientRect();
    const pay = document.querySelector(".deposit-payment")?.getBoundingClientRect();
    const balance = document.querySelector(".deposit-balance");
    return { formTop: Math.round(form?.top || 0), payTop: Math.round(pay?.top || 0), balanceVisible: Boolean(balance && getComputedStyle(balance).display !== "none") };
  });
  check("mobile deposit asks for amount before QR", mDepositOrder.formTop > 0 && mDepositOrder.formTop < mDepositOrder.payTop && !mDepositOrder.balanceVisible, JSON.stringify(mDepositOrder));
  await m.screenshot({ path: `${OUT}/19-mobile-deposit.png` });
  await mgo("/account/withdraw");
  await m.waitForSelector(".wager-panel", { timeout: 9000 });
  await mDark("withdraw");
  await m.screenshot({ path: `${OUT}/20-mobile-withdraw.png` });
  await mgo("/game/nova-fruits");
  await m.waitForSelector(".game-action", { timeout: 9000 });
  await mDark("game");
  const mSpin = await m.evaluate(() => { const r = document.querySelector(".game-action")?.getBoundingClientRect(); return { top: Math.round(r?.top || 0), bottom: Math.round(r?.bottom || 0), vh: window.innerHeight }; });
  check("mobile game spin button visible without deep scroll", mSpin.top > 0 && mSpin.top < mSpin.vh, JSON.stringify(mSpin));
  await m.screenshot({ path: `${OUT}/21-mobile-game.png` });
  check("mobile has no page errors", mErrors.length === 0, mErrors.join("; "));
  await mctx.close();

  // ---------- 8. Errors -------------------------------------------------------
  check("desktop has no runtime page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join("; "));
  const real404 = badResponses.filter((x) => !/favicon|\.map|\.well-known/.test(x));
  check("no failing API/page responses (non-favicon)", real404.length === 0, [...new Set(real404)].slice(0, 5).join("; "));
  console.log("console errors:", consoleErrors.length, consoleErrors.slice(0, 5));
  console.log("4xx responses:", [...new Set(badResponses)].slice(0, 8));
} catch (error) {
  check("E2E script completed without exception", false, error.stack || error.message);
} finally {
  const failed = checks.filter((c) => !c.pass);
  const report = { ranAt: new Date().toISOString(), email, total: checks.length, passed: checks.length - failed.length, failed: failed.length, checks };
  writeFileSync(`${OUT}/e2e-report.json`, JSON.stringify(report, null, 2));
  console.log(`\nSUMMARY ${report.passed}/${report.total} passed | failed=${report.failed}`);
  if (failed.length) console.log("FAILED:", failed.map((f) => `${f.name} (${f.detail})`).join(" || "));
  await browser.close();
  if (failed.length) process.exitCode = 1;
}
