import express from "express";
import QRCode from "qrcode";
import { query, withTransaction } from "../db.js";
import { config } from "../config.js";
import { hashPassword, randomToken, sha256, verifyPassword } from "../lib/crypto.js";
import { decryptJson, encryptJson } from "../lib/fieldCrypto.js";
import {
  generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, normalizeRecoveryCode, otpauthUri, verifyTotp
} from "../lib/totp.js";
import { ACCOUNT_FIELDS, serializeAccount } from "../lib/account.js";
import { clearSession, loadSession, requireAuth, setSession } from "../middleware/auth.js";
import { loginRateLimit, rateLimit } from "../middleware/common.js";
import { appendAudit, requestMeta } from "../lib/audit.js";
import { createPlayerAccount } from "../services/playerAccount.js";
import { verifyFirebaseIdToken } from "../services/firebase.js";
import { getPlatformSettings, settingBool } from "../lib/settings.js";

const router = express.Router();

function publicAuth(account) {
  const { session, ...safe } = account;
  return safe;
}

async function issueTwoFactorChallenge(runner, accountId) {
  const token = randomToken(32);
  await runner.query(
    "DELETE FROM two_factor_challenges WHERE expires_at < now() - interval '1 day' OR (used_at IS NOT NULL AND used_at < now() - interval '1 day')"
  ).catch(() => null);
  await runner.query(
    `INSERT INTO two_factor_challenges (account_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '10 minutes')`,
    [accountId, sha256(token)]
  );
  return token;
}

function recoveryHashesFor(account) {
  return Array.isArray(account?.totp_recovery_hashes) ? account.totp_recovery_hashes.filter((item) => typeof item === "string") : [];
}

async function verifySecondFactor(account, rawCode) {
  const code = String(rawCode || "").trim();
  if (!code) return { valid: false };
  if (/^\d{6}$/.test(code)) {
    try {
      const payload = decryptJson(account.totp_secret_encrypted);
      if (payload?.secret && verifyTotp(payload.secret, code)) return { valid: true, usedRecovery: null };
    } catch {
      return { valid: false };
    }
    return { valid: false };
  }
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 6) return { valid: false };
  const hash = hashRecoveryCode(normalized);
  const hashes = recoveryHashesFor(account);
  if (hashes.includes(hash)) return { valid: true, usedRecovery: hash };
  return { valid: false };
}

async function loadTwoFactorAccount(accountId) {
  const result = await query(
    `SELECT id, email, auth_provider, two_factor_enabled, totp_secret_encrypted, totp_recovery_hashes
     FROM accounts WHERE id = $1`,
    [accountId]
  );
  return result.rows[0] || null;
}

router.post("/register", loginRateLimit(), async (req, res, next) => {
  try {
    if (!config.legacyRegistrationEnabled) {
      throw Object.assign(
        new Error("New player accounts are created with verified email sign-up. Password registration is disabled on this server."),
        { status: 403, code: "registration_via_firebase_required" }
      );
    }
    const registrationSettings = await getPlatformSettings(["registrationsEnabled"]);
    if (!settingBool(registrationSettings.registrationsEnabled, true)) {
      throw Object.assign(
        new Error("New player registrations are paused by platform operations. Please try again later."),
        { status: 403, code: "registrations_disabled" }
      );
    }
    const { email, password, displayName, username, referralCode, marketingOptIn } = req.body || {};
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
      throw Object.assign(new Error("Enter a valid email address."), { status: 400, code: "invalid_email" });
    }
    if (!password || String(password).length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      throw Object.assign(new Error("Use at least 8 characters with a letter and a number."), { status: 400, code: "weak_password" });
    }
    const cleanName = String(displayName || "").trim().slice(0, 60);
    if (cleanName.length < 2) throw Object.assign(new Error("Enter your display name."), { status: 400, code: "invalid_name" });
    const user = await withTransaction(async (client) => createPlayerAccount(client, {
      email,
      password,
      displayName: cleanName,
      username,
      referralCode,
      marketingOptIn
    }));
    await setSession(res, user.id, req);
    res.status(201).json({ user: publicAuth(user) });
  } catch (error) {
    next(error);
  }
});

