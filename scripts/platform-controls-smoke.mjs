import crypto from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "file:///C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const OUT = "C:/Users/Administrator/19xbet365/capture/platform-controls";
mkdirSync(OUT, { recursive: true });
const DATABASE_URL = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/astra_play";
const WEBHOOK_SECRET = process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret";
const stamp = Date.now();
const requireBackend = createRequire("C:/Users/Administrator/19xbet365/backend/package.json");
const { Client } = requireBackend("pg");

const checks = [];
const errors = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 220) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 130)}` : ""}`);
};

function client() {
  let cookie = "";
  async function req(path, options = {}) {
    const res = await fetch(BASE + path, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(options.headers || {})
      }
    });
    for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }
  return { req, resetCookie: () => { cookie = ""; } };
}

const db = new Client({ connectionString: DATABASE_URL });
await db.connect();
const master = client();
let originalSettings = {};
const restoreKeys = ["maintenanceMode", "registrationsEnabled", "maxGameStake"];

async function setSetting(key, value) {
  return master.req(`/api/admin/settings/${encodeURIComponent(key)}`, { method: "PATCH", body: JSON.stringify({ value }) });
}

let browser;
try {
  // Capture original settings so the test always restores platform state.
  const loginMaster = await master.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@19xbet365.test", password: "19X#2026" }) });
  check("master admin signs in", loginMaster.status === 200 && loginMaster.data.user?.role === "master_admin", loginMaster.data.user?.role);
  const settingsResponse = await master.req("/api/admin/settings");
  originalSettings = Object.fromEntries((settingsResponse.data.settings || []).map((row) => [row.key, row.value]));
  for (const key of restoreKeys) check(`setting ${key} exists`, key in originalSettings, originalSettings[key]);

  const player = client();
  const playerLogin = await player.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" }) });
  check("seeded player signs in", playerLogin.status === 200, playerLogin.data.user?.balance);
  const playerId = playerLogin.data.user?.id;
  const bootstrapData = await player.req("/api/bootstrap");
  const publicMatches = await player.req("/api/matches");
  const footballCount = bootstrapData.data.sports?.find((sport) => sport.slug === "football")?.count;
  const openFootball = publicMatches.data.matches.filter((match) => match.sport === "football" && match.status !== "finished").length;
  check("bootstrap sport counts match open fixtures", footballCount === openFootball && Number(footballCount) < 100, `${footballCount} vs ${openFootball}`);

  // Invalid identifiers must return 400/404, never a DB SQLSTATE 500.
  const badUuid = await player.req("/api/deposits/undefined");
  check("invalid deposit UUID returns 400 invalid_identifier", badUuid.status === 400 && badUuid.data.error === "invalid_identifier", `${badUuid.status} ${JSON.stringify(badUuid.data)}`);
  const badSupport = await player.req("/api/player/support/not-a-uuid");
  check("invalid support UUID returns 400 invalid_identifier", badSupport.status === 400 && badSupport.data.error === "invalid_identifier", `${badSupport.status}`);

  // Settings validation and locked controls.
  const badBool = await setSetting("maintenanceMode", "yes");
  check("non-boolean maintenanceMode is rejected", badBool.status === 400, badBool.status);
  const lockedRg = await master.req("/api/admin/settings/responsibleGaming", { method: "PATCH", body: JSON.stringify({ value: "disabled" }) });
  check("responsibleGaming cannot be disabled", lockedRg.status === 403 && lockedRg.data.error === "responsible_gaming_locked", lockedRg.status);
  const badRetention = await master.req("/api/admin/settings/auditRetentionDays", { method: "PATCH", body: JSON.stringify({ value: 30 }) });
  check("auditRetentionDays below 365 is rejected", badRetention.status === 400, badRetention.status);

  // Maintenance mode blocks gameplay and money writes while browsing stays up.
  const maintenanceOn = await setSetting("maintenanceMode", true);
  check("master can enable maintenance mode", maintenanceOn.status === 200, maintenanceOn.status);
  const bootMaint = await player.req("/api/bootstrap");
  check("bootstrap exposes maintenanceMode flag", bootMaint.data.maintenanceMode === true, bootMaint.data.maintenanceMode);
  const blockedPlay = await player.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 10, params: { target: 2 } }) });
  check("maintenance blocks game play with 503", blockedPlay.status === 503 && blockedPlay.data.error === "maintenance_mode", `${blockedPlay.status} ${blockedPlay.data.error}`);
  const blockedDeposit = await player.req("/api/deposits", { method: "POST", body: JSON.stringify({ amount: 100 }) });
  check("maintenance blocks deposit order creation", blockedDeposit.status === 503 && blockedDeposit.data.error === "maintenance_mode", `${blockedDeposit.status}`);
  const liveDuringMaint = await player.req("/api/live");
  check("read-only live feed remains available during maintenance", liveDuringMaint.status === 200, liveDuringMaint.status);
  const loginDuringMaint = await client().req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" }) });
  check("sign-in remains available during maintenance", loginDuringMaint.status === 200, loginDuringMaint.status);
  const maintenanceOff = await setSetting("maintenanceMode", false);
  check("master can disable maintenance mode", maintenanceOff.status === 200, maintenanceOff.status);
  const playAfterMaint = await player.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 10, params: { target: 2 } }) });
  check("gameplay resumes after maintenance", playAfterMaint.status === 201, playAfterMaint.status);

  // Registration toggle enforcement.
  const regClosed = await setSetting("registrationsEnabled", false);
  check("master can pause registrations", regClosed.status === 200, regClosed.status);
  const blockedRegister = await client().req("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email: `blocked.${stamp}@19xbet365.test`, password: "Controls#2026", displayName: "Blocked User" })
  });
  check("paused registrations reject new accounts", blockedRegister.status === 403 && blockedRegister.data.error === "registrations_disabled", `${blockedRegister.status} ${blockedRegister.data.error}`);
  const regOpen = await setSetting("registrationsEnabled", originalSettings.registrationsEnabled);
  check("registration setting restored", regOpen.status === 200, regOpen.status);

  // Max game stake enforcement and token wording.
  const stakeClosed = await setSetting("maxGameStake", 100);
  check("master can set maxGameStake", stakeClosed.status === 200, stakeClosed.status);
  const overStake = await player.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 101, params: { target: 2 } }) });
  check("stake above maxGameStake is rejected", overStake.status === 400 && /₹100|100/.test(overStake.data.message || ""), `${overStake.status} ${overStake.data.message}`);
  const atStake = await player.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 100, params: { target: 2 } }) });
  check("stake equal to maxGameStake is accepted", atStake.status === 201, atStake.status);
  const stakeRestored = await setSetting("maxGameStake", originalSettings.maxGameStake);
  check("maxGameStake restored", stakeRestored.status === 200, stakeRestored.status);

  // Financial segregation: branch admin cannot mint tokens, view credits, or QR events.
  const branchAdmin = client();
  const branchLogin = await branchAdmin.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin.mercer@19xbet365.test", password: "19X#2026" }) });
  check("branch admin signs in", branchLogin.status === 200 && branchLogin.data.user?.role === "admin", branchLogin.data.user?.role);
  const branchCreditsList = await branchAdmin.req("/api/admin/credits");
  check("branch admin cannot list credit adjustments", branchCreditsList.status === 403, branchCreditsList.status);
  const branchCreditPost = await branchAdmin.req(`/api/admin/accounts/${playerId}/credits`, { method: "POST", body: JSON.stringify({ amount: 500, reason: "unauthorized test adjustment" }) });
  check("branch admin cannot adjust player tokens", branchCreditPost.status === 403, `${branchCreditPost.status} ${branchCreditPost.data.error}`);
  check("branch admin has no credits.adjust permission", !(branchLogin.data.user?.permissions || []).includes("credits.adjust"), (branchLogin.data.user?.permissions || []).filter((p) => p.startsWith("credits")).join(","));
  const branchEvents = await branchAdmin.req("/api/admin/deposits/events");
  check("branch admin cannot view QR reconciliation events", branchEvents.status === 403, branchEvents.status);

  // Responsible-play runtime controls on a fresh player.
  const realityEmail = `reality.${stamp}@19xbet365.test`;
  const realityPlayer = client();
  const realityReg = await realityPlayer.req("/api/auth/register", { method: "POST", body: JSON.stringify({ email: realityEmail, password: "Controls#2026", displayName: "Reality Check QA" }) });
  check("fresh QA player registers", realityReg.status === 201, realityReg.status);
  const realityId = realityReg.data.user?.id;
  const setLimits = await realityPlayer.req("/api/player/responsible", {
    method: "PATCH",
    body: JSON.stringify({ realityCheckMinutes: 1, sessionLimitMinutes: 0, dailyBetLimit: null })
  });
  check("player saves reality-check limit", setLimits.status === 200 && setLimits.data.limits?.reality_check_minutes === 1, setLimits.data.limits?.reality_check_minutes);
  await db.query("UPDATE responsible_limits SET last_reality_check_at = now() - interval '2 minutes' WHERE account_id = $1", [realityId]);
  const dueStatus = await realityPlayer.req("/api/player/session-status");
  check("session status reports reality check due", dueStatus.status === 200 && dueStatus.data.session?.realityCheckDue === true, JSON.stringify(dueStatus.data.session));
  const gatedPlay = await realityPlayer.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 10, params: { target: 2 } }) });
  check("server blocks wagering until reality check is confirmed", gatedPlay.status === 403 && gatedPlay.data.error === "reality_check_due", `${gatedPlay.status} ${gatedPlay.data.error}`);
  const confirmReality = await realityPlayer.req("/api/player/reality-check", { method: "POST" });
  check("reality check confirmation clears the gate", confirmReality.status === 200 && confirmReality.data.session?.realityCheckDue === false, confirmReality.status);
  const afterRealityPlay = await realityPlayer.req("/api/games/limbo-velocity/play", { method: "POST", body: JSON.stringify({ stake: 10, params: { target: 2 } }) });
  check("wager reaches balance check after reality check", afterRealityPlay.status === 400 && afterRealityPlay.data.error === "insufficient_balance", `${afterRealityPlay.status} ${afterRealityPlay.data.error}`);

  const limitPatch = await realityPlayer.req("/api/player/responsible", {
    method: "PATCH",
    body: JSON.stringify({ realityCheckMinutes: 60, sessionLimitMinutes: 1, dailyBetLimit: null })
  });
  check("player saves session limit", limitPatch.status === 200 && limitPatch.data.limits?.session_limit_minutes === 1, limitPatch.data.limits?.session_limit_minutes);
  await db.query("UPDATE sessions SET created_at = now() - interval '2 minutes' WHERE account_id = $1 AND revoked_at IS NULL", [realityId]);
  const limitedStatus = await realityPlayer.req("/api/player/session-status");
  check("session status reports session limit reached", limitedStatus.status === 200 && limitedStatus.data.session?.sessionLimitReached === true, JSON.stringify(limitedStatus.data.session));
  const limitedOverview = await realityPlayer.req("/api/player/overview");
  check("server rejects requests after session limit is reached", limitedOverview.status === 401 && limitedOverview.data.error === "session_limit_reached", `${limitedOverview.status} ${limitedOverview.data.error}`);

  // QR webhook rejected callback appears in reconciliation log.
  const rejectedReference = `19X-REJ${String(stamp).slice(-5)}`;
  const rejectedUtr = `R${String(stamp).slice(-11)}`;
  const rejectBody = JSON.stringify({ eventId: `qa-rejected-${stamp}`, reference: rejectedReference, utr: rejectedUtr, amount: 500, currency: "INR" });
  const rejectSig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(rejectBody).digest("hex");
  const rejectRes = await fetch(`${BASE}/api/deposits/qr/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-19x-signature": rejectSig }, body: rejectBody });
  check("unknown-reference webhook is rejected", rejectRes.status === 404, rejectRes.status);
  const eventsResponse = await master.req(`/api/admin/deposits/events?status=rejected&limit=50`);
  const rejectedEvent = (eventsResponse.data.events || []).find((event) => event.reference === rejectedReference);
  check("reconciliation log lists rejected callback", eventsResponse.status === 200 && Boolean(rejectedEvent) && rejectedEvent.reason === "not_found", `${eventsResponse.status} ${rejectedEvent?.reason}`);
  check("reconciliation summary counts rejected events", eventsResponse.data.summary?.rejected >= 1, JSON.stringify(eventsResponse.data.summary));

  // Internal maintenance cycle reports retention enforcement and live sync.
  const internalToken = process.env.INTERNAL_TASK_TOKEN || "";
  const maintResponse = await fetch(`${BASE}/api/internal/maintenance`, { method: "POST", headers: internalToken ? { "x-internal-task-token": internalToken } : {} });
  if (internalToken) {
    const maintData = await maintResponse.json();
    check("internal maintenance reports retention policy", maintResponse.status === 200 && maintData.retention?.days >= 365, JSON.stringify(maintData.retention));
  } else {
    check("internal maintenance endpoint is protected without token", maintResponse.status === 403 || maintResponse.status === 404, maintResponse.status);
  }

  // Browser QA for admin reconciliation, copy, and reality-check gate.
  browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));

  async function uiLogin(email, password) {
    await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
    await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
    await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
    await page.getByPlaceholder("you@example.com").fill(email);
    await page.getByPlaceholder("Your password").fill(password);
    await page.getByRole("button", { name: /^Sign in/i }).click();
    await page.waitForTimeout(1000);
  }

  await uiLogin("admin@19xbet365.test", "19X#2026");
  await page.goto(`${BASE}/#/admin/deposits`, { waitUntil: "networkidle" });
  await page.waitForSelector(".deposit-events-panel", { timeout: 15000 });
  await page.waitForTimeout(600);
  const depositsText = await page.locator("body").innerText();
  check("admin deposits shows webhook reconciliation log", /Webhook reconciliation log/i.test(depositsText), "panel present");
  check("reconciliation log shows rejected event reference", depositsText.includes(rejectedReference), rejectedReference);
  await page.screenshot({ path: `${OUT}/admin-deposit-reconciliation-1440.jpeg`, fullPage: true });

  await page.goto(`${BASE}/#/admin/system`, { waitUntil: "networkidle" });
  await page.waitForSelector(".health-hero", { timeout: 20000 });
  await page.waitForTimeout(300);
  const systemText = await page.locator("body").innerText();
  check("admin system shows INR platform posture", /INR wallet/i.test(systemText) && /QR collection active/i.test(systemText), "INR posture");
  check("admin system lists enforced platform controls", /Active platform controls/i.test(systemText) && /Enforced server-side/i.test(systemText), "controls panel");
  check("stale real-money disabled copy removed from system page", !/Real money disabled|Real-money deposits\s+Disabled|foundation/i.test(systemText), "no stale copy");
  await page.screenshot({ path: `${OUT}/admin-system-1440.jpeg`, fullPage: true });

  await page.goto(`${BASE}/#/admin/revenue`, { waitUntil: "networkidle" });
  await page.getByText("Gross gaming revenue", { exact: true }).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(300);
  const revenueText = await page.locator("body").innerText();
  check("admin revenue uses INR/QR copy", /UPI QR deposits are verified and credited to the player wallet in INR/i.test(revenueText) && !/sandboxed|sandbox\/manual-review/i.test(revenueText), "revenue copy");
  check("admin revenue displays INR values", /INR|₹/.test(revenueText) && !/\bcoins\b/i.test(revenueText) && !/\btokens\b/i.test(revenueText), "INR terminology");

  // Reality-check modal in a live browser session.
  const modalEmail = `modal.${stamp}@19xbet365.test`;
  const modalApi = client();
  const modalReg = await modalApi.req("/api/auth/register", { method: "POST", body: JSON.stringify({ email: modalEmail, password: "Controls#2026", displayName: "Modal Reality QA" }) });
  const modalId = modalReg.data.user?.id;
  await modalApi.req("/api/player/responsible", { method: "PATCH", body: JSON.stringify({ realityCheckMinutes: 1, sessionLimitMinutes: 0, dailyBetLimit: null }) });
  await db.query("UPDATE responsible_limits SET last_reality_check_at = now() - interval '2 minutes' WHERE account_id = $1", [modalId]);
  await uiLogin(modalEmail, "Controls#2026");
  await page.waitForSelector(".session-gate", { timeout: 12000 });
  const gateText = await page.locator(".session-gate").innerText();
  check("reality-check modal appears in browser", /Time for a reality check/i.test(gateText), gateText.slice(0, 90).replace(/\n/g, " | "));
  await page.screenshot({ path: `${OUT}/reality-check-modal-1440.jpeg` });
  await page.getByRole("button", { name: /Continue playing/i }).click();
  await page.waitForSelector(".session-gate", { state: "detached", timeout: 10000 });
  check("Continue playing clears reality-check modal", (await page.locator(".session-gate").count()) === 0, "modal closed");
  const modalStatus = await modalApi.req("/api/player/session-status");
  check("reality-check timestamp persisted server-side", modalStatus.data.session?.realityCheckDue === false && Boolean(modalStatus.data.session?.lastRealityCheckAt), modalStatus.data.session?.lastRealityCheckAt);

  // Profile: email change + data export + close-account confirmation.
  await page.goto(`${BASE}/#/account/profile`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const profileText = await page.locator("body").innerText();
  check("profile exposes email change and data/privacy panels", /Change account email/i.test(profileText) && /Your data & privacy/i.test(profileText), "profile panels");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 10000 }),
    page.getByRole("button", { name: /Download my data/i }).click()
  ]);
  check("profile data export downloads JSON", /\.json$/i.test(download.suggestedFilename()), download.suggestedFilename());
  await page.screenshot({ path: `${OUT}/profile-privacy-1440.jpeg`, fullPage: true });
  await page.getByRole("button", { name: /^Close account$/ }).click();
  await page.waitForSelector(".modal");
  const closeConfirmButton = page.locator(".modal").getByRole("button", { name: /^Close account$/ });
  check("close account modal requires confirmation phrase", await closeConfirmButton.isDisabled(), "disabled initially");
  await page.locator(".modal input").fill("CLOSE MY ACCOUNT");
  check("close account button enables after exact phrase", !(await closeConfirmButton.isDisabled()), "enabled");
  await page.locator(".modal").getByRole("button", { name: /^Cancel$/ }).click();

  // Cross-tab session sync: signing in as another account in tab 2 updates tab 1.
  const tab1 = await context.newPage();
  const tab2 = await context.newPage();
  for (const tab of [tab1, tab2]) {
    tab.on("pageerror", (error) => errors.push(`tab: ${error.message}`));
    await tab.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
    await tab.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  }
  await tab1.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await tab1.getByPlaceholder("you@example.com").fill("player@19xbet365.test");
  await tab1.getByPlaceholder("Your password").fill("19X#2026");
  await tab1.getByRole("button", { name: /^Sign in/i }).click();
  await tab1.waitForTimeout(900);
  await tab1.goto(`${BASE}/#/account`, { waitUntil: "networkidle" });
  await tab1.waitForTimeout(700);
  const tab1Before = await tab1.locator("body").innerText();
  check("tab 1 shows first account", /Alex Rowan/i.test(tab1Before), "Alex Rowan");
  await tab2.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await tab2.getByPlaceholder("you@example.com").fill("admin.mercer@19xbet365.test");
  await tab2.getByPlaceholder("Your password").fill("19X#2026");
  await tab2.getByRole("button", { name: /^Sign in/i }).click();
  await tab2.waitForTimeout(1200);
  await tab1.waitForTimeout(1800);
  const tab1After = await tab1.locator("body").innerText();
  check("tab 1 reconciles to the account signed in on tab 2", /Kai Mercer|Mercer/i.test(tab1After) && !/Alex Rowan/i.test(tab1After), tab1After.slice(0, 90).replace(/\n/g, " | "));

  // Sportsbook counts and default board separation.
  const sportsPage = await context.newPage();
  sportsPage.on("pageerror", (error) => errors.push(`sports: ${error.message}`));
  await sportsPage.goto(`${BASE}/#/sports`, { waitUntil: "networkidle" });
  await sportsPage.waitForTimeout(900);
  const sportsDefaultText = await sportsPage.locator("body").innerText();
  check("sportsbook no longer shows stale 1,568 event count", !/1,568/.test(sportsDefaultText), "counts");
  const finishedInDefault = await sportsPage.locator(".ft-tag").count();
  await sportsPage.getByRole("tab", { name: "Results" }).click();
  await sportsPage.waitForTimeout(550);
  const finishedInResults = await sportsPage.locator(".ft-tag").count();
  check("results tab separates finished fixtures from default board", finishedInDefault === 0 && finishedInResults > 0, `default=${finishedInDefault} results=${finishedInResults}`);
  await sportsPage.screenshot({ path: `${OUT}/sports-results-tab-1440.jpeg` });
  await sportsPage.close();

  check("no browser console/page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  try {
    // Restore every platform setting touched by the test.
    if (master && Object.keys(originalSettings).length) {
      for (const key of restoreKeys) {
        if (key in originalSettings) {
          await master.req(`/api/admin/settings/${encodeURIComponent(key)}`, { method: "PATCH", body: JSON.stringify({ value: originalSettings[key] }) }).catch(() => null);
        }
      }
    }
  } catch { /* ignore restore failures */ }
  if (browser) await browser.close().catch(() => null);
  await db.end().catch(() => null);
}

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exit(1);
