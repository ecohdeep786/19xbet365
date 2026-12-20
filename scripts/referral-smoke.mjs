import { ensureCollectionQr } from "./test-qr.mjs";
const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const stamp = Date.now();

function makeClient() {
  let cookie = "";
  async function req(path, options = {}) {
    const res = await fetch(base + path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }
    });
    for (const c of res.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    if (!res.ok) throw new Error(`${res.status} ${path}: ${JSON.stringify(data)}`);
    return data;
  }
  return { req };
}

try {
  await ensureCollectionQr(base);
  // Referrer code comes from the seeded QA player.
  const seeded = makeClient();
  await seeded.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" }) });
  const referrer = await seeded.req("/api/player/referrals");

  // New player starts empty and uses the referral code.
  const player = makeClient();
  const register = await player.req("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: `referral.${stamp}@19xbet365.test`,
      password: "19XTest#2026",
      displayName: "Referral QA",
      referralCode: referrer.code
    })
  });
  const before = Number(register.user.balance);

  // Fund the player through the internal QR deposit flow (admin-verified).
  const admin = makeClient();
  await admin.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@19xbet365.test", password: "19X#2026" }) });
  const order = await player.req("/api/deposits", { method: "POST", body: JSON.stringify({ amount: 100 }) });
  const utr = `7${String(stamp).slice(-9)}01`;
  await admin.req(`/api/admin/deposits/${order.deposit.id}/approve`, {
    method: "POST",
    body: JSON.stringify({ utr, paidAmount: 100, note: "Referral smoke funding" })
  });

  const play = await player.req("/api/games/dice-roll/play", { method: "POST", body: JSON.stringify({ stake: 10, params: { target: 50, direction: "over" } }) });
  const referral = await seeded.req("/api/player/referrals");
  const reward = referral.referrals.find((item) => item.display_name === "Referral QA" && item.status === "rewarded");
  const after = Number(play.balance);
  const checks = {
    startedEmpty: before === 0,
    depositCredited: Number(order.deposit.amount) === 100,
    playSettledWithReferralReward: after >= 1080 && after <= 1200,
    referralRewarded: Boolean(reward)
  };
  const pass = Object.values(checks).every(Boolean);
  console.log(JSON.stringify({ before, after, expectedReferralReward: 1000, checks, pass }, null, 2));
  if (!pass) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
