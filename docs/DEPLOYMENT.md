# GymSense AI — Controlled Preview Deployment Guide

This guide prepares the current application for a free-tier preview deployment. The checked-in `render.yaml` defines one Docker web service that serves both the React frontend and FastAPI on the same origin; Neon supplies PostgreSQL. This setup is for portfolio demos and controlled testing, not a reliable public production service. It contains no production credentials.

## Recommended free-tier stack

| Layer | Provider | Free-tier fit | Important limitation |
|---|---|---|---|
| Frontend + API | One Render Free Web Service (Docker) | One same-origin container serves React assets and FastAPI routes | Sleeps after 15 minutes without inbound traffic; first request after sleep can take about a minute. Free compute is explicitly not intended for production. |
| PostgreSQL | Neon Free | Managed PostgreSQL; current free allowance is 1 GB storage and 100 CU-hours per project/month | Compute allowance is finite; monitor usage and export data separately. |

The repository includes a single-service `render.yaml` Blueprint. Create the Neon database separately, then supply its standard `postgresql://` connection string to the Render Blueprint when prompted. The API normalizes standard provider URLs to the installed psycopg 3 driver. Choose Singapore for the Render service and the nearest available Neon region if offered.

Do **not** use Render's free Postgres for this project: its free databases expire after 30 days and do not provide backups. Neon is the database in this setup. Do not treat a free-tier preview as suitable for important personal records or public users.

The browser must reach the API over HTTPS. Camera access through `getUserMedia` requires a secure context (HTTPS, or localhost during development).

## Backend container

Build from the repository root:

```sh
docker build -f backend/Dockerfile -t gymsense-api .
```

Run locally (supply real values through your local secret manager; do not put them in the image):

```sh
docker run --rm -p 8000:8000 \
  -e DATABASE_URL='postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE' \
  -e JWT_SECRET_KEY='REPLACE_WITH_A_UNIQUE_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS' \
  -e CORS_ORIGINS='["http://localhost:8000"]' \
  gymsense-api
```

The command above is a template. Replace the placeholders locally and never commit real values.

## Required API environment

Set these in the API host's secret/environment settings:

| Variable | Production value |
|---|---|
| `DATABASE_URL` | Managed PostgreSQL URL (`postgresql://` or `postgresql+psycopg://`); the API normalizes standard provider URLs to psycopg 3. Follow the provider TLS requirements. |
| `JWT_SECRET_KEY` | Unique, randomly generated secret with at least 32 characters. Store as a secret, not a plain repository variable. |
| `JWT_ALGORITHM` | `HS256` unless the application is deliberately changed and reviewed to support another algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Current default is 30; review the product's session policy before changing it. |
| `CORS_ORIGINS` | JSON array containing the exact deployed same-origin site, e.g. `["https://gymsense-ai.onrender.com"]`. Local Vite development uses `http://localhost:5173`. Do not use a wildcard with credentials. |
| `COOKIE_SECURE` | `true` on Render; `false` only for local HTTP development. |
| `FORWARDED_ALLOW_IPS` | `*` on Render so Uvicorn trusts the platform proxy's forwarded client address for rate-limit keys. Render routes public traffic through its proxy. |
| `RESEND_API_KEY` | Resend API key stored as a Render secret. Never expose it to the browser or commit it. |
| `EMAIL_FROM_ADDRESS` | Sender such as `GymSense AI <no-reply@your-verified-domain.example>`; the domain must be verified in Resend. |
| `APP_BASE_URL` | Exact public HTTPS URL assigned to the Render service; email links use URL fragments so tokens are not sent in HTTP request URLs. |
| `EMAIL_TOKEN_EXPIRE_MINUTES` | Defaults to `30`; controls verification and password-reset link expiry. |
| `PORT` | Set by many container platforms automatically; the Docker command uses it when provided. |

Do not use the local `.env` file in production. Never expose `DATABASE_URL` or `JWT_SECRET_KEY` to the frontend. The frontend uses relative `/api/...` requests in the hosted same-origin build.

## Zero-cost preview mode (email disabled)

The Render Blueprint sets `EMAIL_AUTH_ENABLED=false` so the application can be deployed without purchasing a domain or configuring a transactional email provider. In this mode, the public site and health checks work, but new registrations are paused. Existing verified accounts can sign in; email resend and password-reset requests return privacy-preserving generic responses without sending messages. Do not advertise this preview as open registration or invite users to create accounts. To enable registration later, configure a verified sender with a supported email provider, set `EMAIL_AUTH_ENABLED=true`, and set the provider credentials and sender address as private Render environment variables. Verify registration, email verification, password reset, and sign-in end-to-end before enabling it.

