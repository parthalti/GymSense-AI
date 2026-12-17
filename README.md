# GymSense AI

**Your AI-powered personal workout companion.**

A multi-user workout-tracking prototype using browser-based pose landmarks to estimate joint-angle movement cycles, timed holds, and neutral threshold cues for a selected exercise. It also supports hand-gesture session controls and private workout history. It does not automatically identify which exercise a person is performing.

## Product principles
- Real member registration and login. No demo login or shared accounts.
- Persistent records for members, workout sessions, and exercise results.
- Members can access only their own workout data. Browser sessions use HttpOnly cookies; state-changing requests require CSRF validation. Members can permanently delete their account and associated workout history after password confirmation.
- Webcam processing is local by default; raw video is not uploaded or stored.
- Analytics are calculated from saved records. New accounts show honest empty states, never fabricated activity.
- Movement feedback is informational, not medical advice or a guarantee against injury. The app does not identify the selected exercise automatically or validate complete technique, load, equipment setup, balance, or safety.

## Current workout capabilities
- Exercise selector with 36 catalogued movements across lower body, upper body, and core/conditioning.
- Experimental angle-based repetition estimates and timed-hold estimates, clearly labelled by capability.
- Live landmark visibility status and neutral joint-angle movement cues.
- Exercise-specific camera placement suggestions (front, side, or low framing).
- Independent left/right angle estimates for selected unilateral movements.
- Live session overview, post-workout summary, searchable workout history, and progress analytics.
- Hand-gesture controls and voice announcements.

The 36 entries are not 36 validated exercise-recognition models. They share a small set of pose-angle proxies; equipment, load, bar/cable path, balance, and complete exercise technique are not verified.

## Architecture
- The hosted Render preview serves the React frontend and FastAPI API from one origin to keep browser authentication cookies same-site.
- frontend/: React + Vite web application.
- backend/: FastAPI, authentication, session management, and persistence.
- vision/: evaluation tools and documentation for the browser-based MediaPipe pipeline.
- PostgreSQL: persistent multi-user database.

## Backend currently implemented
- Member registration, login, password recovery, and authenticated member profiles. Email verification is controlled by `EMAIL_AUTH_ENABLED`.
- When email authentication is enabled, Resend transactional email sends verification and password-reset links; one-time tokens are stored only as SHA-256 hashes, expire after 30 minutes, and are single-use.
- Password reset increments the account authentication version, revoking existing sessions.
- Argon2 password hashing, short-lived HttpOnly browser session cookies, CSRF and Origin checks, and JWT validation. Registration and login are rate-limited per IP for preview use.
- Start a workout session, record exercises/reps, finish a session, and list/view personal history.
- Session endpoints enforce ownership: a member cannot read or modify another member's session.
- Alembic-managed schema migrations; the API no longer creates or changes tables during application startup.
- Automated API tests cover account creation, cookie login, CSRF rejection, account deletion, session persistence, and cross-account access isolation.

### API endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | API liveness |
| GET | /api/health/ready | API and PostgreSQL readiness |
| POST | /api/auth/register | Create a member account |
| POST | /api/auth/login | Authenticate a verified member |
| POST | /api/auth/verify-email | Verify a one-time email token |
| POST | /api/auth/resend-verification | Resend a verification email |
| POST | /api/auth/forgot-password | Request a password reset email |
| POST | /api/auth/reset-password | Apply a one-time password reset token |
| GET | /api/auth/csrf | Issue a CSRF token for browser requests |
| POST | /api/auth/logout | End the current browser session |
| GET | /api/auth/me | Current authenticated member |
| DELETE | /api/auth/account | Delete your account and associated workout history after password confirmation |
| POST | /api/sessions | Start a workout |
| GET | /api/sessions | List your workout history |
| GET | /api/sessions/{session_id} | View one of your sessions |
| POST | /api/sessions/{session_id}/exercises | Save exercise name and rep count |
| POST | /api/sessions/{session_id}/finish | Finish and persist session duration |

Browser authentication uses an HttpOnly cookie. Fetch `/api/auth/csrf` before state-changing browser requests and send the returned token in `X-CSRF-Token`. With `EMAIL_AUTH_ENABLED=true`, registration requires email verification before sign-in and password-reset emails are available. With it set to `false`, new accounts are immediately verified and signed in, while email verification and email-based password recovery are disabled. The hosted Render preview was checked on 17 December 2026 and currently reports email verification disabled. Configure a working transactional email provider before enabling the email flow. Login does not expose the session token to JavaScript.

## Local setup
1. Install Python 3.11+ and PostgreSQL.
2. Create a PostgreSQL database for GymSense AI and a dedicated login role.
3. Copy the root `.env.example` to root `.env` and set the database URL, plus a unique JWT secret of at least 32 characters. Never commit `.env`.
4. From `backend/`, create a virtual environment and install requirements:
   - Windows: `python -m venv .venv` then `.venv\\Scripts\\activate`
   - macOS/Linux: `python -m venv .venv` then `source .venv/bin/activate`
   - Run `pip install -r requirements.txt`
5. Apply database migrations from `backend/`: `alembic upgrade head`.
6. Start the API with `uvicorn app.main:app --reload`.
7. Open http://127.0.0.1:8000/docs.

The backend loads the root `.env` file regardless of whether Uvicorn is launched from the repository root or `backend/`. The API requires an explicitly configured PostgreSQL connection. It does not silently fall back to an in-memory or temporary database. To register and receive verification or password-reset emails locally, configure the Resend settings in `.env`; without them, registration cannot complete email delivery.

## Backend tests
From `backend/`, run `python -m unittest discover -s tests`. API tests use an isolated in-memory SQLite database and do not touch your PostgreSQL data.

## Frontend setup
1. Install Node.js 22+
2. Open a terminal in `frontend/`.
3. Run `npm ci` to install the exact locked dependency versions.
4. Copy `.env.example` to `.env` (the default API URL is `http://127.0.0.1:8000`). For local email-flow testing, configure Resend credentials and a sender address for a verified domain; never commit `.env`.
5. Run `npm run dev` and open http://localhost:5173.

The current frontend includes real registration/login, authenticated profile loading, workout session creation, and personal workout history. The Workout Studio uses pre-trained MediaPipe Pose and Hand Landmarker models in the browser for local pose landmarks, experimental angle-cycle estimates across the 36-entry exercise catalog, timed-hold estimates for configured holds, and debounced hand-gesture controls. These MediaPipe models are not fine-tuned on GymSense data. Catalog entries share a small set of joint-angle proxies; they are not 36 separately trained or validated exercise models. Rep estimates remain experimental and require evaluation against manually labelled examples. See [vision/README.md](vision/README.md) for consent, privacy, evaluation, and future training guidance. Camera frames are processed in the browser and are not sent to the API. Model files are downloaded by the browser from the MediaPipe model host on first use. Rep estimates are experimental and should not be treated as medical or coaching advice. Keep the backend running while using the frontend.

## Privacy and access control
Workout records are associated with the authenticated member. API handlers verify ownership before returning or modifying a session. Camera frames should remain on the member's device unless a future feature explicitly asks for consent to upload them.

## Deployment
A live preview is available at https://gymsense-ai-tpbv.onrender.com. The deployment uses a Render Docker web service for the React frontend and FastAPI API, with Neon for PostgreSQL. The free Render service may sleep when idle and take time to wake; it is suitable for a controlled preview, not production. Deployment availability does not imply that experimental exercise estimates are validated.

## License
No license has been selected yet.
