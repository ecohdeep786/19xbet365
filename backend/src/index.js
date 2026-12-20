import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import compression from "compression";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { config, validateConfig } from "./config.js";
import { loadSession } from "./middleware/auth.js";
import { errorHandler, rateLimit } from "./middleware/common.js";
import { contentSecurityPolicy, originGuard } from "./middleware/security.js";
import { attachWebSocket } from "./ws.js";
import { health, pool, query } from "./db.js";
import { getAllPlatformSettings, settingBool } from "./lib/settings.js";
import authRoutes from "./routes/auth.js";
import publicRoutes from "./routes/public.js";
import playerRoutes from "./routes/player.js";
import betRoutes from "./routes/bets.js";
import gameRoutes from "./routes/games.js";
import depositRoutes from "./routes/deposits.js";
import fantasyRoutes from "./routes/fantasy.js";
import adminFantasyRoutes from "./routes/adminFantasy.js";
import verificationRoutes from "./routes/verification.js";
import withdrawalRoutes from "./routes/withdrawals.js";
import adminComplianceRoutes from "./routes/adminCompliance.js";
import adminRoutes from "./routes/admin.js";
import { startDemoSettlementWorker } from "./services/sportsbook.js";
import { startFantasyWorker } from "./services/fantasy.js";
import { startLiveFeedWorker } from "./services/liveFeed.js";

validateConfig();

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..", "..");
const frontendRoot = join(root, "frontend");
const distRoot = join(frontendRoot, "dist");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", Number(config.trustProxy) || config.trustProxy || 1);

app.use(helmet({
  contentSecurityPolicy: config.isProduction
    ? contentSecurityPolicy({ upgradeInsecureRequests: !config.allowLocalOrigin })
    : false,
  crossOriginEmbedderPolicy: false,
  hsts: config.isProduction && !config.allowLocalOrigin
    ? { maxAge: 15552000, includeSubDomains: true, preload: false }
    : false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
app.use(compression());
app.use(express.json({
  limit: "1mb",
  verify: (req, _res, buffer) => {
    // Kept in memory only long enough for signed webhook verification.
    if (req.originalUrl.startsWith("/api/deposits/qr/webhook")) req.rawBody = Buffer.from(buffer);
  }
}));
app.use(cookieParser());
app.use(originGuard(config.appOrigins));

// Liveness and readiness probes are intentionally cheap and outside the API
// rate limiter so orchestrators can probe the container during traffic spikes.
app.get("/healthz", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ status: "ok", uptime: process.uptime() });
});
app.get("/readyz", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const db = await health();
    res.json({ status: "ready", db });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});

