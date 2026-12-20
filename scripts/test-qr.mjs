import QRCodeModule from "../backend/node_modules/qrcode/lib/index.js";

const QRCode = QRCodeModule.default || QRCodeModule;

/** Generate a real scannable PNG data URL used by QA tests to simulate an admin-uploaded collection QR. */
export async function testCollectionQr(label = "19xbet365 QA collection") {
  return QRCode.toDataURL(`upi://pay?pa=19xbet365@upi&pn=${encodeURIComponent("19xbet365 QA")}&cu=INR&tn=${encodeURIComponent(label)}`, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 360,
    color: { dark: "#1d4268", light: "#ffffff" }
  });
}

/**
 * Log in as the seeded Master Admin and publish an uploaded collection QR
 * through the real admin settings endpoint. Returns the uploaded data URL.
 */
export async function ensureCollectionQr(base, { email = "admin@19xbet365.test", password = "19X#2026" } = {}) {
  let cookie = "";
  async function req(path, options = {}) {
    const res = await fetch(base + path, {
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
    if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`);
    return data;
  }
  await req("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  const dataUrl = await testCollectionQr();
  await req("/api/admin/settings/depositQrImageData", { method: "PATCH", body: JSON.stringify({ value: dataUrl }) });
  await req("/api/admin/settings/depositUpiId", { method: "PATCH", body: JSON.stringify({ value: "" }) });
  return dataUrl;
}
