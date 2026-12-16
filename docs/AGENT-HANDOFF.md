# Agent handoff — WhatsApp intermittent outage (2026-12-16)

Pilot remains `APP_MODE=demo`. Live model / citizen workflows unchanged.

## Verified current blocker

Office Graph calls on 2026-12-16 ~10:12 IST returned `OAuthException` code `200`, subcode `5258005` (`API access blocked`). Last successful inbound/outbound/read receipt was 2026-12-15 ~18:00 IST. Local API, Postgres, proxy and quick tunnel were up. Public webhook verify still succeeded.

## Implemented locally

- Permanent Meta failures fail fast (`meta_api_access_restricted` / `meta_token_invalid`).
- After Graph probe recovers, those failed outbound rows from the last 24h are requeued.
- Admin health shows Meta probe, last inbound/outbound/delivery, and classifies inactivity separately from outage.
- Probe is a Graph GET; it does not send WhatsApp messages.

## Not done without approval

- Named Cloudflare tunnel / stable hostname (quick tunnel still used).
- Token regeneration or Meta restriction bypass.
- Domain purchase or unrelated DNS changes.

## Tests

`apps/api`: 50 pass / 0 fail on 2026-12-16.

## Deploy 2026-12-16

- Backup: `/home/unnamed/backups/panchayat-seva-20261216-102505.dump`
- API image `sha256:cd361da0e2d171fe6ec768618c91e478c02c6ee520c5fb576e94d6915f58a9e3`
- Admin image `sha256:803f74e0d8cf3eb0af39ac97d36840b6b13f38f54abc81da62c2db403ff12feb`
- Tunnel container unchanged (`started=2026-12-15T11:32:34Z`)
- Post-deploy Graph GET still `5258005`
- Live Hi trace pending tester phones
