# Architecture

Panchayat Seva is a modular monolith. One NestJS process owns the webhook, the conversation engine, persistence, and the administrative API. A Next.js app is the local console. A second Next.js app is the citizen demonstration channel. PostgreSQL stores sessions, grievances, and the synthetic department records. There is no Redis, queue broker, or extra service.

## Boundaries

- `apps/api/src/whatsapp` turns Meta webhook JSON into a small event and turns an outbound draft into a Graph API body. The workflow engine does not call Graph.
- `apps/api/src/workflow` is the configuration-driven engine. Definitions live in code, with stable node ids and a fixed action registry. Unknown action names throw. Nothing in a definition is evaluated as code.
- `apps/api/src/store` is the interface the engine uses. Tests use an in-memory store. The running process uses `PrismaPilotStore`.
- `apps/api/src/persistence` is PostgreSQL: citizens, sessions, grievances, queues, audit, and seed data.
- `apps/api/src/http` is the webhook, the administrative API, and the invitation-gated demonstration adapter. Roles are enforced here, not only in the browser.
- `apps/admin` reads that API. It does not talk to the database.
- `apps/demo` is the citizen-facing demonstration chat. It renders backend drafts. It does not decide eligibility, registration, or grievance outcomes.
- `infra/webhook-proxy` publishes only `/webhook/whatsapp`. The console, demonstration app, database, and media directory stay off that public path.

On startup the process upserts the in-code workflow definitions into `workflow_definitions`. The code remains the source of truth.

## Citizen path

Meta posts to `POST /webhook/whatsapp`. The handler checks `X-Hub-Signature-256` when an app secret is configured, confirms the business account and phone number id when sending is enabled, and inserts a minimal inbound row. The HTTP response is sent before the worker continues. Status events update delivery receipts and never start a conversation. Message events are processed once, then the message text is cleared.

The worker calls `ConversationService`, which loads the database session and runs the engine. Replies are inserted into `outbound_messages`. When WhatsApp sending is off they are stored as deferred. When it is on, the worker sends them through the Graph API with bounded retries.

## Browser demonstration path

The demonstration app calls `/demo/*` with an invitation session. The adapter issues a `dch_` channel identity, applies the same rate limits, and feeds text, button ids, list ids, and uploaded images into `ConversationService`. The normalized drafts are returned to the browser and stored for refresh recovery. The adapter does not call the Graph API and does not enqueue WhatsApp sends. Browser identities cannot be created from a phone number typed in the client.

## Department data

Scheme, application, benefit, and citizen lookups read the same PostgreSQL tables. `DEPARTMENT_FORCE_UNAVAILABLE=true`, or the code `DEMO-0000`, returns the unavailable result. A production department API would replace that adapter. It is not wired to any government system.

## Grievances

Creation is one transaction: grievance, first status event, evidence attachment, audit event, and an acknowledgement notification. The idempotency key is unique per citizen, so a repeated confirm returns the original reference and does not insert a second row. A failed transaction does not produce a success reply.

An officer moves status only along `submitted → assigned → in_progress → resolved → closed`. The next tracking request reads the updated row. A status notification is queued only when the tester is opted in, the 24-hour customer-care window is open, and sending is enabled. Otherwise the notification is stored as deferred or skipped. This pilot has no approved template. Browser-origin grievances are marked `browser_demonstration` and their officer notices stay inside the demonstration transcript.

## Sessions

Sessions are rows in `conversation_sessions`. Language and the registered demo identity are columns on `demo_citizens`, so they survive a process restart. A button id is `{generation}~{action}`. A button from an older generation is rejected and the current step is shown again. Demonstration channel cookies are stored as hashes in `demo_channels`.

## Media

Evidence is stored under `MEDIA_STORAGE_PATH` with a generated filename. The administrative API streams a file only to a signed-in user. The demonstration upload uses the same ingest checks: JPEG, PNG, or WebP, size limit, sanitizing, and identity-document keyword rejection. There is no public media URL. Metadata chunks are removed. That step is not a forensic re-encode, and keyword checks cannot detect a photograph of an identity document.
