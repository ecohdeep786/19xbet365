const buckets = new Map();

export function rateLimit({ windowMs = 60_000, max = 60, key = (req) => req.ip, message = "Too many requests. Try again shortly." } = {}) {
  return (req, res, next) => {
    const bucketKey = key(req) || "global";
    const now = Date.now();
    let bucket = buckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, bucket);
    }
    bucket.count += 1;
    res.setHeader("X-RateLimit-Limit", max);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, max - bucket.count));
    if (bucket.count > max) {
      res.setHeader("Retry-After", Math.ceil((bucket.resetAt - now) / 1000));
      return res.status(429).json({ error: "rate_limited", message });
    }
    return next();
  };
}

export function loginRateLimit() {
  const attempts = new Map();
  return (req, res, next) => {
    const email = String(req.body?.email || "").toLowerCase();
    const ip = req.ip || "unknown";
    const key = `${ip}:${email}`;
    const now = Date.now();
    const record = attempts.get(key);
    if (record && record.resetAt > now && record.count >= 8) {
      return res.status(429).json({
        error: "login_rate_limited",
        message: "Too many sign-in attempts. Wait 15 minutes before trying again."
      });
    }
    if (record && record.resetAt <= now) attempts.delete(key);
    req.recordFailedLogin = () => {
      const current = attempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
      current.count += 1;
      attempts.set(key, current);
    };
    req.clearFailedLogins = () => attempts.delete(key);
    return next();
  };
}

export function jsonError(status, code, message, details = undefined) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}

const PG_ERROR_MAP = {
  "22P02": { status: 400, code: "invalid_identifier", message: "That identifier is not valid." },
  "23505": { status: 409, code: "conflict", message: "That record already exists." },
  "23503": { status: 400, code: "invalid_reference", message: "A linked record was not found or is still in use." },
  "23514": { status: 400, code: "invalid_value", message: "One of the submitted values is not allowed." }
};

export function errorHandler(error, req, res, _next) {
  // Database SQLSTATE codes must never leak to clients as 500 responses.
  const pg = error?.code && PG_ERROR_MAP[error.code] ? PG_ERROR_MAP[error.code] : null;
  const status = pg ? pg.status : (error.status || 500);
  if (status >= 500) console.error("[api]", error);
  const isServerError = status >= 500;
  res.status(status).json({
    error: pg ? pg.code : (isServerError ? "server_error" : (error.code || "request_failed")),
    message: pg ? pg.message : (isServerError ? "Something went wrong. Please try again." : error.message),
    ...(error.details ? { details: error.details } : {})
  });
}
