# Internal QR Deposits and Bank Withdrawals

**Status:** implemented end-to-end (API, PostgreSQL migrations `004` and `009`, player UI, Master Admin review, tests). Admin approval is the only payment gate: player KYC, email-verification gates and the 3× wagering requirement were removed on 2 January 2027. Operators remain responsible for licensing, AML/sanctions, tax and payment compliance in the jurisdictions they serve.

## Model

19xbet365 does not use a Razorpay-style hosted checkout or PSP SDK. The product has its own wallet flow held in **INR (₹)**:

1. **Credit rate:** verified UPI QR payments are credited 1:1 in INR to the player's wallet.
2. **Deposit:** the player chooses an amount and gets a payment QR. Master Admin uploads the real collection QR image in **Configuration → Deposit QR & payment collection**; every order shows that uploaded QR. The player scans it, pays the exact amount with any UPI app and submits the UTR. When the payment is verified, the paid amount is credited in INR to the player's wallet and they can play.
3. **New players start empty:** registration credits `₹0`. There is no welcome allocation; a player must complete a verified deposit before playing.
4. **Withdrawal:** a signed-in player with sufficient balance submits the amount and full bank details. There is no KYC record, email-verification check or wagering requirement. The request debits the wallet immediately. Master Admin approves it, transfers the funds to the registered bank account, and records the bank/UPI reference as paid. Rejection or cancellation refunds the debited amount.

`realMoneyEnabled` remains a legacy hard-locked flag and is not used to gate this internal QR flow. There is no automatic PSP/bank payout API; payouts are manual bank transfers approved and recorded by Master Admin. `kycRequired` and `withdrawalWagerMultiplier` are retired settings kept in the database only for history (`false` / `0` since the 2 January 2027 bootstrap) and hidden from admin/public settings APIs.

## Deposit QR generation and admin QR upload

Master Admin uploads the collection QR image in **Configuration → Deposit QR & payment collection** (`platform_settings.depositQrImageData`). The browser resizes/compresses the PNG/JPG/WebP image (max 720px, ≤700,000-char data URL) and saves it through `PATCH /api/admin/settings/depositQrImageData`. The backend only accepts image data URLs (`data:image/png|jpeg|webp;base64,...`) or an empty string, rejects payloads over 900,000 chars, and audits the change without recording the base64 image. The Express JSON body limit is `1mb`.

QR priority when an order is created:

1. `depositQrImageData` — the admin-uploaded collection QR image (preferred; shown on every deposit order).
2. `depositQrImageUrl` — an optional static QR URL if no upload exists.
3. Dynamic UPI QR generated from `depositUpiId` / `depositPayeeName` for the exact order amount.

If none of these is configured, order creation fails closed with `503 qr_not_configured`. Fresh seed/bootstrap defaults ship with blank `depositUpiId` and `depositQrImageData`; live deployment shows a "collection is being set up" notice until the operator uploads the real QR and the Admin Deposits page warns when no QR is published.

Each `POST /api/deposits` creates a unique `deposit_requests` order:

| Field | Description |
| --- | --- |
| `reference` | Server-generated `19X-XXXXXXXX` (unambiguous alphabet, unique). Also shown on the page (copied into the dynamic QR `tr` / `tn` fields when a dynamic QR is used). |
| `amount` | Player-chosen INR amount, between `depositMin` and `depositMax`. |
| `payment_currency` | `INR`. |
| `qr_payload` | UPI intent string built when `depositUpiId` is configured: `upi://pay?pa=<depositUpiId>&pn=<depositPayeeName>&am=<amount>&cu=INR&tr=<reference>&tn=19xbet365 <reference>`. Informational when an uploaded static QR is used. |
| `qr_image_data` | Admin-uploaded collection QR data URL when configured; otherwise a server-rendered PNG data URL of the amount QR (`qrcode`, navy `#1d4268` on white). Returned to the player and stored with the order. |
| `qr_expires_at` | `now() + depositQrExpiryMinutes` (default 20 minutes). After expiry the UI shows "QR expired"; a fresh QR can be generated. |
| `status` | `pending` until verified/cancelled/rejected. |

