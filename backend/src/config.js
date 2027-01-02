/**
 * Central runtime configuration and production guardrails.
 *
 * The product never falls back to a loopback database or a local-only runtime.
 * Production requires an explicit DATABASE_URL and APP_ORIGIN, and refuses a
 * loopback database unless an operator deliberately opts into a local rehearsal.
 */

const truthy = (value, fallback = false) => {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
};

const csv = (value) => String(value || "")
  .split(",")
  .map((item) => item.trim().replace(/\/$/, ""))
  .filter(Boolean);

export const nodeEnv = process.env.NODE_ENV || "development";
export const isProduction = nodeEnv === "production";

export const config = {
  env: nodeEnv,
  isProduction,
  host: process.env.HOST || "0.0.0.0",
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || "",
  databaseSsl: String(process.env.DATABASE_SSL || "").toLowerCase(),
  appOrigins: csv(process.env.APP_ORIGIN),
  trustProxy: process.env.TRUST_PROXY || "1",
  sessionCookieSecure: truthy(process.env.SESSION_COOKIE_SECURE, isProduction),
  paymentsLive: process.env.PAYMENTS_LIVE_ENABLED === "true",
  qrWebhookSecret: process.env.QR_PAYMENT_WEBHOOK_SECRET || "",
  qrWebhookSecretPrevious: process.env.QR_PAYMENT_WEBHOOK_SECRET_PREVIOUS || "",
  qrWebhookToleranceSeconds: Math.max(30, Number(process.env.QR_PAYMENT_WEBHOOK_TOLERANCE_SECONDS || 300)),
  bankDetailsKey: process.env.BANK_DETAILS_ENCRYPTION_KEY || "",
  allowLoopbackDatabase: truthy(process.env.ALLOW_LOOPBACK_DATABASE, false),
  allowLocalOrigin: truthy(process.env.ALLOW_LOCAL_ORIGIN, false),
  allowInsecureCookie: truthy(process.env.ALLOW_INSECURE_COOKIE, false),
  legacyRegistrationEnabled: truthy(process.env.LEGACY_REGISTRATION_ENABLED, !isProduction),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || "xbet365-ab8fb",
  supportEmail: process.env.SUPPORT_EMAIL || "support@19xbet365.com",
  supportWhatsapp: String(process.env.SUPPORT_WHATSAPP || "").replace(/[^\d]/g, "").slice(0, 15),
  settlementIntervalMs: Math.max(10_000, Number(process.env.DEMO_SETTLEMENT_INTERVAL_MS || 60_000)),
  demoSettlementEnabled: process.env.DEMO_SETTLEMENT !== "off"
};

export function isLoopbackHostname(hostname) {
  const normalized = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return normalized === "localhost"
    || normalized === "127.0.0.1"
    || normalized === "::1"
    || normalized.endsWith(".localhost");
}

function originIsLoopback(origin) {
  try {
    return isLoopbackHostname(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/**
 * Validate configuration at process start. Throws a single readable error that
 * names every missing or unsafe setting so a deployment never boots half-ready.
 */
export function validateConfig() {
  const errors = [];

  if (!config.databaseUrl) {
    errors.push("DATABASE_URL is required. Provide a PostgreSQL connection string for this environment.");
  } else {
    try {
      const url = new URL(config.databaseUrl);
      if (!["postgres:", "postgresql:"].includes(url.protocol)) {
        errors.push("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
      }
      // Cloud Run mounts Cloud SQL as a Unix socket and libpq-style query
      // parameters (host=/cloudsql/...) are honoured by pg. This is a managed
      // socket, not a loopback TCP connection, so it is allowed in production.
      const socketHost = url.searchParams.get("host") || "";
      const cloudSqlSocket = socketHost.startsWith("/cloudsql/");
      if (config.isProduction && isLoopbackHostname(url.hostname) && !cloudSqlSocket && !config.allowLoopbackDatabase) {
        errors.push(
          "DATABASE_URL points to a loopback host. Use the managed PostgreSQL hostname in production. " +
          "For a local production rehearsal only, set ALLOW_LOOPBACK_DATABASE=true."
        );
      }
    } catch {
      errors.push("DATABASE_URL is not a valid URL.");
    }
  }

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    errors.push("PORT must be an integer between 1 and 65535.");
  }

  if (config.isProduction) {
    if (!config.appOrigins.length) {
      errors.push("APP_ORIGIN is required in production (for example https://play.example.com).");
    }
    for (const origin of config.appOrigins) {
      let parsed;
      try {
        parsed = new URL(origin);
      } catch {
        errors.push(`APP_ORIGIN entry "${origin}" is not a valid URL.`);
        continue;
      }
      if (parsed.protocol !== "https:" && !(config.allowLocalOrigin && isLoopbackHostname(parsed.hostname))) {
        errors.push(`APP_ORIGIN "${origin}" must use https:// in production.`);
      }
      if (isLoopbackHostname(parsed.hostname) && !config.allowLocalOrigin) {
        errors.push(`APP_ORIGIN "${origin}" is a loopback origin. Set the public origin or use ALLOW_LOCAL_ORIGIN=true for a local rehearsal.`);
      }
    }
    if (!config.sessionCookieSecure && !config.allowInsecureCookie) {
      errors.push("SESSION_COOKIE_SECURE must remain enabled in production. Use ALLOW_INSECURE_COOKIE=true only for a local HTTP rehearsal.");
    }
    if (config.paymentsLive && config.allowLocalOrigin) {
      errors.push("PAYMENTS_LIVE_ENABLED cannot be combined with a local rehearsal origin.");
    }
    if (!config.bankDetailsKey || config.bankDetailsKey.length < 16) {
      errors.push("BANK_DETAILS_ENCRYPTION_KEY must be set to a strong secret of at least 16 characters in production (used to encrypt bank payout details and TOTP 2FA secrets at rest).");
    }
  }

  if (errors.length) {
    const error = new Error(`Invalid configuration:\n - ${errors.join("\n - ")}`);
    error.code = "invalid_configuration";
    throw error;
  }

  return config;
}

export function describeRuntime() {
  return {
    env: config.env,
    host: config.host,
    port: config.port,
    origins: config.appOrigins,
    secureCookies: config.sessionCookieSecure,
    paymentsLive: config.paymentsLive,
    databaseTls: config.databaseSsl || "connection-string",
    settlementWorker: config.demoSettlementEnabled
  };
}
