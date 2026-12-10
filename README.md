# GymSense AI

**Your AI-powered personal workout companion.**

A multi-user workout platform using computer vision to recognize exercises, count repetitions, provide movement feedback, and control sessions with hand gestures. Every member has a private account and persistent workout history.

## Product principles
- Real member registration and login. No demo login or shared accounts.
- Persistent records for members, workout sessions, and exercise results.
- Members can access only their own workout data.
- Webcam processing is local by default; raw video is not uploaded or stored.
- Analytics are calculated from saved records. New accounts show honest empty states, never fabricated activity.
- Movement feedback is informational, not medical advice or a guarantee against injury.

## Planned capabilities
- Initial exercises: squat, push-up, and bicep curl.
- Rep counting with movement-state validation.
- Basic movement cues based on pose landmarks.
- Hand gestures: open palm (pause), thumbs up (resume), victory sign (next exercise), closed fist (stop).
- Voice announcements, live workout dashboard, and personal workout analytics.

## Architecture
- frontend/: React + Vite web application.
- backend/: FastAPI, authentication, session management, and persistence.
- vision/: OpenCV and MediaPipe pose/hand processing.
- PostgreSQL: persistent multi-user database.

## Development status
This is the initial backend foundation. Computer-vision features, frontend screens, database migrations, and deployment will be added in staged, tested milestones. Planned features are not considered implemented until their code and tests exist.

## Local setup
1. Install Python 3.11+ and PostgreSQL.
2. Create a PostgreSQL database for GymSense AI.
3. Copy .env.example to .env and set a strong, unique JWT secret and database URL.
4. From backend/, create a virtual environment and install requirements:
   - Windows: python -m venv .venv && .venv\Scripts\activate
   - macOS/Linux: python -m venv .venv && source .venv/bin/activate
   - pip install -r requirements.txt
5. Run: uvicorn app.main:app --reload
6. Open http://127.0.0.1:8000/docs

The API requires an explicitly configured PostgreSQL connection. It does not silently fall back to an in-memory or temporary database.

## Privacy and access control
Workout records are associated with the authenticated member. API handlers must verify ownership before returning or modifying a session. Camera frames should remain on the member's device unless a future feature explicitly asks for consent to upload them.

## License
No license has been selected yet.
