import { mkdirSync } from "node:fs";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const firebaseKey = "AIzaSyDwOe2YCKvrhzuxwQnSD_XEF7g23_8iOf8";
const stamp = Date.now();
const email = `firebase.ui.${stamp}@qa.19xbet365.com`;
const password = "Firebase#2026";
let firebaseUser = null;
const checks = [];
const consoleErrors = [];
const pageErrors = [];
const httpErrors = [];
const trackHttp = (p) => p.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
const evidenceDir = "capture/firebase-audit";
mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });

function check(name, pass, detail) {
  checks.push({ name, pass, detail });
  if (!pass) throw new Error(`${name}: ${detail}`);
}

try {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${firebaseKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  firebaseUser = await res.json();
  check("Firebase UI test identity created", res.status === 200, res.status);

  // Provision the local player record from the new Firebase identity (first-time
  // exchange is covered by firebase-smoke.mjs). The browser journey below then
  // exercises the returning-player sign-in path without an expected 401 probe.
  const provision = await fetch("http://127.0.0.1:4000/api/auth/firebase", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: firebaseUser.idToken })
  });
  check("Firebase identity provisioned for returning sign-in", provision.status === 201, provision.status);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  trackHttp(page);

  await page.goto("http://localhost:4000/#/login", { waitUntil: "networkidle" });
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Your password").fill(password);
  await page.getByRole("button", { name: /^Sign in/i }).click();
  await page.waitForURL(/#\/account/, { timeout: 15000 });
  await page.getByText("Deposit first to start playing.").waitFor({ timeout: 20000 });
  const accountText = await page.locator(".account-page").innerText();
  check("Firebase email/password signs into the player app", /player dashboard/i.test(accountText), accountText.slice(0, 120));
  check("No email verification banner is shown", !/verify your email/i.test(accountText) && (await page.locator(".verify-banner").count()) === 0, "no banner");
  check("Empty wallet deposit prompt is shown", /Deposit first to start playing/.test(accountText), accountText.match(/Deposit first[^\n]*/)?.[0] || "");
  await page.screenshot({ path: `${evidenceDir}/01-firebase-account.jpeg`, type: "jpeg", quality: 86 });

  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText(/PLAYER DASHBOARD/i).first().waitFor({ timeout: 20000 });
  const restoredText = await page.locator(".account-page").innerText();
  check("Firebase session restores after the server session ends", /player dashboard/i.test(restoredText), restoredText.slice(0, 90));

  await page.goto("http://localhost:4000/#/account/deposit", { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const depositText = await page.locator("body").innerText();
  check("Deposit page has no email verification gate", !/verify your email/i.test(depositText) && (await page.locator(".verify-banner").count()) === 0, "no gate");
  await page.screenshot({ path: `${evidenceDir}/02-firebase-deposit-open.jpeg`, type: "jpeg", quality: 86 });
  await context.close();

  const signupEmail = `firebase.signup.${stamp}@qa.19xbet365.com`;
  const signupPassword = "Firebase#2026";
  const signupContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const signupPage = await signupContext.newPage();
  signupPage.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  signupPage.on("pageerror", (error) => pageErrors.push(error.message));
  trackHttp(signupPage);
  await signupPage.goto("http://localhost:4000/#/register", { waitUntil: "networkidle" });
  await signupPage.getByPlaceholder("How should we call you?").fill("Firebase Signup QA");
  await signupPage.getByPlaceholder("you@example.com").fill(signupEmail);
  await signupPage.getByPlaceholder("Create password").fill(signupPassword);
  await signupPage.getByPlaceholder("Repeat password").fill(signupPassword);
  await signupPage.getByLabel(/I am 18 or older/i).check();
  await signupPage.getByRole("button", { name: /Create account/i }).click();
  await signupPage.waitForURL(/#\/account/, { timeout: 20000 });
  await signupPage.locator(".account-page .account-hero h1").waitFor({ timeout: 20000 });
  const signupText = await signupPage.locator(".account-page").innerText();
  check("Firebase registration creates a player session", /Firebase Signup QA/.test(signupText), signupText.slice(0, 100));
  check("New Firebase registration has no verification gate", !/verify your email/i.test(signupText) && (await signupPage.locator(".verify-banner").count()) === 0, "no banner");
  await signupPage.screenshot({ path: `${evidenceDir}/03-firebase-signup.jpeg`, type: "jpeg", quality: 86 });
  await signupContext.close();
  const cleanup = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${firebaseKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: signupEmail, password: signupPassword, returnSecureToken: true })
  });
  const cleanupUser = await cleanup.json();
  if (cleanup.ok && cleanupUser.idToken) {
    await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${firebaseKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: cleanupUser.idToken })
    });
  }

  const legacy = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const legacyPage = await legacy.newPage();
  legacyPage.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  legacyPage.on("pageerror", (error) => pageErrors.push(error.message));
  trackHttp(legacyPage);
  await legacyPage.goto("http://localhost:4000/#/login", { waitUntil: "networkidle" });
  await legacyPage.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
  await legacyPage.getByPlaceholder("Your password").fill("19X#2026");
  await legacyPage.getByRole("button", { name: /^Sign in/i }).click();
  await legacyPage.waitForURL(/#\/account/, { timeout: 15000 });
  await legacyPage.getByText(/PLAYER DASHBOARD/i).first().waitFor({ timeout: 20000 });
  const legacyText = await legacyPage.locator(".account-page").innerText();
  check("Seeded password login still works", /player dashboard/i.test(legacyText), legacyText.slice(0, 80));
  check("Seeded account has no verification banner", !/verify your email/i.test(legacyText), "no banner");
  await legacy.close();

  const pass = checks.every((item) => item.pass) && consoleErrors.length === 0 && pageErrors.length === 0;
  console.log(JSON.stringify({ checks, consoleErrors, pageErrors, httpErrors, pass }, null, 2));
  if (!pass) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ checks, consoleErrors, pageErrors, httpErrors, pass: false, error: String(error) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  if (firebaseUser?.idToken) {
    await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${firebaseKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: firebaseUser.idToken })
    }).catch(() => {});
  }
}
