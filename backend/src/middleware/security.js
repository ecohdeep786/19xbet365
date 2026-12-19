/**
 * Request-origin enforcement for state-changing API calls.
 *
 * Session cookies are SameSite=Lax, and this guard adds a second layer: any
 * browser request that carries an Origin (or Referer) must originate from the
 * configured public origin(s) or the current host. Server-to-server clients
 * that do not send an Origin header continue to work.
 */
export function originGuard(allowedOrigins = []) {
  const allowList = new Set(
    allowedOrigins
      .map((origin) => {
        try { return new URL(origin).origin.toLowerCase(); } catch { return ""; }
      })
      .filter(Boolean)
  );

  return (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

    let rawOrigin = req.headers.origin || "";
    if (!rawOrigin && req.headers.referer) {
      try { rawOrigin = new URL(req.headers.referer).origin; } catch { rawOrigin = ""; }
    }
    if (!rawOrigin) return next();

    let origin;
    try {
      origin = new URL(rawOrigin).origin.toLowerCase();
    } catch {
      return res.status(403).json({ error: "origin_not_allowed", message: "This request origin is not allowed." });
    }

    const ownOrigin = `${req.protocol}://${req.get("host")}`.toLowerCase();
    if (origin === ownOrigin || allowList.has(origin)) return next();

    return res.status(403).json({
      error: "origin_not_allowed",
      message: "This request origin is not allowed."
    });
  };
}

/**
 * Content-Security-Policy compatible with the production SPA and Firebase's
 * email/password identity endpoints. Fonts and all artwork are self-hosted.
 */
export function contentSecurityPolicy({ upgradeInsecureRequests = true } = {}) {
  return {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:"],
      fontSrc: ["'self'"],
      mediaSrc: ["'self'"],
      manifestSrc: ["'self'"],
      workerSrc: ["'self'", "blob:"],
      frameSrc: ["'self'", "https://*.firebaseapp.com"],
      connectSrc: [
        "'self'",
        "ws:",
        "wss:",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://www.googleapis.com",
        "https://*.firebaseapp.com"
      ],
      ...(upgradeInsecureRequests ? { upgradeInsecureRequests: [] } : { upgradeInsecureRequests: null })
    }
  };
}
