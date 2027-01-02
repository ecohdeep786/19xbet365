/**
 * Production bootstrap for an empty database.
 *
 * Unlike db/seed.js (development and QA fixture data), this script never
 * creates demo players, fixed passwords, sample bets or support tickets. It
 * installs the schema, roles, reference catalogue, platform settings and the
 * first Master Admin from environment variables, and is safe to re-run.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/db.js";
import { config } from "../src/config.js";
import { hashPassword, randomReferral, randomToken } from "../src/lib/crypto.js";
import { appendAudit } from "../src/lib/audit.js";
import { applyMigrations } from "./applyMigrations.js";
import { CONTENT_PAGES } from "./content.js";
import { FANTASY_PLAYERS } from "./fantasyPlayers.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(__dirname, "..", "..", "shared", "catalog.json"), "utf8"));

const ROLES = [
  {
    code: "master_admin", name: "Master Admin", rank: 0,
    description: "Global oversight of the entire 19xbet365 network, platform configuration, and immutable audit verification.",
    permissions: [
      "network.view.global", "network.view.scope", "network.manage",
      "accounts.create.admin", "accounts.create.subadmin", "accounts.create.agent", "accounts.create.player",
      "accounts.suspend", "accounts.restore", "credits.adjust", "games.view", "games.manage",
      "content.manage", "promotions.manage", "support.view", "support.manage",
      "security.view", "audit.view.global", "audit.view.scope", "settings.manage",
      "roles.manage", "transfers.approve", "reports.view.global", "reports.view.scope",
      "notifications.broadcast", "system.view"
    ]
  },
  {
    code: "admin", name: "Administrator", rank: 1,
    description: "Runs an independent network branch with delegated sub-admins, agents, and direct players.",
    permissions: [
      "network.view.scope", "network.manage", "accounts.create.subadmin", "accounts.create.agent",
      "accounts.create.player", "accounts.suspend", "accounts.restore",
      "games.view", "games.manage", "content.manage", "promotions.manage", "support.view", "support.manage",
      "security.view", "audit.view.scope", "transfers.approve", "reports.view.scope",
      "notifications.broadcast", "system.view"
    ]
  },
  {
    code: "sub_admin", name: "Sub-admin", rank: 2,
    description: "Manages a delegated sub-network of agents and players within an administrator's branch.",
    permissions: [
      "network.view.scope", "network.manage", "accounts.create.agent", "accounts.create.player",
      "accounts.suspend", "accounts.restore", "games.view",
      "support.view", "support.manage", "security.view", "audit.view.scope",
      "reports.view.scope", "notifications.broadcast"
    ]
  },
  {
    code: "agent", name: "Agent", rank: 3,
    description: "Supports and manages players assigned to its delegated branch.",
    permissions: [
      "network.view.scope", "network.manage", "accounts.create.player", "accounts.suspend",
      "accounts.restore", "games.view", "support.view", "audit.view.scope", "reports.view.scope"
    ]
  },
  {
    code: "player", name: "Player", rank: 4,
    description: "Self-service access to sports, games, wallet, history, responsible-play tools, and support.",
    permissions: []
  }
];

function productionSettings() {
  const depositMode = ["qr", "manual_review", "sandbox", "disabled"].includes(process.env.DEPOSIT_MODE)
    ? process.env.DEPOSIT_MODE
    : "qr";
  return [
    ["platformName", "19xbet365", "Public brand name"],
    ["platformTagline", "Sportsbook, casino and original games.", "Brand tagline"],
    ["maintenanceMode", false, "Pauses public playable actions when enabled"],
    ["registrationsEnabled", true, "Allows new player registration"],
    ["maxGameStake", 5000, "Maximum INR stake per game round"],
    ["maxSportsStake", 5000, "Maximum INR stake per sports bet"],
    ["maxSportsPayout", 50000, "Maximum potential return per sports bet"],
    ["depositMode", depositMode, "Deposit mode: qr, manual_review, sandbox or disabled"],
    ["depositUpiId", process.env.DEPOSIT_UPI_ID || "", "Collection UPI ID (optional; uploading a collection QR image is preferred)"],
    ["depositPayeeName", process.env.DEPOSIT_PAYEE_NAME || "19xbet365", "Payee name shown to players on the deposit page"],
    ["depositQrExpiryMinutes", 20, "Minutes before an unpaid deposit QR is shown as expired"],
    ["depositQrImageUrl", process.env.DEPOSIT_QR_IMAGE_URL || "", "Payment QR image URL fallback (optional; prefer uploading a collection QR image)"],
    ["depositQrImageData", "", "Uploaded collection QR image (data URL) shown to players on the deposit page"],
    ["depositInstructions", process.env.DEPOSIT_INSTRUCTIONS || "Scan the payment QR with any UPI app and pay the exact INR amount shown. Submit the UTR from your payment app. Your wallet is credited in INR once the payment is verified.", "Instructions shown on the deposit page"],
    ["depositMin", 50, "Minimum deposit amount"],
    ["depositMax", 100000, "Maximum deposit amount"],
    ["withdrawalsEnabled", process.env.WITHDRAWALS_ENABLED !== "false", "Allow bank withdrawal requests (paid after admin approval)"],
    ["withdrawalMin", 500, "Minimum withdrawal request amount"],
    ["withdrawalMax", 50000, "Maximum withdrawal request amount"],
    ["withdrawalWagerMultiplier", 0, "Legacy setting (unused; admin approval is the only withdrawal gate)"],
    ["supportEmail", config.supportEmail, "Support email address shown on the help and support pages"],
    ["supportWhatsapp", config.supportWhatsapp, "WhatsApp support number in international format (digits only including country code). Leave blank to show email support only."],
    ["licenseStatus", process.env.LICENSE_STATUS || "Play responsibly · 18+", "Regulatory status shown in the footer"],
    ["thirdPartyIntegrations", "disabled", "Third-party provider connections"],
    ["realMoneyEnabled", false, "Legacy PSP rail flag (UPI QR + bank transfer flow is active)"],
    ["responsibleGaming", "enabled", "Responsible-play tooling (always enabled; session limits and reality checks are enforced server-side)"],
    ["auditRetentionDays", 2555, "Retention window for operational logs and raw payment payloads; the audit ledger is immutable and preserved"],
    ["liveUpdates", true, "WebSocket activity channel"],
    ["kycRequired", false, "Legacy setting (unused; no KYC step is required)"]
  ];
}

function validateBootstrapAdmin() {
  const email = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || "");
  const name = String(process.env.BOOTSTRAP_ADMIN_NAME || "Platform Owner").trim().slice(0, 60) || "Platform Owner";
  const errors = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("BOOTSTRAP_ADMIN_EMAIL must be a valid email address.");
  if (password.length < 12) errors.push("BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.");
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.push("BOOTSTRAP_ADMIN_PASSWORD must include letters and numbers.");
  if (errors.length) {
    const error = new Error(
      "No accounts exist yet. Set the bootstrap Master Admin credentials before starting:\n - " + errors.join("\n - ")
    );
    error.code = "bootstrap_admin_required";
    throw error;
  }
  const local = email.split("@")[0].replace(/[^a-z0-9_]/gi, "_").toLowerCase().slice(0, 24) || "owner";
  return { email, password, name, username: local.length >= 3 ? local : `owner_${local}` };
}

async function main() {
  const client = await pool.connect();
  try {
    await applyMigrations(client, { log: (message) => console.log(message) });

    const accountCount = await client.query("SELECT COUNT(*)::int AS count FROM accounts");
    const needsAdmin = accountCount.rows[0].count === 0;
    const admin = needsAdmin ? validateBootstrapAdmin() : null;

    await client.query("BEGIN");

    for (const role of ROLES) {
      await client.query(
        `INSERT INTO roles (code, name, rank, description, permissions) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (code) DO NOTHING`,
        [role.code, role.name, role.rank, role.description, JSON.stringify(role.permissions)]
      );
    }

    for (const sport of catalog.sports) {
      await client.query(
        "INSERT INTO sports (slug, name, icon, event_count) VALUES ($1,$2,$3,$4) ON CONFLICT (slug) DO NOTHING",
        [sport.slug, sport.name, sport.icon, sport.count]
      );
    }

    for (const [matchIndex, m] of catalog.matches.entries()) {
      // Relative scheduling keeps the simulated board alive on first boot.
      const startTime = m.status === "live"
        ? new Date(Date.now() - (12 + (matchIndex % 5) * 6) * 60_000).toISOString()
        : m.status === "upcoming"
          ? new Date(Date.now() + (25 + (matchIndex % 10) * 14) * 60_000).toISOString()
          : m.startTime;
      await client.query(
        `INSERT INTO matches (id, sport, league, home_team, away_team, start_time, status, minute, score_home, score_away, odds_home, odds_draw, odds_away, featured, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true) ON CONFLICT (id) DO NOTHING`,
        [m.id, m.sport, m.league, m.homeTeam, m.awayTeam, startTime, m.status, m.minute, m.scoreHome, m.scoreAway, m.oddsHome, m.oddsDraw, m.oddsAway, m.featured]
      );
    }

    for (const p of FANTASY_PLAYERS) {
      await client.query(
        `INSERT INTO fantasy_players (id, sport, team, name, role, salary, active)
         VALUES ($1,'cricket',$2,$3,$4,$5,true)
         ON CONFLICT (id) DO UPDATE SET
           team = EXCLUDED.team, name = EXCLUDED.name, role = EXCLUDED.role,
           salary = EXCLUDED.salary, active = true`,
        [p.id, p.team, p.name, p.role, p.salary]
      );
    }

    for (const g of catalog.games) {
      await client.query(
        `INSERT INTO games (id, name, category, provider, playable, integration_status, rtp, volatility, tagline, description, theme, features, how_to, badge, featured, players, max_win, sort_order, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'published')
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, category = EXCLUDED.category, provider = EXCLUDED.provider,
           playable = EXCLUDED.playable, integration_status = EXCLUDED.integration_status,
           rtp = EXCLUDED.rtp, volatility = EXCLUDED.volatility, tagline = EXCLUDED.tagline,
           description = EXCLUDED.description, theme = EXCLUDED.theme, features = EXCLUDED.features,
           how_to = EXCLUDED.how_to, max_win = EXCLUDED.max_win, updated_at = now()`,
        [g.id, g.name, g.category, g.provider, g.playable, g.integrationStatus, g.rtp, g.volatility, g.tagline, g.description, JSON.stringify(g.theme), JSON.stringify(g.features), JSON.stringify(g.howTo), g.badge, g.featured, g.players, g.maxWin, g.sortOrder]
      );
    }

    for (const [index, p] of catalog.promotions.entries()) {
      await client.query(
        `INSERT INTO promotions (id,title,kicker,description,type,badge,theme,ends_at,cta,terms,prize,sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, cta = EXCLUDED.cta, terms = EXCLUDED.terms, prize = EXCLUDED.prize`,
        [p.id, p.title, p.kicker, p.description, p.type, p.badge, p.theme, p.endsAt, p.cta, p.terms, p.prize, index + 1]
      );
    }

    for (const t of catalog.tournaments) {
      const now = Date.now();
      const liveStartDays = t.id === "t1" ? 2 : t.id === "t3" ? 3 : 1;
      const liveEndDays = t.id === "t1" ? 5 : t.id === "t3" ? 10 : 12;
      const startsAt = t.status === "live"
        ? new Date(now - liveStartDays * 86_400_000).toISOString()
        : t.status === "upcoming"
          ? new Date(now + 2 * 86_400_000).toISOString()
          : t.startsAt;
      const endsAt = t.status === "live"
        ? new Date(now + liveEndDays * 86_400_000).toISOString()
        : t.status === "upcoming"
          ? new Date(now + 7 * 86_400_000).toISOString()
          : t.endsAt;
      await client.query(
        `INSERT INTO tournaments (id,name,game_id,prize_pool,starts_at,ends_at,status,participants,leaderboard)
         VALUES ($1,$2,$3,$4,$5,$6,$7,0,'[]'::jsonb)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, game_id = EXCLUDED.game_id, prize_pool = EXCLUDED.prize_pool`,
        [t.id, t.name, t.gameId, t.prizePool, startsAt, endsAt, t.status]
      );
    }

    for (const [key, value, description] of productionSettings()) {
      await client.query(
        `INSERT INTO platform_settings (key, value, description) VALUES ($1,$2,$3)
         ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description`,
        [key, JSON.stringify(value), description]
      );
    }
    // Retired gating settings stay in place for history but are neutralised on
    // existing deployments; the application no longer reads either of them.
    await client.query(
      `UPDATE platform_settings SET value = 'false'::jsonb,
         description = 'Legacy setting (unused; no KYC step is required)'
       WHERE key = 'kycRequired' AND value IS DISTINCT FROM 'false'::jsonb`
    );
    await client.query(
      `UPDATE platform_settings SET value = '0'::jsonb,
         description = 'Legacy setting (unused; admin approval is the only withdrawal gate)'
       WHERE key = 'withdrawalWagerMultiplier' AND value IS DISTINCT FROM '0'::jsonb`
    );

    for (const [slug, title, category, body] of CONTENT_PAGES) {
      await client.query(
        `INSERT INTO content_pages (slug, title, category, body, status) VALUES ($1,$2,$3,$4,'published')
         ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, category = EXCLUDED.category, body = EXCLUDED.body`,
        [slug, title, category, body]
      );
    }
    const helpPages = Array.isArray(catalog.helpArticles) ? catalog.helpArticles : [];
    for (const page of helpPages) {
      await client.query(
        `INSERT INTO content_pages (slug, title, category, body, status) VALUES ($1,$2,$3,$4,'published')
         ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, category = EXCLUDED.category, body = EXCLUDED.body`,
        [`help-${page.slug}`, page.title, page.category, page.body]
      );
    }

    let masterId = null;
    if (admin) {
      const existingMaster = await client.query(
        "SELECT id FROM accounts a JOIN roles r ON r.code = a.role_code WHERE r.code = 'master_admin' ORDER BY a.created_at LIMIT 1"
      );
      masterId = existingMaster.rows[0]?.id || null;
      if (!masterId) {
        const created = await client.query(
          `INSERT INTO accounts (username, email, password_hash, display_name, role_code, parent_id, referral_code, status,
             balance, xp, level, country, avatar_seed, last_login_at, suspended_reason, created_at, updated_at,
             two_factor_enabled, marketing_opt_in, auth_provider, email_verified)
           VALUES ($1,$2,$3,$4,'master_admin',NULL,$5,'active',0,0,1,$6,$7,NULL,NULL,now(),now(),false,false,'password',true)
           RETURNING id`,
          [admin.username, admin.email, hashPassword(admin.password), admin.name, randomReferral("TEAM"), process.env.BOOTSTRAP_ADMIN_COUNTRY || "Global", randomToken(3)]
        );
        masterId = created.rows[0].id;
        console.log(`Bootstrap Master Admin created: ${admin.email}`);
      }
    } else {
      const existingMaster = await client.query(
        "SELECT a.id FROM accounts a JOIN roles r ON r.code = a.role_code WHERE r.code = 'master_admin' ORDER BY a.created_at LIMIT 1"
      );
      masterId = existingMaster.rows[0]?.id || null;
    }

    const auditCount = await client.query("SELECT COUNT(*)::int AS count FROM audit_events");
    if (auditCount.rows[0].count === 0) {
      await appendAudit(client, {
        actorId: masterId,
        action: "platform.bootstrap_initialized",
        entityType: "platform",
        entityId: "19xbet365",
        summary: "Production reference data initialized with platform controls and UPI QR deposit settings enabled.",
        after: { catalogue: catalog.games.length, fixtures: catalog.matches.length, depositMode: process.env.DEPOSIT_MODE || "qr" },
        ip: "bootstrap"
      });
      await appendAudit(client, {
        actorId: masterId,
        action: "real_money.disabled",
        entityType: "configuration",
        entityId: "realMoneyEnabled",
        summary: "UPI QR deposits and admin-approved bank withdrawals are configured through platform settings.",
        ip: "bootstrap"
      });
    }

    await client.query("COMMIT");
    console.log(`Bootstrap complete. ${catalog.games.length} games, ${catalog.matches.length} fixtures, ${catalog.sports.length} sports.`);
    if (!needsAdmin) console.log("Existing accounts preserved; bootstrap credentials were not applied.");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    console.error("Bootstrap failed:", error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

await main();
