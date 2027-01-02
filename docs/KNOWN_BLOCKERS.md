# Known Blockers — 19xbet365

**Last updated:** 2 January 2027

External or regulatory dependencies that engineering cannot resolve. Items are recorded with what would unblock them.

## 1. Legal / licensing (hard blocks — do not guess)

1. **Real-money operation** — requires jurisdiction-specific licensing, legal review of terms/privacy/responsible-gaming/AML content, operator-owned payment rails, transaction monitoring and tax review. The product's internal QR deposit and admin-approved bank withdrawal flow works in code, but `PAYMENTS_LIVE_ENABLED=false` is the safe default until sign-off. Removing the product's player KYC gate does not remove the operator's legal AML/sanctions obligations.
2. **Operator collection account and payment relay** — the live collection QR (`depositQrImageData`) and `depositUpiId` are intentionally blank. Upload the legal entity's own QR in Master Admin → Configuration and connect a signed bank/UPI notification relay to `/api/deposits/qr/webhook`, or keep manual statement verification with a documented SOP.
3. **Provider-certified games** — all 59 current titles are in-house 19X Originals; no certified third-party provider or live-dealer session is connected. Unblock with provider contracts, session adapters, independent RTP certification and commercial terms.
4. **Legal pages** — product copy is written for the current flow but remains subject to jurisdiction-specific legal review.

## 2. Providers / external feeds

5. **Licensed sports odds and streaming data** — 19X Sports events are house-generated and labelled as such; ESPN live scores are information-only with no odds. Real-feed pricing/streaming requires a licensed data contract.
6. **Email/SMS provider** — Firebase sends password-reset emails to Firebase players. Staff/local-account recovery and transactional notifications require an operator email/SMS provider; direct player support uses WhatsApp/email configured by the operator.
7. **Optional 2FA hardening** — TOTP is implemented; mandatory staff 2FA policy, WebAuthn/passkeys and SMS fallback are not.
8. **Operator-side AML/sanctions screening** — the product has no player KYC workflow; legal/AML screening and record retention remain external operator processes where required.

## 3. Infrastructure / operational

9. **Backup / PITR automation** — recommendations are documented; production Cloud SQL PITR/restore drills and alerting still need operator sign-off.
10. **Distributed rate limiting (Redis/edge WAF)** — current limiter is in-process; Cloud Run is single-instance (`max-instances=1`) with in-memory limits.
11. **Monitoring, staging, custom domain and external penetration test** — required before material public traffic.
12. **WhatsApp support number** — no operator number was supplied. `supportWhatsapp` / `SUPPORT_WHATSAPP` is blank in production, so Support/Help show the email fallback `support@19xbet365.com`. Enter the real number in Admin → Settings or environment to enable `wa.me` links.

## 4. Resolved since earlier notes

- **Sportsbook markets** — 13 sports / 72 house events, football 10 market families / 37 selections, multi-sport 1X2/DC/DNB/Total, system bets, live prices, match centre and cash out are implemented and tested.
- **Catalogue gap** — all 59 titles are playable 19X Originals (including Indian card/dice tables and Bingo/Toto/Lotto/Wheel/Scratch/Hunting).
- **Player KYC and email-verification gates / 3× wagering** — removed on 2 January 2027; admin approval is the only payment gate.
- **2FA provisioning** — TOTP setup, recovery codes and login challenges are implemented.
- **CSP/CSRF hardening** — production CSP, HSTS and origin validation are enabled and tested by production smoke.

## How to resolve

Each external item needs an owner decision and a signed contract/policy where applicable. Do not enable placeholder providers or claim unverified certifications.
