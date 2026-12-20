import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, pool } = await import("../backend/src/db.js");
const { totpCode } = await import("../backend/src/lib/totp.js");

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/two-factor";
mkdirSync(OUT, { recursive: true });
const EMAIL = "theo.martin@example.com";
const PASSWORD = "19X#2026";

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 140)}` : ""}`);
};

async function resetAccount() {
  await query(
    "UPDATE accounts SET two_factor_enabled = false, totp_secret_encrypted = NULL, totp_recovery_hashes = '[]'::jsonb, totp_confirmed_at = NULL WHERE email = $1",
    [EMAIL]
  );
}

const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() !== "error") return;
  const source = message.location()?.url || "";
  if (source.includes("/api/auth/2fa/verify")) return; // intentional wrong-code check below
  errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => errors.push(`page: ${error.message}`));

async function signIn(email, password) {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Your password").fill(password);
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForTimeout(900);
}

try {
  await resetAccount();
  await signIn(EMAIL, PASSWORD);
  await page.waitForURL(/\/account/, { timeout: 15000 });
  await page.goto(`${BASE}/#/account/security`, { waitUntil: "networkidle" });
  await page.waitForSelector(".twofa-card", { timeout: 15000 });
  check("security page shows two-factor card", /Two-factor authentication/i.test(await page.locator(".twofa-card").innerText()) && /Off/i.test(await page.locator(".twofa-card").innerText()));
  await page.getByRole("button", { name: /Set up authenticator/i }).click();
  await page.waitForSelector(".twofa-qr", { timeout: 10000 });
  const qrSrc = await page.locator(".twofa-qr").getAttribute("src");
  const secret = (await page.locator(".twofa-secret").innerText()).trim();
  check("authenticator QR and setup key are shown", String(qrSrc).startsWith("data:image/png;base64,") && /^[A-Z2-7]{24,}$/.test(secret), secret.slice(0, 12));
  await page.screenshot({ path: `${OUT}/01-security-setup.png`, fullPage: false });
  await page.getByPlaceholder("123456", { exact: true }).fill(totpCode(secret));
  await page.getByRole("button", { name: /Verify & enable 2FA/i }).click();
  await page.waitForSelector(".twofa-code-grid", { timeout: 10000 });
  const recoveryCodes = await page.locator(".twofa-code-grid code").allInnerTexts();
  check("enabling 2FA shows 8 one-time recovery codes", recoveryCodes.length === 8 && recoveryCodes.every((code) => /^[A-F0-9]{5}-[A-F0-9]{5}$/.test(code)), recoveryCodes[0]);
  await page.screenshot({ path: `${OUT}/02-security-recovery-codes.png`, fullPage: false });
  await page.getByRole("button", { name: /I have saved them/i }).click();
  await page.waitForTimeout(300);
  check("two-factor card shows Enabled state", /Enabled/i.test(await page.locator(".twofa-card").innerText()));

  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await signIn(EMAIL, PASSWORD);
  await page.waitForSelector(".twofa-login-note", { timeout: 10000 });
  check("login shows authenticator challenge step", /Confirm it's you/i.test(await page.locator("body").innerText()) && /authenticator or recovery code/i.test(await page.locator("body").innerText()));
  await page.getByPlaceholder(/123456 or/).fill("000000");
  await page.getByRole("button", { name: /Verify & sign in/i }).click();
  await page.waitForTimeout(800);
  check("incorrect code is rejected in the login form", /not valid/i.test(await page.locator(".form-error").innerText()));
  await page.screenshot({ path: `${OUT}/03-login-two-factor.png`, fullPage: false });
  await page.getByPlaceholder(/123456 or/).fill(totpCode(secret));
  await page.getByRole("button", { name: /Verify & sign in/i }).click();
  await page.waitForURL(/\/account/, { timeout: 15000 });
  const me = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user);
  check("correct authenticator code signs in to the account", me?.email === EMAIL);

  await page.goto(`${BASE}/#/account/security`, { waitUntil: "networkidle" });
  await page.waitForSelector(".twofa-card", { timeout: 15000 });
  await page.getByRole("button", { name: /^Disable 2FA$/i }).click();
  await page.getByPlaceholder(/123456 or/).fill(totpCode(secret));
  await page.getByRole("button", { name: /^Disable 2FA$/i }).click();
  await page.waitForTimeout(900);
  check("disable 2FA from security page returns to Off", /Off/i.test(await page.locator(".twofa-card").innerText()) && !/Enabled/i.test(await page.locator(".twofa-card").innerText()));
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await signIn(EMAIL, PASSWORD);
  await page.waitForURL(/\/account/, { timeout: 15000 });
  check("password-only sign-in works again after disabling", !/Confirm it's you/i.test(await page.locator("body").innerText()));
  check("no browser console or page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (error) {
  check("2FA UI script completed", false, String(error).slice(0, 280));
  await page.screenshot({ path: `${OUT}/error-state.png`, fullPage: false }).catch(() => null);
} finally {
  await resetAccount().catch(() => null);
  await browser.close();
  await pool.end().catch(() => null);
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
writeFileSync(`${OUT}/report.json`, JSON.stringify({ generatedAt: new Date().toISOString(), total: checks.length, passed: checks.length - failed.length, failed: failed.map((item) => item.name), checks, errors }, null, 2));
if (failed.length || errors.length) process.exit(1);
