import crypto from "node:crypto";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4000";
const WEBHOOK_SECRET = process.env.QR_PAYMENT_WEBHOOK_SECRET || "19x-local-qr-webhook-secret";
const stamp = Date.now();
const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 200) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 120)}` : ""}`);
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
  return { req };
}

const master = client();
const loginMaster = await master.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@19xbet365.test", password: "19X#2026" }) });
check("master signs in", loginMaster.status === 200, loginMaster.status);

const email = `lifecycle.${stamp}@19xbet365.test`;
const renamed = `renamed.${stamp}@19xbet365.test`;
const player = client();
const password = "Lifecycle#2026";
const registered = await player.req("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password, displayName: "Lifecycle QA" }) });
check("fresh player registers with empty wallet", registered.status === 201 && Number(registered.data.user?.balance) === 0, registered.status);
const playerId = registered.data.user?.id;

// Self-service data export.
const exported = await player.req("/api/player/export");
check("data export returns JSON attachment", exported.status === 200 && /attachment; filename="19xbet365-data-export-/.test(exported.headers.get("content-disposition") || ""), exported.status);
check("data export contains structured sections", exported.data?.format === "19xbet365-data-export-v1" && Array.isArray(exported.data?.transactions) && Array.isArray(exported.data?.gameRounds) && Array.isArray(exported.data?.withdrawals) && exported.data?.account?.email === email, Object.keys(exported.data || {}).length);
check("data export does not leak credentials or full bank numbers", !JSON.stringify(exported.data || {}).includes("password_hash") && !JSON.stringify(exported.data || {}).includes("passwordHash") && !JSON.stringify(exported.data || {}).includes("123456789012"), "safe export");

// Email change protections and local password flow.
const wrongPassword = await player.req("/api/auth/change-email", { method: "POST", body: JSON.stringify({ newEmail: renamed, currentPassword: "WrongPass#1" }) });
check("email change rejects wrong password", wrongPassword.status === 401 && wrongPassword.data.error === "invalid_credentials", wrongPassword.status);
const takenEmail = await player.req("/api/auth/change-email", { method: "POST", body: JSON.stringify({ newEmail: "player@19xbet365.test", currentPassword: password }) });
check("email change rejects an existing email", takenEmail.status === 409 && takenEmail.data.error === "email_taken", takenEmail.status);
const sameEmail = await player.req("/api/auth/change-email", { method: "POST", body: JSON.stringify({ newEmail: email, currentPassword: password }) });
check("email change rejects the current email", sameEmail.status === 400 && sameEmail.data.error === "same_email", sameEmail.status);
const changed = await player.req("/api/auth/change-email", { method: "POST", body: JSON.stringify({ newEmail: renamed, currentPassword: password }) });
check("email change succeeds with current password", changed.status === 200 && changed.data.user?.email === renamed, changed.status);
const loginOld = await client().req("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
check("old email can no longer sign in", loginOld.status === 401, loginOld.status);
const loginNew = await client().req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: renamed, password }) });
check("new email signs in", loginNew.status === 200 && loginNew.data.user?.email === renamed, loginNew.status);

// Account closure blocks when a balance or open items remain.
const credit = await master.req(`/api/admin/accounts/${playerId}/credits`, { method: "POST", body: JSON.stringify({ amount: 25, reason: "Lifecycle closure test credit" }) });
check("master can credit a player for closure check", credit.status === 200 && Number(credit.data.balance) === 25, `${credit.status} ${credit.data.balance}`);
const blockedClose = await player.req("/api/player/close", { method: "POST", body: JSON.stringify({ confirm: "CLOSE MY ACCOUNT" }) });
check("closure blocked while balance remains", blockedClose.status === 409 && blockedClose.data.error === "account_has_open_items" && /tokens remaining/.test(blockedClose.data.message || ""), `${blockedClose.status} ${blockedClose.data.message}`);
const debit = await master.req(`/api/admin/accounts/${playerId}/credits`, { method: "POST", body: JSON.stringify({ amount: -25, reason: "Lifecycle closure test debit" }) });
check("master can zero test balance", debit.status === 200 && Number(debit.data.balance) === 0, `${debit.status} ${debit.data.balance}`);
const badConfirm = await player.req("/api/player/close", { method: "POST", body: JSON.stringify({ confirm: "close" }) });
check("closure requires exact confirmation phrase", badConfirm.status === 400 && badConfirm.data.error === "confirmation_required", badConfirm.status);
const closed = await player.req("/api/player/close", { method: "POST", body: JSON.stringify({ confirm: "CLOSE MY ACCOUNT" }) });
check("account closes with zero balance and no open items", closed.status === 200 && closed.data.ok === true, `${closed.status} ${closed.data.message}`);
const meAfter = await player.req("/api/auth/me");
check("closed account session is revoked", meAfter.status === 200 && meAfter.data.user === null, JSON.stringify(meAfter.data));
const loginClosed = await client().req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: renamed, password }) });
check("closed account cannot sign in", loginClosed.status === 403 && loginClosed.data.error === "account_unavailable", loginClosed.status);
const adminRevoke = await master.req(`/api/admin/accounts/${playerId}/credits`, { method: "POST", body: JSON.stringify({ amount: 10, reason: "Should fail for closed account" }) });
check("closed account cannot receive adjustments", adminRevoke.status === 400 && adminRevoke.data.error === "account_closed", `${adminRevoke.status} ${adminRevoke.data.error}`);

// Signed webhook replay protection and combined header format.
async function postWebhook(body, headers) {
  const res = await fetch(`${BASE}/api/deposits/qr/webhook`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const whBody = JSON.stringify({ eventId: `ts-${stamp}`, reference: `19X-TS${String(stamp).slice(-5)}`, utr: `T${String(stamp).slice(-11)}`, amount: 100, currency: "INR" });
const now = Math.floor(Date.now() / 1000);
const validSig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(`${now}.${whBody}`).digest("hex");
const validTimestamp = await postWebhook(whBody, { "x-19x-timestamp": String(now), "x-19x-signature": `sha256=${validSig}` });
check("timestamped webhook signature is accepted", validTimestamp.status === 404 && validTimestamp.data.error === "deposit_not_found", `${validTimestamp.status} ${validTimestamp.data.error}`);
const staleTs = now - 3600;
const staleSig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(`${staleTs}.${whBody}`).digest("hex");
const staleWebhook = await postWebhook(whBody, { "x-19x-timestamp": String(staleTs), "x-19x-signature": `sha256=${staleSig}` });
check("stale webhook timestamp is rejected", staleWebhook.status === 401 && staleWebhook.data.error === "stale_timestamp", `${staleWebhook.status} ${staleWebhook.data.error}`);
const combinedWebhook = await postWebhook(whBody, { "x-19x-signature": `t=${now},v1=${validSig}` });
check("combined t=,v1= webhook signature is accepted", combinedWebhook.status === 404 && combinedWebhook.data.error === "deposit_not_found", `${combinedWebhook.status} ${combinedWebhook.data.error}`);
const badLegacy = await postWebhook(whBody, { "x-19x-signature": "a".repeat(64) });
check("invalid webhook signature is rejected", badLegacy.status === 401 && badLegacy.data.error === "invalid_signature", `${badLegacy.status} ${badLegacy.data.error}`);

const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exit(1);
