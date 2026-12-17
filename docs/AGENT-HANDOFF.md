# Agent handoff — client demonstration frontend (2026-12-17)

Pilot remains `APP_MODE=demo`. Live WhatsApp workflows, webhook signature checks, and Meta configuration were left in place.

## Delivered

- Open browser channel at `apps/demo`. A visit to the URL starts a session automatically.
- Server-issued `dch_` identities, CSRF cookies, rate limits, idempotent `clientMessageId` turns, and transcript persistence.
- `ConversationService` reuse. No second workflow engine. No Meta calls from `/demo/*`.
- Browser grievances are marked `browser_demonstration` and labelled in the administrative grievance list.
- Officer notices for those records stay on the demonstration channel and are not queued as WhatsApp sends.
- Additive migration `0005_demo_channel`.

## Isolation

- The browser cannot choose a WhatsApp sender id.
- Restarting a demonstration session clears that channel transcript and conversation only.
- Existing WhatsApp allowlist, webhook proxy, and tunnel configuration were not the demonstration transport.

## Verification still required on the running stack

Run the API unit suite, then exercise registration, OTP, the six services, anonymous complaint, photo evidence, tracking, Odia, refresh recovery, and duplicate-click prevention against the live local API. Capture mobile and desktop screenshots of the rendered chat.

## Not done without approval

- Public Hostinger exposure of the demonstration app.
- Named Cloudflare tunnel or stable hostname.
- Token regeneration or Meta restriction bypass.

## Previous WhatsApp blocker (2026-12-16)

Office Graph calls returned `OAuthException` code `200`, subcode `5258005`. The demonstration channel does not depend on that Graph path.
