-- 19xbet365 - Admin-uploaded real collection QR image for deposits.
-- Idempotent migration.

INSERT INTO platform_settings (key, value, description)
VALUES ('depositQrImageData', '""'::jsonb, 'Uploaded collection QR image (data URL) shown to players on the deposit page')
ON CONFLICT (key) DO NOTHING;

INSERT INTO platform_settings (key, value, description)
VALUES ('depositUpiId', '""'::jsonb, 'Collection UPI ID (optional when a collection QR image is uploaded)')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description;

UPDATE platform_settings
SET description = 'Payment QR image URL fallback (optional; prefer uploading a collection QR image)'
WHERE key = 'depositQrImageUrl';