router.post("/login", loginRateLimit(), async (req, res, next) => {
  const meta = requestMeta(req);
  const email = String(req.body?.email || "").trim();
  const password = String(req.body?.password || "");
  try {
    if (!email || !password) throw Object.assign(new Error("Enter your email and password."), { status: 400, code: "missing_credentials" });

    // Durable brute-force protection: survives process restarts and spans
    // multiple instances. Per-account failures lock after 8 attempts in 15
    // minutes; an IP-wide ceiling protects against password spraying.
    const attempts = await query(
      `SELECT
         COUNT(*) FILTER (WHERE lower(email) = lower($1))::int AS email_failures,
         COUNT(*) FILTER (WHERE ip = $2)::int AS ip_failures
       FROM login_history
       WHERE success = false AND created_at > now() - interval '15 minutes'`,
      [email.slice(0, 120), meta.ip]
    );
    if (attempts.rows[0].email_failures >= 8 || attempts.rows[0].ip_failures >= 50) {
      throw Object.assign(new Error("Too many sign-in attempts. Wait 15 minutes before trying again."), {
        status: 429,
        code: "login_rate_limited"
      });
    }

    const result = await query(
      `SELECT a.password_hash, a.status, a.id, a.totp_secret_encrypted, ${ACCOUNT_FIELDS}
       FROM accounts a JOIN roles r ON r.code = a.role_code
       WHERE lower(a.email) = lower($1) OR lower(a.username) = lower($1)
       LIMIT 1`,
      [email]
    );
    const row = result.rows[0];
    if (row && row.auth_provider === "firebase") {
      // Player identities live in Firebase. Tell the client to continue with
      // secure sign-in; this is a normal hand-off (not a failed login), so no
      // session is issued and no failed attempt is recorded.
      return res.json({ user: null, requiresFirebase: true });
    }
    if (!row || !verifyPassword(password, row.password_hash)) {
      req.recordFailedLogin?.();
      await query(
        `INSERT INTO login_history (account_id, email, ip, user_agent, success, reason) VALUES ($1,$2,$3,$4,false,'invalid_credentials')`,
        [row?.id || null, email.slice(0, 120), meta.ip, meta.userAgent]
      );
      throw Object.assign(new Error("Email or password is incorrect."), { status: 401, code: "invalid_credentials" });
    }
    if (row.status !== "active") {
      await query(
        `INSERT INTO login_history (account_id, email, ip, user_agent, success, reason) VALUES ($1,$2,$3,$4,false,$5)`,
        [row.id, email.slice(0, 120), meta.ip, meta.userAgent, `account_${row.status}`]
      );
      throw Object.assign(new Error("This account is not available. Contact support."), { status: 403, code: "account_unavailable" });
    }
    if (row.two_factor_enabled && row.totp_secret_encrypted) {
      const challengeToken = await issueTwoFactorChallenge({ query }, row.id);
      return res.json({
        user: null,
        requiresTwoFactor: true,
        challengeToken,
        message: "Enter the 6-digit authenticator code to finish signing in."
      });
    }
    req.clearFailedLogins?.();
    await query("UPDATE accounts SET last_login_at = now(), updated_at = now() WHERE id = $1", [row.id]);
    await query(
      `INSERT INTO login_history (account_id, email, ip, user_agent, success) VALUES ($1,$2,$3,$4,true)`,
      [row.id, email.slice(0, 120), meta.ip, meta.userAgent]
    );
    await setSession(res, row.id, req);
    const fresh = await query(
      `SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`,
      [row.id]
    );
    res.json({ user: publicAuth(serializeAccount(fresh.rows[0])) });
  } catch (error) {
    next(error);
  }
});

