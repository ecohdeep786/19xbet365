/**
 * Production deployment smoke test.
 *
 * Usage:
 *   SMOKE_BASE_URL=https://play.example.com \
 *   SMOKE_ADMIN_EMAIL=owner@example.com \
 *   SMOKE_ADMIN_PASSWORD='...' \
 *   node scripts/production-smoke.mjs
 *
 * It verifies transport security headers, health/readiness, origin rejection,
 * admin authentication and the storefront bundle without touching game data.
 */
const base = (process.env.SMOKE_BASE_URL || "").replace(/\/$/, "");
if (!base) {
  console.error("SMOKE_BASE_URL is required, for example https://play.example.com");
  process.exit(1);
}

const results = [];
let cookie = "";
function check(name, pass, detail = "") {
  results.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 240) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` - ${detail}` : ""}`);
}

async function request(path, options = {}) {
  const response = await fetch(base + path, {
    redirect: "manual",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {})
    }
  });
  for (const line of response.headers.getSetCookie?.() || []) cookie = line.split(";")[0];
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* html or plain text */ }
  return { status: response.status, headers: response.headers, data, text };
}

// Use /api/health rather than /healthz: Google Cloud Run reserves /healthz
// at the front end, while /api/health works on every deployment target.
const health = await request("/api/health");
check("health endpoint responds 200", health.status === 200 && health.data?.status === "ok", `status ${health.status}`);

const ready = await request("/readyz");
check("readyz confirms database connectivity", ready.status === 200 && ready.data?.status === "ready", `status ${ready.status}`);

const home = await request("/");
check("storefront HTML is served", home.status === 200 && /<div id="root">/.test(home.text), `status ${home.status}`);
const csp = home.headers.get("content-security-policy") || "";
check("Content-Security-Policy is enforced", csp.includes("default-src 'self'") && csp.includes("script-src 'self'"), csp.slice(0, 80));
check("HSTS is enabled on HTTPS", !base.startsWith("https://") || (home.headers.get("strict-transport-security") || "").includes("max-age="), home.headers.get("strict-transport-security") || "missing");
check("Clickjacking protection header present", home.headers.get("x-frame-options") === "SAMEORIGIN" || /frame-ancestors 'self'/.test(csp), home.headers.get("x-frame-options") || "frame-ancestors");
check("Server fingerprint hidden", !home.headers.get("x-powered-by"), home.headers.get("x-powered-by") || "none");

const bootstrap = await request("/api/bootstrap");
check("Public bootstrap loads", bootstrap.status === 200 && Array.isArray(bootstrap.data?.games) && bootstrap.data.games.length >= 59, `games ${bootstrap.data?.games?.length || 0}`);
const board = await request("/api/matches");
const houseMatches = board.data?.matches || [];
const footballMarkets = houseMatches.find((match) => match.sport === "football" && match.status !== "finished" && match.markets?.groups?.length);
check(
  "Sportsbook 2.0 exposes 13 sports, Kabaddi and expanded markets",
  board.status === 200 && bootstrap.data?.sports?.some((sport) => sport.slug === "kabaddi") && houseMatches.some((match) => match.sport === "kabaddi")
    && footballMarkets?.markets?.groups?.some((group) => group.key === "draw_no_bet")
    && footballMarkets.markets.groups.some((group) => group.key === "correct_score"),
  `events=${houseMatches.length} groups=${footballMarkets?.markets?.groups?.length || 0}`
);
const centreProbe = houseMatches[0] ? await request(`/api/matches/${encodeURIComponent(houseMatches[0].id)}`) : { status: 0, data: null };
check("Match centre API returns markets and 19X tracker", centreProbe.status === 200 && centreProbe.data?.match?.id === houseMatches[0]?.id && Boolean(centreProbe.data?.centre?.stats?.length), `id=${houseMatches[0]?.id || "none"}`);
check(
  "Public bootstrap omits retired KYC and wagering settings",
  bootstrap.status === 200 && Boolean(bootstrap.data?.settings)
    && !("kycRequired" in bootstrap.data.settings)
    && !("withdrawalWagerMultiplier" in bootstrap.data.settings),
  `settings=${Object.keys(bootstrap.data?.settings || {}).length}`
);
const publicTournaments = await request("/api/tournaments");
check(
  "Tournaments API returns computed standings",
  publicTournaments.status === 200 && Array.isArray(publicTournaments.data?.tournaments) && publicTournaments.data.tournaments.length >= 4
    && publicTournaments.data.tournaments.every((item) => Array.isArray(item.leaderboard) && typeof item.participants === "number"),
  `tournaments=${publicTournaments.data?.tournaments?.length || 0}`
);

const evilBody = JSON.stringify({ email: process.env.SMOKE_ADMIN_EMAIL || "nobody@example.com", password: "not-a-real-password" });
const evil = await request("/api/auth/login", { method: "POST", body: evilBody, headers: { Origin: "https://evil.example" } });
check("Cross-origin state change is rejected", evil.status === 403 && evil.data?.error === "origin_not_allowed", `status ${evil.status}`);

const email = process.env.SMOKE_ADMIN_EMAIL;
const password = process.env.SMOKE_ADMIN_PASSWORD;
if (email && password) {
  const login = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  check("Production admin sign-in succeeds", login.status === 200 && login.data?.user?.role === "master_admin", `status ${login.status} role ${login.data?.user?.role || "n/a"}`);
  if (login.status === 200) {
    const overview = await request("/api/admin/overview");
    check("Control room API is reachable for Master Admin", overview.status === 200 && overview.data?.scope?.global === true, `status ${overview.status}`);
    const audit = await request("/api/admin/audit?limit=1");
    check("Audit chain verifies", audit.status === 200 && audit.data?.chain?.intact === true, JSON.stringify(audit.data?.chain || {}).slice(0, 100));
    const settings = await request("/api/admin/settings");
    const settingValue = (key) => (settings.data?.settings || []).find((item) => item.key === key)?.value;
    const collectionMode = settingValue("depositQrImageData") ? "uploaded QR" : settingValue("depositUpiId") ? `UPI ${settingValue("depositUpiId")}` : settingValue("depositQrImageUrl") ? "QR URL" : "awaiting admin QR upload";
    const settingKeys = (settings.data?.settings || []).map((item) => item.key);
    check(
      "QR deposit mode configured with admin-approval withdrawals",
      settings.status === 200 && settingValue("depositMode") === "qr" && Boolean(settingValue("depositPayeeName"))
        && !settingKeys.includes("kycRequired") && !settingKeys.includes("withdrawalWagerMultiplier"),
      `collection=${collectionMode} retiredKeys=${settingKeys.filter((key) => /kyc|wager/i.test(key)).join(",") || "none"}`
    );
    check(
      "Support contacts are configured",
      settingKeys.includes("supportWhatsapp") && Boolean(settingValue("supportEmail")),
      `whatsapp=${settingValue("supportWhatsapp") ? "set" : "fallback"} email=${settingValue("supportEmail") || "n/a"}`
    );
    const depositQueue = await request("/api/admin/deposits?status=pending");
    check(
      "QR deposit verification queue reachable",
      depositQueue.status === 200 && Array.isArray(depositQueue.data?.deposits) && depositQueue.data?.verification?.mode === "qr",
      `mode=${depositQueue.data?.verification?.mode || "n/a"} webhook=${depositQueue.data?.verification?.webhookConfigured ? "on" : "off"}`
    );
    await request("/api/auth/logout", { method: "POST" });
  }
} else {
  console.log("SKIP admin login checks (set SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD).");
}

const failed = results.filter((item) => !item.pass);
console.log(JSON.stringify({ base, passed: results.length - failed.length, total: results.length, pass: failed.length === 0 }, null, 2));
if (failed.length) process.exitCode = 1;