Guards:

- A player with a pending order that already has a UTR awaiting verification cannot create another QR (`verification_pending`).
- Up to three unpaid active QRs can exist per account.
- A pending order cannot be cancelled after a UTR has been submitted.
- Email verification is not required to create a deposit or submit a UTR.

## Payment verification

Two verification paths credit the same atomic ledger transaction (`deposit_requests` → `approved`, wallet `deposit` entry, notification, audit `deposit.credited`):

### 1. Automatic signed QR notification (preferred)

`POST /api/deposits/qr/webhook`

Headers:

- `Content-Type: application/json`
- `x-19x-signature: <hex HMAC-SHA256 of the raw request body using QR_PAYMENT_WEBHOOK_SECRET>` (`sha256=<hex>` is also accepted)

Payload:

```json
{
  "eventId": "bank-notify-0001",
  "reference": "19X-ABCD2345",
  "utr": "426855129001",
  "amount": 500,
  "currency": "INR"
}
```

Behaviour:

- Missing `QR_PAYMENT_WEBHOOK_SECRET` → `503 verification_not_configured` (fail closed).
- Missing/invalid HMAC → `401 invalid_signature`.
- Invalid payload fields → `400`.
- Events are stored in `qr_payment_events` keyed by `provider_event_id`, so retries are idempotent (`200 duplicate: true`).
- Amount must match the order within 0.01 (`422 amount_mismatch` otherwise; nothing is credited and the event is logged as rejected for reconciliation).
- Only `INR` is accepted.
- The order reference is matched case-insensitively; ambiguous references are rejected.
- A UTR can only be attached to one pending/approved deposit (`duplicate_utr`).
- An already-approved order with the same UTR returns `200` idempotently; a different UTR for an already credited order is rejected as `already_credited` for review.
- Credited amount equals the order/paid amount (1:1 in INR). No deposit bonus is applied.

The player's Deposit page polls `GET /api/deposits/:id` every three seconds while an order is pending and refreshes the session balance when it becomes `credited`.

### 2. Master Admin verification

`POST /api/admin/deposits/:id/approve` (Master Admin only)

```json
{ "utr": "426855129001", "paidAmount": 500, "note": "Matched in bank statement" }
```

- The UTR must already be submitted by the player or supplied by the admin.
- `paidAmount` defaults to the order amount; the received amount is what gets credited 1:1 in INR.
- The admin UI (`Control room → Deposit review`) shows order reference, submitted UTR, amount, stage and a verification modal prefilled with the UTR and received amount.
- Rejection (`POST /api/admin/deposits/:id/reject`) requires a reason and notifies the player; nothing is credited.

## Bank withdrawal

Bank withdrawals are gated only by standard request validation and Master Admin approval. `GET /api/withdrawals/config` returns `{ enabled, min, max, canRequest }`; there is no wagering progress panel, KYC status or email-verification block. Legacy `withdrawal_requests` wagering columns remain `NOT NULL DEFAULT 0` for schema compatibility and are not populated or serialized. The `/api/verification` endpoint and all `/api/admin/compliance/kyc*` endpoints were removed.

### Bank details collected

`POST /api/withdrawals` validates and stores:

| Field | Rule |
| --- | --- |
| `amount` | `withdrawalMin`–`withdrawalMax` (default ₹500–₹50,000), ≤ available balance |
| `accountHolderName` | 2–120 chars, must contain a letter |
| `bankName` | 2–100 chars |
| `accountNumber` | 6–34 digits |
| `confirmAccountNumber` | must match `accountNumber` |
| `ifscCode` | `^[A-Z]{4}0[A-Z0-9]{6}$` (normalised uppercase) |
| `upiId` | optional, valid UPI ID format |

On request:

- Wallet is debited immediately with a `withdrawal_request` ledger entry.
- The `withdrawal_requests` row stores the encrypted bank fields (`bank_details_encrypted`; legacy plaintext columns are scrubbed after migration), a masked destination (`********9012 · SBIN0001234`) for player history/audit. Legacy wagering snapshot columns remain at their column defaults and are not returned.
- Only one pending/approved withdrawal per player is allowed.
- Player history exposes only masked account details.
- Player cancellation (`POST /api/withdrawals/:id/cancel`) is allowed while pending and refunds the debited INR amount.

### Master Admin payout flow

`GET /api/admin/compliance/withdrawals` (Master Admin only) returns requests with bank details masked by default (account number and UPI). `POST /api/admin/compliance/withdrawals/:id/reveal-bank` requires a reason (minimum 4 characters), returns the full decrypted bank details and appends an immutable `withdrawal.bank_details_revealed` audit event.

1. `POST /api/admin/compliance/withdrawals/:id/approve` — moves `pending → approved`; notifies player.
2. Master Admin transfers the amount to the bank account outside the platform and calls `POST /api/admin/compliance/withdrawals/:id/paid` with `{ paymentReference }` → `approved → paid`; notifies player with the bank reference.
3. `POST /api/admin/compliance/withdrawals/:id/reject` — allowed from `pending` or `approved`; refunds the debited INR amount to the wallet and notifies the player.

All review, approval, rejection and paid actions are Master-only and appended to the hash-chained audit trail (audit summaries mask full account numbers; full details remain only in the Master-only withdrawal table/API).

## Configuration

Platform settings (Master Admin → Configuration):

| Key | Default | Purpose |
| --- | --- | --- |
| `depositMode` | `qr` | `qr`, `manual_review`, `sandbox` (all enable the internal QR flow; `sandbox` shows a test-mode notice) or `disabled` |
| `depositQrImageData` | env `DEPOSIT_QR_IMAGE_DATA` or empty (upload in Admin UI) | Admin-uploaded real collection QR image (PNG/JPG/WebP data URL). When set, every deposit order displays this QR. |
| `depositUpiId` | env `DEPOSIT_UPI_ID` or empty | Optional collection UPI ID used to build a dynamic amount QR (and `qr_payload`) when no QR image is uploaded |
| `depositPayeeName` | env `DEPOSIT_PAYEE_NAME` or `19xbet365` | Payee name in the dynamic QR and deposit page |
| `depositQrExpiryMinutes` | `20` | QR validity window (1–1440) |
| `depositQrImageUrl` | env `DEPOSIT_QR_IMAGE_URL` or empty | Optional static QR URL fallback when no QR is uploaded |
| `depositInstructions` | env or default | Instructions shown on the deposit page |
| `depositMin` / `depositMax` | `50` / `100000` | Deposit range |
| `withdrawalsEnabled` | env `WITHDRAWALS_ENABLED` or `true` | Enable bank withdrawal requests |
| `withdrawalMin` / `withdrawalMax` | `500` / `50000` | Withdrawal range |
| `supportWhatsapp` | env `SUPPORT_WHATSAPP` or empty | Optional support WhatsApp number (digits including country code, 8–15 digits); direct `wa.me` links shown when set, email fallback otherwise. Master Admin-only, validated 400 on invalid input. |

Retired settings: `kycRequired` and `withdrawalWagerMultiplier` are no longer editable or returned by admin/public settings endpoints. Bootstrap and seed keep them in `platform_settings` only for history (`false` / `0`).

Environment secret:

```text
QR_PAYMENT_WEBHOOK_SECRET=<long random secret shared with the bank/UPI notification relay>
```

Local development/QA: `QR_PAYMENT_WEBHOOK_SECRET=19x-local-qr-webhook-secret` is set in the untracked `backend/.env`; CI sets `ci-qr-webhook-secret`. On Cloud Run the production secret is stored in Secret Manager (`xbet-qr-webhook-secret`) and injected as `QR_PAYMENT_WEBHOOK_SECRET`.

The legacy `depositBonusTiers` setting is removed by migration `004`; deposits credit the paid amount only. Legacy `bonus_grants` rows remain in the schema for historical data.

