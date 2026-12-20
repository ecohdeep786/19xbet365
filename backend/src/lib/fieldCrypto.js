import crypto from "node:crypto";
import { config } from "../config.js";

function encryptionKey() {
  const material = config.bankDetailsKey || (config.isProduction ? "" : "19x-local-development-bank-details-key");
  if (!material) {
    throw Object.assign(new Error("Bank details encryption key is not configured."), { status: 500, code: "encryption_not_configured" });
  }
  return crypto.createHash("sha256").update(material, "utf8").digest();
}

/** AES-256-GCM envelope encryption for sensitive bank details stored at rest. */
export function encryptJson(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(value ?? null), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptJson(payload) {
  if (!payload || typeof payload !== "string") return null;
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("Unsupported encrypted field format.");
  const [, iv, tag, data] = parts;
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

export function isEncryptedPayload(value) {
  return typeof value === "string" && value.startsWith("v1:");
}