app.use("/api", rateLimit({ windowMs: 60_000, max: 600 }));
app.use("/api", async (req, res, next) => {
  try {
    const session = await loadSession(req);
    req.account = session?.account || null;
    req.blocked = session?.blocked || null;
    if (req.blocked && req.path !== "/auth/logout") {
      return res.status(403).json({
        error: "account_unavailable",
        message: "This account is not available. Contact support for assistance."
      });
    }

    const path = req.path || "";
    const isRead = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    const isWrite = !isRead;
    const settings = await getAllPlatformSettings();

    // Maintenance mode pauses every gameplay and money-movement write while
    // leaving sign-in, staff controls, read-only browsing and signed payment
    // callbacks available so operations can recover safely.
    const maintenance = settingBool(settings.maintenanceMode, false);
    const pausedRoots = ["/games", "/bets", "/fantasy", "/deposits", "/withdrawals"];
    const hitsPausedRoot = pausedRoots.some((root) => path === root || path.startsWith(`${root}/`));
    const isPaymentWebhook = path === "/deposits/qr/webhook";
    if (maintenance && isWrite && hitsPausedRoot && !isPaymentWebhook) {
      return res.status(503).json({
        error: "maintenance_mode",
        message: "19xbet365 is under scheduled maintenance. Play, bets, deposits and withdrawals are paused. Please try again shortly."
      });
    }

    if (req.account) {
      const staffRoles = new Set(["master_admin", "admin", "sub_admin", "agent"]);
      const isStaff = staffRoles.has(req.account.role);
      const sessionInfo = req.account.session || {};
      if (!isStaff) {
        const startedAt = sessionInfo.startedAt ? new Date(sessionInfo.startedAt).getTime() : null;
        const sessionLimit = Number(sessionInfo.sessionLimitMinutes || 0);
        const statusProbe = path === "/player/session-status" || path === "/auth/logout";
        if (sessionLimit > 0 && startedAt && !statusProbe && Date.now() - startedAt >= sessionLimit * 60_000) {
          await query("UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [sessionInfo.id]).catch(() => {});
          return res.status(401).json({
            error: "session_limit_reached",
            message: "Your session time limit has been reached. Sign in again to continue."
          });
        }

        const realityMinutes = Number(sessionInfo.realityCheckMinutes || 0);
        const isPlayOrMoneyWrite = isWrite && hitsPausedRoot && !isPaymentWebhook;
        if (realityMinutes > 0 && isPlayOrMoneyWrite) {
          const anchor = sessionInfo.lastRealityCheckAt
            ? new Date(sessionInfo.lastRealityCheckAt).getTime()
            : startedAt;
          if (anchor && Date.now() - anchor >= realityMinutes * 60_000) {
            return res.status(403).json({
              error: "reality_check_due",
              message: "Time for a reality check. Review your session time and limits, then press Continue playing."
            });
          }
        }
      }
    }
    return next();
  } catch (error) {
    return next(error);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/player", playerRoutes);
app.use("/api/bets", betRoutes);
app.use("/api/games", gameRoutes);
app.use("/api/deposits", depositRoutes);
app.use("/api/fantasy", fantasyRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/withdrawals", withdrawalRoutes);
app.use("/api/admin/fantasy", adminFantasyRoutes);
app.use("/api/admin/compliance", adminComplianceRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", publicRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({ error: "not_found", message: "That API route does not exist." });
});

if (existsSync(distRoot)) {
  app.use(express.static(distRoot, {
    maxAge: config.isProduction ? "1h" : 0,
    setHeaders: (res, path) => {
      if (path.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache");
    }
  }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/ws")) return next();
    const indexFile = join(distRoot, "index.html");
    if (!existsSync(indexFile)) return next();
    return res.sendFile(indexFile);
  });
} else {
  app.get("/", (req, res) => {
    res.type("html").send(`<!doctype html><html><body style="font-family:system-ui;background:#07111f;color:#eaf6ff;padding:40px">
      <h1>19xbet365 API is running</h1>
      <p>The frontend build was not found. Build the frontend before starting this service.</p>
      <p>API health: <a style="color:#66f6e3" href="/api/health">/api/health</a></p>
    </body></html>`);
  });
}

app.use(errorHandler);

const server = createServer(app);
attachWebSocket(server);

async function assertDatabaseReady() {
  try {
    await pool.query("SELECT 1");
    const schema = await pool.query("SELECT to_regclass('public.accounts') AS accounts");
    if (!schema.rows[0]?.accounts) {
      throw new Error("The database schema is not initialized. Run `npm run db:bootstrap` (production) or `npm run db:seed` (development) before starting the API.");
    }
  } catch (error) {
    console.error(`[startup] Database check failed: ${error.message}`);
    process.exit(1);
  }
}

await assertDatabaseReady();

server.listen(config.port, config.host, () => {
  console.log(`[19xbet365] ${config.env} server listening on ${config.host}:${config.port}`);
  console.log(`[19xbet365] public origins: ${config.appOrigins.length ? config.appOrigins.join(", ") : "(same-origin requests only)"}`);
  console.log(`[19xbet365] static frontend: ${existsSync(distRoot) ? distRoot : "not built"}`);
  if (config.allowLoopbackDatabase || config.allowLocalOrigin || config.allowInsecureCookie) {
    console.warn("[19xbet365] Local rehearsal overrides are active. Do not use these flags on the public deployment.");
  }
  console.log("[19xbet365] INR gaming platform active: internal QR deposits credit 1:1; withdrawals require KYC, 3x wagering and Master Admin approval.");
  if (config.demoSettlementEnabled) startDemoSettlementWorker();
  startFantasyWorker();
  startLiveFeedWorker();
});

async function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (error) => {
  console.error("[unhandledRejection]", error);
});