## Resend transactional email setup

1. Review Resend's current account, acceptable-use, and domain-verification requirements before creating or using an account. The sending domain must be one you control.
2. Add the DNS records Resend supplies, then trigger verification and wait until Resend reports the domain as verified. The API must not send from an unverified custom domain.
3. The adult account owner creates a restricted sending API key for the verified domain and enters it directly into Render as `RESEND_API_KEY`; do not paste it into chat, GitHub, frontend variables, or source files.
4. Set `EMAIL_FROM_ADDRESS` to a sender on the verified domain, for example `GymSense AI <no-reply@your-domain.example>`.
5. Confirm `APP_BASE_URL` matches the exact HTTPS URL Render assigned to the service. Email links carry their one-time tokens in URL fragments, not query strings.
6. After deployment, test registration, email verification, password-reset delivery, expired-link rejection, single-use behavior, and sign-in after reset using a test account. Do not invite users until these checks pass.

The API sends through Resend's HTTPS `/emails` endpoint with a request timeout and idempotency key. Raw action tokens are never stored in PostgreSQL; only SHA-256 hashes, purpose, expiry, and use time are stored. Verification and reset links expire after 30 minutes by default. Password reset increments the account auth version and invalidates existing sessions. Existing accounts present before this migration are marked verified to avoid locking out prior members.

## Frontend environment and build

The Dockerfile uses a Node build stage to install the committed lockfile with `npm ci`, build the React app, and copy the output into the Python runtime image. The hosted frontend and API therefore share one origin; no public `VITE_API_URL` is required. Local Vite development can use `frontend/.env.example` to point to `http://localhost:8000`.

Vite variables prefixed with `VITE_` are public and embedded in browser assets. Never put credentials or private keys in them.

## Free-tier setup sequence

1. Create a Neon account and a new PostgreSQL project. Select the closest available region to Render Singapore if offered.
2. Copy the standard Neon `postgresql://` connection string. The API normalizes it to the installed psycopg 3 driver. Preserve the host, credentials, database name, and `sslmode` query parameter. Never paste the connection string into chat or commit it.
3. In Render, create a new Blueprint from this GitHub repository and select the `render.yaml` file. Review the single web service before applying.
4. When prompted for `DATABASE_URL`, enter the Neon connection string. Render generates `JWT_SECRET_KEY` automatically. Confirm `COOKIE_SECURE=true`, `FORWARDED_ALLOW_IPS=*`, and `CORS_ORIGINS` matches the assigned site origin.
5. The frontend and API are served from the same Render origin. If Render assigns a different URL, update `CORS_ORIGINS` to that exact origin, including `https://` and no trailing slash.
6. Deploy the Blueprint. The API's free-tier start command runs `alembic upgrade head` before starting Uvicorn. This is intentionally a single-instance preview setup; do not scale it to multiple replicas.
7. Verify `GET /api/health` and `GET /api/health/ready`, then test real verification-email delivery, verified login, password-reset delivery and completion, profile loading, logout, and a test workout using a separate test account. Confirm account isolation before any wider testing.

The Render free tier does not provide the paid pre-deploy migration command, so the Blueprint runs the idempotent Alembic upgrade at API startup. If moving to a multi-instance or paid production deployment, switch migrations to a single pre-deploy/release job and do not run them concurrently from every replica.

## HTTPS, camera and browser checks

- The single frontend/API origin must use HTTPS in production.
- Hosted frontend requests use relative API paths; `CORS_ORIGINS` must include the exact HTTPS site origin for Origin validation.
- Test camera permission and MediaPipe model loading on the deployed HTTPS site, on supported desktop and mobile browsers.
- Confirm camera frames remain in the browser and are not sent to the API.
- `/api/health` is a liveness probe; `/api/health/ready` executes `SELECT 1` against PostgreSQL and returns HTTP 503 if the database is unavailable. Render uses the readiness endpoint for deployment health checks.

## Launch safety checklist