router.post("/firebase", rateLimit({
  windowMs: 60_000,
  max: 120,
  message: "Too many secure sign-in attempts. Wait a minute and try again."
}), async (req, res, next) => {
  const meta = requestMeta(req);
  try {
    const idToken = String(req.body?.idToken || "");
    const decoded = await verifyFirebaseIdToken(idToken);
    const email = String(decoded.email || "").trim().toLowerCase();
    if (!email) {
      throw Object.assign(new Error("Firebase sign-in must include a verified email address."), { status: 400, code: "firebase_email_required" });
    }
    const verified = decoded.email_verified === true;
    const registrationSettings = await getPlatformSettings(["registrationsEnabled"]);
    const registrationsOpen = settingBool(registrationSettings.registrationsEnabled, true);

    const result = await withTransaction(async (client) => {
      let row = (await client.query(
        `SELECT ${ACCOUNT_FIELDS}, a.firebase_uid, a.totp_secret_encrypted
         FROM accounts a JOIN roles r ON r.code = a.role_code
         WHERE a.firebase_uid = $1
         LIMIT 1`,
        [decoded.uid]
      )).rows[0];
      let isNew = false;

      if (!row) {
        row = (await client.query(
          `SELECT ${ACCOUNT_FIELDS}, a.firebase_uid, a.totp_secret_encrypted
           FROM accounts a JOIN roles r ON r.code = a.role_code
           WHERE lower(a.email) = lower($1)
           LIMIT 1`,
          [email]
        )).rows[0];

        if (row) {
          if (row.status !== "active") {
            throw Object.assign(new Error("This account is not available. Contact support."), { status: 403, code: "account_unavailable" });
          }
          if (row.firebase_uid && row.firebase_uid !== decoded.uid) {
            throw Object.assign(new Error("This email is already linked to a different secure identity."), { status: 409, code: "firebase_identity_mismatch" });
          }
          if (row.role_code !== "player") {
            throw Object.assign(new Error("Staff accounts must sign in with their issued password or ask Master Admin to link the identity."), { status: 403, code: "staff_firebase_link_forbidden" });
          }
          if (!verified) {
            throw Object.assign(new Error("Verify your Firebase email before linking it to an existing 19xbet365 account."), { status: 403, code: "email_verification_required" });
          }
          await client.query(
            "UPDATE accounts SET firebase_uid = $1, email_verified = true, updated_at = now() WHERE id = $2",
            [decoded.uid, row.id]
          );
          await appendAudit(client, {
            actorId: row.id,
            action: "auth.firebase_linked",
            entityType: "account",
            entityId: row.id,
            summary: "Firebase secure sign-in linked to an existing player account",
            after: { provider: decoded.firebase?.sign_in_provider || "firebase", emailVerified: true },
            ip: meta.ip
          });
        } else {
          if (!registrationsOpen) {
            throw Object.assign(
              new Error("New player registrations are paused by platform operations. Please try again later."),
              { status: 403, code: "registrations_disabled" }
            );
          }
          const created = await createPlayerAccount(client, {
            email,
            displayName: decoded.name || req.body?.displayName,
            referralCode: req.body?.referralCode,
            marketingOptIn: req.body?.marketingOptIn,
            firebaseUid: decoded.uid,
            authProvider: "firebase",
            emailVerified: verified
          });
          await appendAudit(client, {
            actorId: created.id,
            action: "auth.firebase_registered",
            entityType: "account",
            entityId: created.id,
            summary: "New player registered with Firebase Authentication",
            after: { provider: decoded.firebase?.sign_in_provider || "firebase", emailVerified: verified },
            ip: meta.ip
          });
          await client.query(
            `INSERT INTO login_history (account_id, email, ip, user_agent, success) VALUES ($1,$2,$3,$4,true)`,
            [created.id, email.slice(0, 120), meta.ip, meta.userAgent]
          );
          return { user: created, isNew: true };
        }
      } else if (row.status !== "active") {
        throw Object.assign(new Error("This account is not available. Contact support."), { status: 403, code: "account_unavailable" });
      } else if (String(row.email).toLowerCase() !== email) {
        if (!verified) {
          throw Object.assign(new Error("Verify your new email address before it can be applied to this account."), { status: 403, code: "email_verification_required" });
        }
        const conflict = await client.query("SELECT id FROM accounts WHERE lower(email) = lower($1) AND id <> $2 LIMIT 1", [email, row.id]);
        if (conflict.rows[0]) {
          throw Object.assign(new Error("That email is already linked to another account."), { status: 409, code: "email_taken" });
        }
        const previousEmail = row.email;
        await client.query("UPDATE accounts SET email = $1, email_verified = true, updated_at = now() WHERE id = $2", [email, row.id]);
        row.email = email;
        await appendAudit(client, {
          actorId: row.id,
          action: "auth.email_changed",
          entityType: "account",
          entityId: row.id,
          summary: "Player account email updated from verified Firebase identity",
          before: { email: previousEmail },
          after: { email },
          ip: meta.ip
        });
      }

      await client.query(
        `UPDATE accounts
         SET last_login_at = now(), updated_at = now(), email_verified = email_verified OR $1
         WHERE id = $2`,
        [verified, row.id]
      );
      await client.query(
        `INSERT INTO login_history (account_id, email, ip, user_agent, success) VALUES ($1,$2,$3,$4,true)`,
        [row.id, email.slice(0, 120), meta.ip, meta.userAgent]
      );
      const fresh = await client.query(
        `SELECT ${ACCOUNT_FIELDS}, a.totp_secret_encrypted FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`,
        [row.id]
      );
      const freshRow = fresh.rows[0];
      const requiresTwoFactor = Boolean(freshRow.two_factor_enabled && freshRow.totp_secret_encrypted);
      let challengeToken = null;
      if (requiresTwoFactor) challengeToken = await issueTwoFactorChallenge(client, row.id);
      return { user: serializeAccount(freshRow), isNew, requiresTwoFactor, challengeToken };
    });

    if (result.requiresTwoFactor) {
      return res.json({
        user: null,
        requiresTwoFactor: true,
        challengeToken: result.challengeToken,
        isNew: result.isNew,
        message: "Enter the 6-digit authenticator code to finish signing in."
      });
    }
    await setSession(res, result.user.id, req);
    res.status(result.isNew ? 201 : 200).json({
      user: publicAuth(result.user),
      isNew: result.isNew,
      emailVerified: result.user.emailVerified
    });
  } catch (error) {
    next(error);
  }
});

