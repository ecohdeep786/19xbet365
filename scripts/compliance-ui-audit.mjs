import crypto from "node:crypto";
import { ensureCollectionQr } from "./test-qr.mjs";
import { mkdirSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const OUT = "C:/Users/Administrator/19xbet365/capture/compliance-audit";
mkdirSync(OUT, { recursive: true });
const BASE = "http://127.0.0.1:4000";
const stamp = Date.now();
const email = `compliance.${stamp}@19xbet365.test`;
const password = "Compliance#2026";
const utrBase = String(stamp).slice(-9);
const depositUtr = `5${utrBase}01`;
const webhookSecret = process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret";
const checks = [];
const errors = [];
const check = (name, pass, detail = "") => { checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 240) }); if (!pass) console.log("FAIL", name, detail); };

function apiClient() {
  let cookie = "";
  async function req(path, options = {}) {
    const res = await fetch(BASE + path, { ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } });
    for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    if (!res.ok) throw new Error(`${res.status} ${path}: ${JSON.stringify(data)}`);
    return data;
  }
  return { req };
}

const b = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
p.on("pageerror", (e) => errors.push(e.message));
async function login(emailValue, passwordValue) {
  await p.context().clearCookies();
  await p.goto(`${BASE}/?reload=${Date.now()}#/login`, { waitUntil: "networkidle" });
  await p.getByPlaceholder("you@example.com").fill(emailValue);
  await p.getByPlaceholder("Your password").fill(passwordValue);
  await p.getByRole("button", { name: /^Sign in/i }).click();
  await p.waitForFunction(() => !window.location.hash.includes("/login"), null, { timeout: 15000 });
  await p.waitForTimeout(500);
}

try {
  // API setup: fresh player with a verified QR deposit. No KYC or wagering step.
  await ensureCollectionQr(BASE);
  const player = apiClient();
  await player.req("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password, displayName: "Compliance QA" }) });
  const order = await player.req("/api/deposits", { method: "POST", body: JSON.stringify({ amount: 1000 }) });
  const raw = JSON.stringify({ eventId: `compliance-${stamp}`, reference: order.deposit.reference, utr: depositUtr, amount: 1000, currency: "INR" });
  const signature = crypto.createHmac("sha256", webhookSecret).update(raw).digest("hex");
  const wh = await fetch(`${BASE}/api/deposits/qr/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-19x-signature": signature }, body: raw });
  check("QR webhook credits deposit", wh.status === 200, wh.status);

  // Player requests bank withdrawal through the UI immediately after the deposit.
  await login(email, password);
  await p.goto(`${BASE}/#/account/withdraw`, { waitUntil: "networkidle" });
  await p.waitForSelector(".withdrawal-form", { timeout: 20000 });
  const withdrawText = await p.locator(".account-main").innerText();
  check("withdraw form opens without KYC or wagering", /Admin approval required/i.test(withdrawText) && !/KYC|Wagering/i.test(withdrawText));
  await p.getByLabel(/^Amount/).fill("500");
  await p.getByLabel(/Account holder name/i).fill("Compliance QA");
  await p.getByLabel(/Bank name/i).fill("HDFC Bank");
  await p.getByLabel(/^Account number/i).fill("998877665544");
  await p.getByLabel(/^Confirm account number/i).fill("998877665544");
  await p.getByLabel(/IFSC code/i).fill("HDFC0001234");
  await p.getByLabel(/UPI ID/i).fill("compliance.qa@upi");
  await p.getByRole("button", { name: /Request withdrawal/i }).click();
  await p.locator(".account-main .data-table tbody tr").first().waitFor({ timeout: 20000 });
  const afterRequest = await p.locator(".account-main").innerText();
  check("withdrawal requested via UI", /pending/i.test(afterRequest) && /5544/.test(afterRequest) && !afterRequest.includes("998877665544"));
  await p.screenshot({ path: `${OUT}/01-withdraw-pending.jpeg` });

  // Admin sees full bank details, approves, and marks paid.
  await login("admin@19xbet365.test", "19X#2026");
  await p.goto(`${BASE}/#/admin/compliance`, { waitUntil: "networkidle" });
  const row = p.locator(".compliance-row").filter({ hasText: email }).first();
  await row.waitFor({ timeout: 20000 });
  await p.getByRole("heading", { name: "Bank withdrawals" }).waitFor({ timeout: 20000 });
  const adminText = await p.locator(".admin-main").innerText().catch(() => p.locator("body").innerText());
  check("admin bank withdrawals page has no KYC review", !/KYC review/i.test(adminText) && /Bank withdrawals|Withdrawal requests/i.test(adminText));
  const rowText = await row.innerText();
  check("admin bank details are masked by default", rowText.includes("Compliance QA") && rowText.includes("HDFC Bank") && rowText.includes("5544") && !rowText.includes("998877665544") && !rowText.includes("compliance.qa@upi"));
  await row.getByRole("button", { name: /Reveal bank details/i }).click();
  await p.waitForSelector(".modal");
  await p.locator(".modal").getByPlaceholder(/Verifying payout account/i).fill("QA payout verification");
  await p.locator(".modal").getByRole("button", { name: /Reveal details/i }).click();
  await p.getByText("998877665544").first().waitFor({ timeout: 15000 });
  const revealedRowText = await p.locator(".compliance-row").filter({ hasText: email }).first().innerText();
  check("admin sees complete bank details after audited reveal", revealedRowText.includes("998877665544") && revealedRowText.includes("HDFC0001234") && revealedRowText.includes("compliance.qa@upi"));
  await p.screenshot({ path: `${OUT}/02-admin-withdrawal-review.jpeg` });
  await p.locator(".compliance-row").filter({ hasText: email }).first().getByRole("button", { name: /^Approve$/ }).click();
  await p.locator(".compliance-row").filter({ hasText: email }).first().getByRole("button", { name: /Mark paid/i }).click();
  await p.waitForSelector(".modal");
  await p.locator(".modal").getByPlaceholder(/UTR \/ bank reference/i).fill(`UTR-COMP-${stamp}`);
  await p.locator(".modal").getByRole("button", { name: /Record bank payment/i }).click();
  await p.waitForFunction((value) => [...document.querySelectorAll(".compliance-row")].some((el) => el.innerText.includes(value) && /\bpaid\b/i.test(el.innerText)), email, { timeout: 15000 });
  check("admin marks withdrawal paid", true);
  await p.screenshot({ path: `${OUT}/03-admin-withdrawal-paid.jpeg` });

  // Player sees final paid history.
  await login(email, password);
  await p.goto(`${BASE}/#/account/withdraw`, { waitUntil: "networkidle" });
  await p.getByText(`UTR-COMP-${stamp}`).waitFor({ timeout: 20000 });
  const finalText = await p.locator(".account-main").innerText();
  check("player sees paid withdrawal", /paid/i.test(finalText) && finalText.includes(`UTR-COMP-${stamp}`));
  await p.screenshot({ path: `${OUT}/04-player-withdraw-paid.jpeg` });
  check("no console errors", errors.length === 0, errors.slice(0, 4).join(" | "));
  const pass = checks.every((item) => item.pass) && errors.length === 0;
  console.log(JSON.stringify({ pass, checks, errors: errors.slice(0, 5) }, null, 2));
  if (!pass) process.exitCode = 1;
} catch (error) {
  console.error(error.stack || error.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