- [ ] Production database is managed, backed up, and uses TLS.
- [ ] Unique JWT secret is stored in the API host's secret manager.
- [ ] Frontend and API are served from the same HTTPS origin.
- [ ] `CORS_ORIGINS` and Origin validation match the exact deployed site origin.
- [ ] No secrets or local `.env` files are present in the image or frontend build.
- [ ] Alembic migrations complete successfully before API rollout.
- [ ] CI is green for the exact commit being deployed.
- [ ] Registration, login, logout, cookie persistence, CSRF rejection, password-confirmed account deletion, authenticated profile and workout history work on the deployed environment.
- [ ] Cross-account access isolation has been verified.
- [ ] Camera permissions and local model loading work over HTTPS.
- [ ] Database backup and restore procedure is understood.
- [ ] Privacy notice, support contact, retention policy and terms are ready before opening access to the public.

## Security and privacy blockers — deployment gate

See [the current data inventory](PRIVACY_DATA_INVENTORY.md) for the fields stored, browser authentication behavior, camera-processing boundaries and outstanding privacy decisions.

- Rep estimates are experimental and have not been validated as a reliable coaching or medical feature.
- The readiness endpoint verifies a basic PostgreSQL connection, but it is not a backup, restore, or full operational monitoring system.
- Browser authentication now uses a short-lived `HttpOnly`, `Secure`, `SameSite=Lax` cookie in the hosted same-origin setup. Local development also uses `SameSite=Lax`. State-changing cookie-authenticated requests require a matching CSRF token and allowed Origin. A security review is still required before public use.
- Registration and login now have limits (10 registrations/hour and 10 login attempts/minute) keyed to the client address observed by the API. The in-process counters reset on service restart and are not shared across instances; verify Render's forwarded client-IP behavior, and use a shared store plus monitoring before scaling or unrestricted public access.
- Email verification and password recovery are implemented with one-time, expiring tokens. Real Resend delivery remains unconfigured and untested until an adult account owner verifies the sender domain and supplies the secret.
- A privacy notice, named support contact, retention/deletion policy and terms have not been finalized. Do not publish placeholder legal text or collect sensitive personal information.
- A generated `frontend/package-lock.json` is now committed. CI and the Render build use `npm ci` for reproducible dependency installation.
- Keep the research CSV export optional and adult-consent restricted; do not collect data from minors.

## Frontend response headers

FastAPI's response middleware configures `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, a camera/microphone-restricted `Permissions-Policy`, HSTS on HTTPS responses, and no-cache behavior for API responses. A strict Content Security Policy is intentionally not enabled yet: it must be tested against the real MediaPipe WASM/model loading flow and browser console first.

## Free-tier limitations and launch boundary

- Render Free web services spin down after 15 minutes idle and take about a minute to start again. The first login/API request may appear delayed.
- Render Free web services have ephemeral local filesystems and can restart at any time. Store durable app records only in PostgreSQL, never in container files.
- Render Free compute is intended for hobby/testing use, not production. Keep this deployment limited to a small, supervised preview with test accounts and non-sensitive test data. Because the Resend sender domain and API key have not yet been configured or delivery tested, and legal/privacy materials, backup/restore validation, and durable shared rate-limit storage remain unresolved, do not invite public users yet. A controlled private preview may be considered only after the deployment recheck passes.
- Neon Free currently includes 1 GB of storage and 100 CU-hours per project/month. Monitor usage and keep a separate export of any data you need to retain.
- Free-tier limits and terms can change. Check provider dashboards before deployment and monitor usage; do not add a payment method or upgrade plan without reviewing the cost.
- Before inviting the public, add and review a privacy notice, support contact, retention schedule, confirm real Resend verification and recovery delivery, a shared rate-limit store, backup/restore procedures and stronger operational monitoring. Account deletion is implemented, but its user-facing process and retention implications should be included in the reviewed notice.

## Pre-launch checklist

- [ ] `render.yaml` has been reviewed before applying.
- [ ] Neon connection string is stored only in Render's secret environment settings.
- [ ] Render `CORS_ORIGINS` exactly matches the frontend HTTPS origin.
- [ ] API liveness (`/api/health`) and database readiness (`/api/health/ready`) respond after cold start.
- [ ] Resend sender domain is verified and an adult account owner has configured the API key and sender address as Render secrets.
- [ ] Verification and password-reset emails are delivered and tested with a test account.
- [ ] Registration, verified login, logout, profile and workout history work with test accounts.
- [ ] Cross-account access isolation is verified.
- [ ] Camera permission and MediaPipe model loading work on the deployed HTTPS site.
- [ ] No real sensitive personal data is entered into this free-tier demo.
- [ ] CI passes for the exact deployed commit.
- [ ] Database backup and restore has been tested.
- [ ] Privacy notice, terms, support contact and retention policy have been reviewed before public access.
