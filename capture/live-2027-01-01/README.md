# Live production evidence — 1 January 2027

Captured against Cloud Run revision `xbet365-00015-nnd` at https://xbet365-yf3vte6pka-uc.a.run.app (commit `99bc5ad`).

- `production-browser-report.json` — `scripts/production-browser-audit.mjs` **25/25** checks passed: real ESPN live feed, cricket match centre and scorecard, home live band/hero carousel/quick games, Sportsbook 2.0 counts/Kabaddi/markets, match centre, Admin System/Deposits/Revenue/Settings (collection QR upload control), mobile bottom navigation, zero console/page errors, zero horizontal overflow.
- `live-sports-1440.jpeg`, `live-sports-390.jpeg`, `live-cricket-match-centre-1440.jpeg`, `live-cricket-match-centre-390.jpeg`, `live-cricket-scorecard-1440.jpeg`
- `home-live-band-1440.jpeg`, `sports-board-1440.jpeg`, `match-centre-1440.jpeg`
- `admin-system-1440.jpeg`, `admin-deposits-reconciliation-1440.jpeg`, `admin-settings-1440.jpeg`

Companion live API results: `scripts/production-smoke.mjs` **17/17**; board steady state **15 open = 4 live + 11 upcoming**; **19X T20 Showdown** fantasy contest `open`. See `docs/APPLE_DARK_RELEASE_2027-01-01.md` §5.
