# Security limitations

This is an internal demonstration. It does not claim CERT-In approval, DPDP certification, Aadhaar authorisation, or departmental accreditation. It must not be exposed as a public service.

## What the build does

- `APP_MODE` must be `demo`. Any other value refuses to start.
- The API binds to `127.0.0.1` unless `API_BIND_CONTAINER=true`, which Docker uses because Compose publishes that port only on loopback.
- Webhook signatures use HMAC-SHA256 and a constant-time compare on the raw body.
- Only mapped test recipients are processed. Other senders are audited and receive no reply.
- The browser demonstration channel issues a `dch_` identity for each browser session and never accepts a client-supplied WhatsApp number. Demonstration traffic is not sent through Meta. The administrative console remains password-gated.
- Citizen lookups for applications, benefits, and grievances are scoped to the registered demo identity. A foreign reference and a missing reference return the same citizen-facing result.
- Administrator passwords are scrypt hashes. Sessions are random tokens stored as SHA-256 hashes. Mutating requests require the double-submit CSRF cookie and header. The board viewer role cannot change grievance status.
- Login attempts and inbound messages are rate limited in PostgreSQL.
- Logs pass through a redaction helper for tokens, passwords, and phone-like strings. Inbound message text is cleared after processing. Full webhook bodies are not stored.
- Evidence filenames are generated. Rejected uploads are not kept. The administrative download requires a session cookie.

## Applicant authentication (pilot)

- A WhatsApp number is a communication channel only. Personal records require Unique ID lookup plus OTP challenge verification and a durable applicant session.
- Multiple demonstration applicants may share one registered mobile. Sessions authorize exactly one applicant at a time. Switch Applicant revokes the previous session.
- Fixed OTP `1111` works only when `APP_MODE=demo`, `OTP_PROVIDER=mock`, and `ALLOW_INSECURE_PILOT_OTP=true`. Production startup rejects mock OTP. Missing production credentials must never fall back to `1111`.
- OTP possession of a shared handset does not prove which household member is holding the phone. Messages already delivered remain visible on that device. Prefer short session lifetimes and Switch Applicant before handing the phone to another person.

## Residual risk

- Image handling strips known metadata containers. It does not re-encode pixels and it cannot reliably detect a photographed identity document. Keyword checks cover a few labels only.
- There is no approved WhatsApp template. Closed-window notices are deferred rather than sent. Do not add a template name to force delivery.
- One API process recovers stale queue rows. It is not a multi-instance worker.
- The local database password in Docker Compose is for this computer only. Administrator passwords are in `secrets\demo-admin-credentials.txt`, which is gitignored. `.env` is gitignored. `.env.example` has no secrets.
- Odia text was written for the pilot and has not been accepted by a fluent Odia reviewer. Do not treat it as final board copy until that review.
- The office server runs Ubuntu 25.04, which reached end of standard support on 15 January 2026 ([Ubuntu announcement](https://lists.ubuntu.com/archives/ubuntu-announce/2026-January/000319.html)). It no longer receives Ubuntu security updates. The shared server was not upgraded, because that would affect the other applications on the machine.
- Dependency advisories identified on 12 December 2026 were `shell-quote` 1.8.3 through `concurrently` 9.2.1 (GHSA-w7jw-789q-3m8p / CVE-2026-9277 and GHSA-395f-4hp3-45gv / CVE-2026-13311) and `effect` 3.20.0 through Prisma 7.10.1 (GHSA-7589-6fvf-x4pw, CWE-1333). Pinning `shell-quote` to 1.9.0 still matched GHSA-pqg4-j6r4-53mv, so the lockfile now uses `concurrently` 9.2.5 and overrides `shell-quote` to 1.12.0 and `effect` to 3.22.1. Neither package handles WhatsApp requests. Prisma was not downgraded. A clean `npm ci` then reported no vulnerabilities. `npm audit fix --force` was not used.
- The same portable npm does not install some transitive packages. Nest, Express, and the Prisma CLI packages those commands need are declared directly so this machine can build. A normal npm install on a complete Node distribution should be verified before the Docker images are treated as reproducible.
- Cloudflare quick tunnel is a development path. It is not an access-control boundary beyond the webhook proxy. Do not point the tunnel at port 3000 or 3001.
- Reset and password rotation are guarded by `APP_MODE=demo` and a confirmation string. They are still local administrative commands and should not be copied into a shared environment.

Government onboarding, a WhatsApp solution provider, and any real citizen or payment data are outside this pilot.
