# GymSense AI — Preview Data Inventory

This is a technical inventory of the current repository behavior, not a legal privacy policy or a claim of regulatory compliance. Review it with the responsible adult/organization before inviting external users.

## Account and workout records

The API stores the following in PostgreSQL:

- Member full name and email address.
- Password hash (Argon2); the plaintext password is not stored.
- Account creation timestamp.
- Workout session start/end timestamps, duration and status.
- Exercise names, repetition totals and record timestamps.

Each workout session is linked to its member. API ownership checks prevent a member from reading another member's workout records.

## Browser authentication

- Browser login uses a short-lived JWT in an \`HttpOnly\` cookie.
- The hosted Render configuration enables \`Secure\` and \`SameSite=None\` because the frontend and API are separate origins. Local development uses \`SameSite=Lax\`.
- A separate CSRF token cookie and request header protect state-changing cookie-authenticated requests.
- The access token expires after the configured 30 minutes by default. There is no refresh-token flow.
- Registration and login are limited using the client address observed by the API and an in-process limiter. Verify proxy forwarding of client addresses on Render; counters reset on process restart and are not shared across multiple instances.

## Camera and movement processing

- The browser requests camera access and runs MediaPipe pose/hand analysis locally.
- The application does not send raw camera frames to the GymSense API or store camera recordings.
- The browser downloads the MediaPipe runtime/model assets from external hosting/CDN endpoints. Those providers may receive ordinary network request metadata when assets are downloaded.
- Rep counts and movement estimates are experimental and can be inaccurate.

## Optional research export

- Research capture is disabled by default and requires the UI's adult-only consent statement.
- It records joint-angle/visibility samples in browser memory and exports a CSV only when explicitly requested.
- It does not upload the CSV or raw video to the API.
- This feature must only be used with consenting adults aged 18 or older. Do not collect research data from minors.

## Deletion and retention

- The Profile page supports password-confirmed account deletion.
- Deleting an account removes its workout sessions and exercise records from the primary application database through the configured relationship cascade.
- No separate application retention schedule or backup-expiry promise is currently configured. Database-provider backups, infrastructure logs and operational records may follow their own retention terms.

## External services in the proposed preview

- Render: frontend/API hosting and application logs.
- Neon: PostgreSQL hosting.
- External MediaPipe runtime/model asset hosts used by the browser.

## Items required before public access

- Configure and test a real email delivery provider before enabling email verification and password recovery.
- Publish a reviewed privacy notice, terms and a dedicated support contact.
- Decide and document data retention, backup deletion and incident-response procedures.
- Review applicable privacy requirements for the intended audience, especially if minors may use the service.
- Replace the in-process rate limiter with a shared store and add operational monitoring before scaling.