router.post("/2fa/verify", rateLimit({
  windowMs: 60_000,
  max: 30,
  key: (req) => `2fa-verify:${req.ip || "unknown"}`,
  message: "Too many verification attempts. Wait a minute and try again."
}), async (req, res, next) => {
  try {
    const token = String(req.body?.challengeToken || "");
    const code = String(req.body?.code || "").trim();
    if (!token || !code) {
      throw Object.assign(new Error("Enter your 6-digit authenticator code or a recovery code."), { status: 400, code: "missing_two_factor_code" });
    }
    const challengeResult = await query(
      `SELECT c.id AS challenge_id, c.attempts, a.id, a.email, a.status, a.two_factor_enabled,
              a.totp_secret_encrypted, a.totp_recovery_hashes
       FROM two_factor_challenges c JOIN accounts a ON a.id = c.account_id
       WHERE c.token_hash = $1 AND c.used_at IS NULL AND c.expires_at > now()
       LIMIT 1`,
      [sha256(token)]
    );
    const row = challengeResult.rows[0];
    if (!row) {
      throw Object.assign(new Error("Verification expired. Sign in again to get a new code prompt."), { status: 401, code: "invalid_challenge" });
    }
    if (row.status !== "active") {
      throw Object.assign(new Error("This account is not available. Contact support."), { status: 403, code: "account_unavailable" });
    }
    if (Number(row.attempts) >= 5) {
      throw Object.assign(new Error("Too many incorrect codes. Sign in again to get a new code prompt."), { status: 401, code: "two_factor_locked" });
    }
    const verified = await verifySecondFactor(row, code);
    if (!verified.valid) {
      const nextAttempts = Number(row.attempts) + 1;
      await query(
        `UPDATE two_factor_challenges SET attempts = $1${nextAttempts >= 5 ? ", used_at = now()" : ""} WHERE id = $2`,
        [nextAttempts, row.challenge_id]
      );
      const left = Math.max(0, 5 - nextAttempts);
      throw Object.assign(
        new Error(left > 0 ? `That code is not valid. ${left} attempt${left === 1 ? "" : "s"} remaining.` : "Too many incorrect codes. Sign in again to get a new prompt."),
        { status: 401, code: nextAttempts >= 5 ? "two_factor_locked" : "invalid_two_factor_code" }
      );
    }
    const meta = requestMeta(req);
    await withTransaction(async (client) => {
      await client.query("UPDATE two_factor_challenges SET used_at = now() WHERE id = $1", [row.challenge_id]);
      if (verified.usedRecovery) {
        const remainingHashes = recoveryHashesFor(row).filter((hash) => hash !== verified.usedRecovery);
        await client.query("UPDATE accounts SET totp_recovery_hashes = $1::jsonb WHERE id = $2", [JSON.stringify(remainingHashes), row.id]);
      }
      await client.query("UPDATE accounts SET last_login_at = now(), updated_at = now() WHERE id = $1", [row.id]);
      await client.query(
        `INSERT INTO login_history (account_id, email, ip, user_agent, success) VALUES ($1,$2,$3,$4,true)`,
        [row.id, String(row.email || "").slice(0, 120), meta.ip, meta.userAgent]
      );
      await appendAudit(client, {
        actorId: row.id,
        action: verified.usedRecovery ? "auth.two_factor_recovery_used" : "auth.two_factor_verified",
        entityType: "account",
        entityId: row.id,
        summary: verified.usedRecovery ? "Signed in with a two-factor recovery code" : "Signed in with an authenticator code",
        after: { method: verified.usedRecovery ? "recovery_code" : "totp" },
        ip: meta.ip
      });
    });
    await setSession(res, row.id, req);
    const fresh = await query(`SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`, [row.id]);
    res.json({ user: publicAuth(serializeAccount(fresh.rows[0])), message: "Two-factor verification complete." });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    await clearSession(req, res);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get("/me", async (req, res) => {
  if (!req.account) return res.json({ user: null });
  return res.json({ user: publicAuth(req.account) });
});

router.post("/forgot-password", loginRateLimit(), async (req, res, next) => {
  try {
    const email = String(req.body?.email || "");
    if (email) {
      await query(
        `INSERT INTO notifications (account_id, title, body, type)
         SELECT id, 'Password reset requested', 'A password reset was requested for your account. Contact support to verify ownership. Your existing password remains active until the reset is completed.', 'security'
         FROM accounts WHERE lower(email) = lower($1)`,
        [email]
      );
    }
    res.json({ ok: true, message: "If that email is registered, reset instructions will appear in the account notifications." });
  } catch (error) {
    next(error);
  }
});

router.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      throw Object.assign(new Error("Use at least 8 characters with a letter and a number."), { status: 400, code: "weak_password" });
    }
    const row = await query("SELECT password_hash, auth_provider, firebase_uid FROM accounts WHERE id = $1", [req.account.id]);
    if (row.rows[0].auth_provider === "firebase" && row.rows[0].firebase_uid) {
      throw Object.assign(new Error("This account uses Firebase secure sign-in. Use Forgot password to reset it."), { status: 400, code: "firebase_password_managed" });
    }
    if (!verifyPassword(String(currentPassword || ""), row.rows[0].password_hash)) {
      throw Object.assign(new Error("Your current password is incorrect."), { status: 401, code: "invalid_password" });
    }
    await query("UPDATE accounts SET password_hash = $1, updated_at = now() WHERE id = $2", [hashPassword(newPassword), req.account.id]);
    await query("UPDATE sessions SET revoked_at = now() WHERE account_id = $1 AND id <> $2", [req.account.id, req.account.session?.id]);
    res.json({ ok: true, message: "Password updated. Other sessions have been signed out." });
  } catch (error) {
    next(error);
  }
});

