# GymSense AI — Production Deployment Guide

This guide prepares the current application for a first hosted deployment. It does not assume a specific hosting provider and does not contain production credentials.

## Deployment shape

Deploy the three services separately:

1. **Frontend:** build the `frontend/` Vite app and host the generated `frontend/dist/` directory on a static host with HTTPS.
2. **API:** build the repository-root Docker context using `backend/Dockerfile`. The container listens on the platform-provided `PORT` (or 8000 locally).
3. **Database:** use a managed PostgreSQL instance with automated backups and TLS connections.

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
  -e CORS_ORIGINS='["http://localhost:5173"]' \
  gymsense-api
```

The command above is a template. Replace the placeholders locally and never commit real values.

## Required API environment

Set these in the API host's secret/environment settings:

| Variable | Production value |
|---|---|
| `DATABASE_URL` | Managed PostgreSQL URL using the `postgresql+psycopg://` SQLAlchemy driver. Follow the database provider's TLS requirements. |
| `JWT_SECRET_KEY` | Unique, randomly generated secret with at least 32 characters. Store as a secret, not a plain repository variable. |
| `JWT_ALGORITHM` | `HS256` unless the application is deliberately changed and reviewed to support another algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Current default is 30; review the product's session policy before changing it. |
| `CORS_ORIGINS` | JSON array containing only the exact deployed frontend origin(s), e.g. `["https://app.example.com"]`. Do not use a wildcard with credentials. |
| `PORT` | Set by many container platforms automatically; the Docker command uses it when provided. |

Do not use the local `.env` file in production. Never expose `DATABASE_URL` or `JWT_SECRET_KEY` to the frontend. The frontend only receives the public API origin.

## Frontend environment and build

In the static frontend host's build settings:

- Root / working directory: `frontend`
- Build command: `npm ci && npm run build` (use `npm install` if no lockfile is committed)
- Publish directory: `dist`
- Build-time variable: `VITE_API_URL=https://YOUR_API_HOST`

Vite variables prefixed with `VITE_` are public and embedded in browser assets. Never put credentials or private keys in them.

The current app is a single-page application. Configure the static host to serve `index.html` for application routes if client-side routes are introduced.

## Database release procedure

1. Provision a managed PostgreSQL database and a dedicated least-privilege application role.
2. Configure the API's `DATABASE_URL` using the provider's connection string and TLS guidance.
3. Take a backup / confirm point-in-time recovery before the first production migration.
4. Run migrations as a release step from the backend image, with the same database environment:
   `alembic upgrade head` (working directory: `/app/backend` in the container).
5. Deploy the API only after migrations succeed.
6. Verify `GET /api/health`, then verify registration, login, profile loading and a test workout using a separate test account.
7. Confirm that one account cannot read another account's session before inviting real users.

Do not run schema migrations concurrently from every application replica. Use one release/pre-deploy migration job.

## HTTPS, camera and browser checks

- Frontend and API must use HTTPS in production.
- Set `VITE_API_URL` to the HTTPS API origin and `CORS_ORIGINS` to the exact HTTPS frontend origin.
- Test camera permission and MediaPipe model loading on the deployed HTTPS site, on supported desktop and mobile browsers.
- Confirm camera frames remain in the browser and are not sent to the API.
- The current health endpoint confirms that the API process responds; it is not a database readiness or full dependency check.

## Launch safety checklist

- [ ] Production database is managed, backed up, and uses TLS.
- [ ] Unique JWT secret is stored in the API host's secret manager.
- [ ] CORS allows only the deployed frontend origin.
- [ ] Frontend API URL points to the HTTPS API.
- [ ] No secrets or local `.env` files are present in the image or frontend build.
- [ ] Alembic migrations complete successfully before API rollout.
- [ ] CI is green for the exact commit being deployed.
- [ ] Registration, login, authenticated profile and workout history work on the deployed environment.
- [ ] Cross-account access isolation has been verified.
- [ ] Camera permissions and local model loading work over HTTPS.
- [ ] Database backup and restore procedure is understood.
- [ ] Privacy notice, support contact, retention policy and terms are ready before opening access to the public.

## Current limitations to resolve or accept before public launch

- Rep estimates are experimental and have not been validated as a reliable coaching or medical feature.
- The current health endpoint does not verify database connectivity.
- No production monitoring, alerting, rate limiting, email verification, password reset or account deletion workflow is documented as implemented.
- Public launch requires a privacy notice and clear handling of member account/workout records.
- Keep the research CSV export optional and adult-consent restricted; do not collect data from minors.

## First deployment decision

Choose a static frontend host, a Docker-capable API host and a managed PostgreSQL provider. Compare their free-tier limits, region, persistent database storage, backup support, outbound networking, TLS and sleep/cold-start behavior before committing to a provider. Do not paste credentials into chat or GitHub issues.
