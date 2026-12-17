# Client demonstration frontend

This is a browser channel for board and client demonstrations. It is not a second conversation engine. Citizen replies are produced by the existing NestJS workflow, Prisma store, OTP rules, and grievance persistence.

## Channel design

- The browser never supplies a WhatsApp number or sender id.
- The API issues a `dch_` identity after the invitation code is accepted.
- Session cookies are `ps_demo` (httpOnly) and `ps_demo_csrf`. Mutating requests require the matching CSRF header.
- Conversation turns call `ConversationService.handle` directly. Replies are stored on `demo_messages`. They are not queued as WhatsApp outbound messages.
- WhatsApp webhook processing still requires a numeric sender and the existing allowlist. A `dch_` sender on the webhook is ignored.
- Officer status notices for browser-origin grievances are written into the demonstration transcript. They are not sent through Meta.
- Restarting a browser session closes that demonstration conversation only. It does not reset WhatsApp sessions, allowlisted testers, or live webhook configuration.

## Access

The demonstration app opens from its URL. The first visit creates a browser session automatically. The administrative console remains a separate sign-in.

## Local start

1. PostgreSQL and the API, as in the README.
2. From the repository root: `npm run dev:demo`
3. Open `http://127.0.0.1:3002`.

The API CORS list includes `DEMO_ORIGIN`. Keep the database and API off the public webhook proxy.

## Office LAN

Compose publishes the demonstration app on port `13013` after an authorized deploy. Do not point the Cloudflare tunnel at that port. The live WhatsApp callback remains the webhook proxy only.

## Rollback

1. Stop the `demo` container. Leave `api`, `admin`, `postgres`, `webhook-proxy`, and `tunnel` running.
2. If an API rebuild must be reversed, restore the previous API image and redeploy `api` only.
3. Migration `0005_demo_channel` is additive. Rolling back the application does not require dropping the new tables.

## Limits

- Browser demonstration activity does not prove live WhatsApp delivery.
- The office pilot OTP remains the isolated mock code when those flags are enabled.
- Shared synthetic Unique IDs can be verified on a demonstration session without rewriting an existing WhatsApp registration. Personal services still require OTP and an applicant session on that demonstration identity.