router.post("/2fa/setup", requireAuth, async (req, res, next) => {
  try {
    const account = await loadTwoFactorAccount(req.account.id);
    if (!account) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
    if (account.two_factor_enabled) {
      throw Object.assign(new Error("Two-factor authentication is already enabled. Disable it before setting up a new authenticator."), { status: 409, code: "two_factor_already_enabled" });
    }
    const secret = generateTotpSecret();
    const uri = otpauthUri({ secret, email: account.email });
    const qrDataUrl = await QRCode.toDataURL(uri, { errorCorrectionLevel: "M", margin: 1, width: 240 });
    await query(
      `UPDATE accounts
       SET totp_secret_encrypted = $1, totp_recovery_hashes = '[]'::jsonb, totp_confirmed_at = NULL,
           two_factor_enabled = false, updated_at = now()
       WHERE id = $2`,
      [encryptJson({ secret }), account.id]
    );
    res.json({
      secret,
      otpauthUri: uri,
      qrDataUrl,
      issuer: "19xbet365",
      account: account.email,
      message: "Scan the QR code with an authenticator app, then confirm a 6-digit code to enable two-factor authentication."
    });
  } catch (error) {
    next(error);
  }
});

router.post("/2fa/enable", requireAuth, async (req, res, next) => {
  try {
    const account = await loadTwoFactorAccount(req.account.id);
    if (!account) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
    if (account.two_factor_enabled) {
      throw Object.assign(new Error("Two-factor authentication is already enabled."), { status: 409, code: "two_factor_already_enabled" });
    }
    if (!account.totp_secret_encrypted) {
      throw Object.assign(new Error("Start two-factor setup first to generate your authenticator secret."), { status: 400, code: "two_factor_setup_required" });
    }
    const verified = await verifySecondFactor(account, req.body?.code);
    if (!verified.valid) {
      throw Object.assign(new Error("Enter the current 6-digit code from your authenticator app."), { status: 400, code: "invalid_two_factor_code" });
    }
    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryHashes = recoveryCodes.map((item) => hashRecoveryCode(item));
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE accounts
         SET two_factor_enabled = true, totp_confirmed_at = now(), totp_recovery_hashes = $1::jsonb, updated_at = now()
         WHERE id = $2`,
        [JSON.stringify(recoveryHashes), account.id]
      );
      await appendAudit(client, {
        actorId: account.id,
        action: "auth.two_factor_enabled",
        entityType: "account",
        entityId: account.id,
        summary: "Two-factor authentication enabled with an authenticator app",
        after: { method: "totp", recoveryCodes: recoveryCodes.length },
        ip: requestMeta(req).ip
      });
    });
    const fresh = await query(`SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`, [account.id]);
    res.json({
      ok: true,
      recoveryCodes,
      user: publicAuth(serializeAccount(fresh.rows[0])),
      message: "Two-factor authentication enabled. Save your recovery codes now — they will not be shown again."
    });
  } catch (error) {
    next(error);
  }
});

router.post("/2fa/disable", requireAuth, async (req, res, next) => {
  try {
    const account = await loadTwoFactorAccount(req.account.id);
    if (!account) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
    if (!account.two_factor_enabled) {
      throw Object.assign(new Error("Two-factor authentication is not enabled on this account."), { status: 400, code: "two_factor_not_enabled" });
    }
    const verified = await verifySecondFactor(account, req.body?.code);
    if (!verified.valid) {
      throw Object.assign(new Error("Enter a valid authenticator code or recovery code to disable two-factor authentication."), { status: 400, code: "invalid_two_factor_code" });
    }
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE accounts
         SET two_factor_enabled = false, totp_secret_encrypted = NULL, totp_recovery_hashes = '[]'::jsonb,
             totp_confirmed_at = NULL, updated_at = now()
         WHERE id = $1`,
        [account.id]
      );
      await client.query("UPDATE two_factor_challenges SET used_at = now() WHERE account_id = $1 AND used_at IS NULL", [account.id]);
      await appendAudit(client, {
        actorId: account.id,
        action: "auth.two_factor_disabled",
        entityType: "account",
        entityId: account.id,
        summary: "Two-factor authentication disabled",
        before: { method: "totp" },
        ip: requestMeta(req).ip
      });
    });
    const fresh = await query(`SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`, [account.id]);
    res.json({ ok: true, user: publicAuth(serializeAccount(fresh.rows[0])), message: "Two-factor authentication disabled." });
  } catch (error) {
    next(error);
  }
});

