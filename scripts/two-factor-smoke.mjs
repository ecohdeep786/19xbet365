import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, pool } = await import("../backend/src/db.js");
const { totpCode } = await import("../backend/src/lib/totp.js");

const BASE = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const EMAIL = "theo.martin@example.com";
const PASSWORD = "19X#2026";

const checks = {};
const check = (name, pass, detail = "") => {
  checks[name] = Boolean(pass);
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 160)}` : ""}`);
};

function makeClient() {
  let cookie = "";
  return {
    get cookie() { return cookie; },
    clear() { cookie = ""; },
    async req(path, options = {}, expected = 200) {
      const res = await fetch(BASE + path, {
        ...options,
        headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }
      });
      const set = res.headers.getSetCookie?.() || [];
      if (set.length) cookie = set.map((item) => item.split(";")[0]).join("; ");
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      const ok = Array.isArray(expected) ? expected.includes(res.status) : res.status === expected;
      if (!ok) throw new Error(`${path}: expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
      return { status: res.status, data, setCookies: set };
    }
  };
}

const client = makeClient();
const anonymous = makeClient();

try {
  // Reset the QA account so repeated local runs stay deterministic.
  await query(
    "UPDATE accounts SET two_factor_enabled = false, totp_secret_encrypted = NULL, totp_recovery_hashes = '[]'::jsonb, totp_confirmed_at = NULL WHERE email = $1",
    [EMAIL]
  );
  const login1 = await client.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  check("baseline password login succeeds without 2FA", Boolean(login1.data.user) && login1.data.user.twoFactorEnabled === false);

  const setup = await client.req("/api/auth/2fa/setup", { method: "POST", body: "{}" });
  check("setup returns TOTP secret, otpauth URI and QR", /^[A-Z2-7]{24,}$/.test(setup.data.secret) && setup.data.otpauthUri.startsWith("otpauth://totp/") && setup.data.qrDataUrl.startsWith("data:image/png;base64,"), setup.data.otpauthUri.slice(0, 60));
  const storedSetup = (await query("SELECT totp_secret_encrypted, two_factor_enabled FROM accounts WHERE email = $1", [EMAIL])).rows[0];
  check("TOTP secret is encrypted at rest and not enabled yet", String(storedSetup.totp_secret_encrypted).startsWith("v1:") && !String(storedSetup.totp_secret_encrypted).includes(setup.data.secret) && storedSetup.two_factor_enabled === false);

  const badEnable = await client.req("/api/auth/2fa/enable", { method: "POST", body: JSON.stringify({ code: "000000" }) }, 400);
  check("wrong code cannot enable 2FA", badEnable.data.error === "invalid_two_factor_code");
  const enable = await client.req("/api/auth/2fa/enable", { method: "POST", body: JSON.stringify({ code: totpCode(setup.data.secret) }) });
  check("valid code enables 2FA and returns 8 recovery codes", enable.data.ok === true && enable.data.recoveryCodes?.length === 8 && enable.data.user?.twoFactorEnabled === true);
  const storedEnabled = (await query("SELECT two_factor_enabled, totp_confirmed_at, totp_recovery_hashes FROM accounts WHERE email = $1", [EMAIL])).rows[0];
  const rawHashPresent = storedEnabled.totp_recovery_hashes.some((hash) => hash === enable.data.recoveryCodes[0]);
  check("recovery codes are stored only as hashes", storedEnabled.two_factor_enabled === true && Boolean(storedEnabled.totp_confirmed_at) && storedEnabled.totp_recovery_hashes.length === 8 && !rawHashPresent);
  const duplicateSetup = await client.req("/api/auth/2fa/setup", { method: "POST", body: "{}" }, 409);
  check("setup is blocked while 2FA is already enabled", duplicateSetup.data.error === "two_factor_already_enabled");

  await client.req("/api/auth/logout", { method: "POST", body: "{}" });
  const challengeLogin = await client.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  check("password login now returns a 2FA challenge without issuing a session", challengeLogin.data.requiresTwoFactor === true && challengeLogin.data.user === null && typeof challengeLogin.data.challengeToken === "string" && challengeLogin.setCookies.length === 0);
  const meBefore = await client.req("/api/auth/me");
  check("challenge alone does not authenticate the session", meBefore.data.user === null);

  const badVerify = await client.req("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken: challengeLogin.data.challengeToken, code: "111111" }) }, 401);
  check("incorrect TOTP code rejected", badVerify.data.error === "invalid_two_factor_code");
  const verifyOk = await client.req("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken: challengeLogin.data.challengeToken, code: totpCode(setup.data.secret) }) });
  check("valid TOTP code completes sign-in", Boolean(verifyOk.data.user?.id) && verifyOk.data.user.twoFactorEnabled === true && verifyOk.setCookies.length >= 1);
  const meAfter = await client.req("/api/auth/me");
  check("session is active after 2FA verification", meAfter.data.user?.email === EMAIL);

  // Recovery code flow.
  await client.req("/api/auth/logout", { method: "POST", body: "{}" });
  const recoveryLogin = await client.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  const recoveryCode = enable.data.recoveryCodes[0];
  const recoverVerify = await client.req("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken: recoveryLogin.data.challengeToken, code: recoveryCode }) });
  check("recovery code completes sign-in", Boolean(recoverVerify.data.user?.id));
  const afterRecovery = (await query("SELECT totp_recovery_hashes FROM accounts WHERE email = $1", [EMAIL])).rows[0];
  check("used recovery code is consumed", afterRecovery.totp_recovery_hashes.length === 7);

  await client.req("/api/auth/logout", { method: "POST", body: "{}" });
  const reuseLogin = await client.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  const reuseAttempt = await client.req("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken: reuseLogin.data.challengeToken, code: recoveryCode }) }, 401);
  check("consumed recovery code cannot be reused", reuseAttempt.data.error === "invalid_two_factor_code");
  const afterReuse = await client.req("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challengeToken: reuseLogin.data.challengeToken, code: totpCode(setup.data.secret) }) });
  check("same challenge still works with the current TOTP code", Boolean(afterReuse.data.user?.id));

  const badDisable = await client.req("/api/auth/2fa/disable", { method: "POST", body: JSON.stringify({ code: "000000" }) }, 400);
  check("wrong code cannot disable 2FA", badDisable.data.error === "invalid_two_factor_code");
  const disable = await client.req("/api/auth/2fa/disable", { method: "POST", body: JSON.stringify({ code: totpCode(setup.data.secret) }) });
  check("valid code disables 2FA", disable.data.ok === true && disable.data.user.twoFactorEnabled === false);
  const storedDisabled = (await query("SELECT two_factor_enabled, totp_secret_encrypted, totp_recovery_hashes FROM accounts WHERE email = $1", [EMAIL])).rows[0];
  check("2FA secret and recovery hashes cleared on disable", storedDisabled.two_factor_enabled === false && storedDisabled.totp_secret_encrypted === null && storedDisabled.totp_recovery_hashes.length === 0);

  await client.req("/api/auth/logout", { method: "POST", body: "{}" });
  const plainLogin = await client.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  check("login returns to password-only after disabling 2FA", Boolean(plainLogin.data.user?.id) && !plainLogin.data.requiresTwoFactor);

  const auditActions = (await query("SELECT action FROM audit_events WHERE entity_id = (SELECT id::text FROM accounts WHERE email = $1) AND action LIKE 'auth.two_factor_%'", [EMAIL])).rows.map((row) => row.action);
  check("2FA lifecycle is audited", ["auth.two_factor_enabled", "auth.two_factor_verified", "auth.two_factor_recovery_used", "auth.two_factor_disabled"].every((action) => auditActions.includes(action)), auditActions.join(","));
  const pendingChallenges = (await query("SELECT COUNT(*)::int AS count FROM two_factor_challenges WHERE account_id = (SELECT id FROM accounts WHERE email = $1) AND used_at IS NULL AND expires_at > now()", [EMAIL])).rows[0].count;
  check("no used/active challenge is left dangling after sign-in", pendingChallenges === 0, pendingChallenges);

  const failed = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  console.log(JSON.stringify({ total: Object.keys(checks).length, passed: Object.keys(checks).length - failed.length, failed, pass: failed.length === 0 }, null, 2));
  if (failed.length) process.exitCode = 1;
} finally {
  await query(
    "UPDATE accounts SET two_factor_enabled = false, totp_secret_encrypted = NULL, totp_recovery_hashes = '[]'::jsonb, totp_confirmed_at = NULL WHERE email = $1",
    [EMAIL]
  ).catch(() => null);
  await client.req("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => null);
  await pool.end();
}