## Database tables/columns (migrations `004` and `009`)

Migration `009_admin_payment_qr_upload.sql` inserts `depositQrImageData` and updates the `depositUpiId` / `depositQrImageUrl` setting descriptions. Migration `004` added:

- `deposit_requests`: `qr_payload`, `qr_image_data`, `qr_expires_at`, `utr`, `utr_submitted_at`, `payment_currency`, `paid_amount`, `credited_amount`, `verification_source`; status check includes `expired`; unique partial index on UTR for pending/approved orders.
- `qr_payment_events`: append-style log of signed webhook callbacks (`provider_event_id` unique, `reference`, `utr`, `amount`, `currency`, `status`, `reason`, `deposit_id`, `payload`, `received_at`); unique processed UTR index.
- `withdrawal_requests`: `bank_account_holder`, `bank_name`, `bank_account_number`, `bank_ifsc`, `upi_id`, `wagering_required`, `wagering_completed`, `deposit_total`.

Existing immutability triggers still protect deposit amount/reference and withdrawal amount/destination, wallet transactions are append-only, and settled rounds/bets remain immutable.

## Verification

```bash
node scripts/deposit-smoke.mjs         # full API money flow
node scripts/live-user-audit.mjs       # full browser journey incl. every public/account/admin section (60 checks)
node scripts/qr-upload-journey-smoke.mjs # real browser journey: admin QR upload -> player UPI deposit -> game -> wallet
node scripts/all-games-play-ui-qa.mjs  # all 59 games played and settled through the UI
node scripts/compliance-ui-audit.mjs   # bank withdrawal admin review UI (no KYC/wagering)
node scripts/production-smoke.mjs      # live header/auth/DB/QR/support settings checks
```

`deposit-smoke.mjs` uploads a generated collection QR via the admin API (`scripts/test-qr.mjs` `ensureCollectionQr`) because seed defaults have no QR/UPI, then covers: empty starting wallet and deposit-first play block; uploaded QR precedence and config; generated PNG / UPI payload when no upload; UTR submission; bad/missing signature; amount mismatch; idempotent webhook credit; duplicate UTR; cancellation; admin manual approval with UTR/paid amount; rejection; disabled mode; immediate bank withdrawal without KYC or wagering; IFSC/account confirmation validation; bank withdrawal request with masked history; admin seeing masked bank details with audited reveal; approve/mark-paid; ledger reconciliation. `qr-upload-journey-smoke.mjs` drives the real Admin Settings upload control, checks the uploaded QR persists and is shown pixel-identical on the player Deposit page, submits a UTR, verifies + credits in Deposit review, waits for the live wallet update, plays Dice Roll and reconciles the settled round with the wallet ledger (`capture/qr-upload-journey/`).

## Operational checklist before collecting real funds

1. Gaming/legal sign-off for the operating jurisdiction; terms, privacy and AML/sanctions policies reviewed. The product does not run identity checks, but operator legal/AML obligations still apply.
2. Collection account/UPI owned by the legal entity (never a personal QR); upload the real collection QR image in Master Admin → Configuration → Deposit QR & payment collection (or set `depositUpiId` for dynamic QRs).
3. Bank/UPI notification relay configured to POST signed callbacks to `/api/deposits/qr/webhook`; rotate `QR_PAYMENT_WEBHOOK_SECRET` in Secret Manager and redeploy.
4. Daily reconciliation of `deposit_requests` and `qr_payment_events` against the bank statement, including rejected/mismatched events and late payments.
5. Payout SOP for Master Admin bank transfers, rejection refunds and customer support for unmatched UTRs.
6. Operator-side AML/sanctions screening, source-of-funds checks, transaction monitoring and record retention where required by law (not implemented in-app).
7. Responsible-gaming limits, self-exclusion and support escalation; configure `supportWhatsapp` / `SUPPORT_WHATSAPP` if direct WhatsApp support should be shown.
8. Tax reporting, backups/PITR and monitoring/alerts.