router.get("/sessions", requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, ip, user_agent, created_at, last_seen_at, expires_at, (id = $2) AS current
       FROM sessions WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY last_seen_at DESC`,
      [req.account.id, req.account.session?.id || null]
    );
    res.json({ sessions: result.rows });
  } catch (error) {
    next(error);
  }
});

router.delete("/sessions/:id", requireAuth, async (req, res, next) => {
  try {
    await query("UPDATE sessions SET revoked_at = now() WHERE id = $1 AND account_id = $2", [req.params.id, req.account.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/change-email", requireAuth, async (req, res, next) => {
  try {
    const newEmail = String(req.body?.newEmail || "").trim().toLowerCase();
    const currentPassword = String(req.body?.currentPassword || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      throw Object.assign(new Error("Enter a valid email address."), { status: 400, code: "invalid_email" });
    }
    const result = await query("SELECT email, password_hash, auth_provider FROM accounts WHERE id = $1", [req.account.id]);
    const row = result.rows[0];
    if (!row) throw Object.assign(new Error("Account not found."), { status: 404, code: "not_found" });
    if (row.auth_provider === "firebase") {
      throw Object.assign(
        new Error("Your sign-in email is managed by Firebase secure sign-in. Change it from Profile & identity using re-authentication."),
        { status: 409, code: "firebase_email_change_required" }
      );
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      throw Object.assign(new Error("Current password is incorrect."), { status: 401, code: "invalid_credentials" });
    }
    if (newEmail === String(row.email).toLowerCase()) {
      throw Object.assign(new Error("That is already your account email."), { status: 400, code: "same_email" });
    }
    const exists = await query("SELECT 1 FROM accounts WHERE lower(email) = lower($1) AND id <> $2 LIMIT 1", [newEmail, req.account.id]);
    if (exists.rows[0]) {
      throw Object.assign(new Error("An account with this email already exists."), { status: 409, code: "email_taken" });
    }
    await withTransaction(async (client) => {
      await client.query("UPDATE accounts SET email = $1, updated_at = now() WHERE id = $2", [newEmail, req.account.id]);
      await appendAudit(client, {
        actorId: req.account.id,
        action: "auth.email_changed",
        entityType: "account",
        entityId: req.account.id,
        summary: "Player changed account email",
        before: { email: row.email },
        after: { email: newEmail },
        ip: requestMeta(req).ip
      });
    });
    const fresh = await query(`SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`, [req.account.id]);
    res.json({ user: publicAuth(serializeAccount(fresh.rows[0])), message: "Email updated. Use the new email the next time you sign in." });
  } catch (error) {
    next(error);
  }
});

router.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const displayName = String(req.body?.displayName || req.account.displayName).trim().slice(0, 60);
    const country = String(req.body?.country || req.account.country).trim().slice(0, 40);
    const phone = req.body?.phone == null ? req.account.phone : String(req.body.phone).trim().slice(0, 30);
    if (displayName.length < 2) throw Object.assign(new Error("Display name is too short."), { status: 400, code: "invalid_name" });
    await query(
      "UPDATE accounts SET display_name = $1, country = $2, phone = $3, marketing_opt_in = $4, updated_at = now() WHERE id = $5",
      [displayName, country, phone || null, !!req.body?.marketingOptIn, req.account.id]
    );
    const fresh = await query(`SELECT ${ACCOUNT_FIELDS} FROM accounts a JOIN roles r ON r.code = a.role_code WHERE a.id = $1`, [req.account.id]);
    res.json({ user: publicAuth(serializeAccount(fresh.rows[0])) });
  } catch (error) {
    next(error);
  }
});

export default router;
