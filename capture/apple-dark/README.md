# Apple-inspired dark theme evidence

Captured against the final production build (`frontend/dist` served by the Express app at `http://127.0.0.1:4000`).

- `e2e/` — 22 screenshots from `scripts/_dark-e2e.mjs` covering a complete new-player journey in dark mode: guest home, login, empty-wallet account, deposit QR, verifying and credited states, slot play, bet slip, placed sports bet, immediate withdrawal form (no KYC/wagering), pending/paid withdrawal, wallet ledger, and mobile (390×844) drawer, home, account, deposit, withdraw and game views.
- `e2e/e2e-report.json` — **51/51** checks passed, zero console errors, zero page errors, zero failing API/page responses.
- `audit-report.json` — `scripts/_dark-audit.mjs` route sweep across 76 destinations (public, game, account, admin, event/live detail) measuring light-surface leakage, low-contrast text and horizontal overflow. **0 errors**, zero horizontal overflow on every route.

Re-run from the repository root while the local server is running:

```bash
node scripts/_dark-e2e.mjs
node scripts/_dark-audit.mjs
```

The dark theme is implemented as the last-loaded stylesheet `frontend/src/styles/apple-dark.css` (PART 1–11), with physical game faces (cards, dice, slot symbols, QR image frame) intentionally kept light and legible. The public product, auth, account, game and admin surfaces all use the OLED-black / graphite-glass system. The full release notes are in `docs/APPLE_DARK_RELEASE_2027-01-01.md`; the 2 January 2027 flow/copy/support changes are in `docs/NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md`.
