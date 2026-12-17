import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.models import User, WorkoutSession
from app.security import create_access_token
from app.main import app


class WorkoutApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.TestSession = sessionmaker(bind=cls.engine, autoflush=False, autocommit=False)
        cls.client = TestClient(app)

    def setUp(self):
        self.email_sender_patch = patch("app.routes_auth.send_action_email")
        self.mock_send_email = self.email_sender_patch.start()
        Base.metadata.create_all(bind=self.engine)

        def override_get_db():
            db = self.TestSession()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db

    def tearDown(self):
        self.email_sender_patch.stop()
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.engine.dispose()

    def csrf_headers(self):
        token = self.client.get("/api/auth/csrf").json()["csrf_token"]
        return {"X-CSRF-Token": token}

    def register(self, email):
        response = self.client.post(
            "/api/auth/register",
            headers=self.csrf_headers(),
            json={
                "full_name": "Test Member",
                "email": email,
                "password": "a-long-test-password-123",
            },
        )
        if response.status_code == 201:
            with self.TestSession() as db:
                user = db.scalar(select(User).where(User.email == email.lower()))
                user.email_verified = True
                db.commit()
            self.client.post(
                "/api/auth/login",
                headers=self.csrf_headers(),
                json={"email": email, "password": "a-long-test-password-123"},
            )
        return response

    def token_for(self, email):
        with self.TestSession() as db:
            user = db.scalar(select(User).where(User.email == email))
            return create_access_token(str(user.id))

    def auth_headers(self, token):
        return {"Authorization": f"Bearer {token}"}

    def test_liveness_and_database_readiness(self):
        live = self.client.get("/api/health")
        self.assertEqual(live.status_code, 200)
        self.assertEqual(live.json()["status"], "ok")

        ready = self.client.get("/api/health/ready")
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.json()["database"], "reachable")
        self.assertEqual(ready.headers["x-content-type-options"], "nosniff")
        self.assertEqual(ready.headers["x-frame-options"], "DENY")

    def test_register_login_and_current_member(self):
        registered = self.register("member@example.com")
        self.assertEqual(registered.status_code, 201)
        self.assertNotIn("access_token", registered.json())
        self.assertNotIn("gs_access", registered.headers.get("set-cookie", "").lower())

        current = self.client.get("/api/auth/me")
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["email"], "member@example.com")

        login = self.client.post(
            "/api/auth/login",
            headers=self.csrf_headers(),
            json={"email": "MEMBER@example.com", "password": "a-long-test-password-123"},
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("httponly", login.headers["set-cookie"].lower())
        self.assertEqual(login.json()["user"]["email"], "member@example.com")
        self.assertNotIn("access_token", login.json())
        signed_out = self.client.post("/api/auth/logout", headers=self.csrf_headers())
        self.assertEqual(signed_out.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_registration_requires_one_time_email_verification(self):
        self.mock_send_email.reset_mock()
        response = self.client.post(
            "/api/auth/register",
            headers=self.csrf_headers(),
            json={
                "full_name": "Unverified Member",
                "email": "verify@example.com",
                "password": "a-long-test-password-123",
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertNotIn("gs_access", response.headers.get("set-cookie", "").lower())
        self.assertEqual(self.client.post(
            "/api/auth/login",
            headers=self.csrf_headers(),
            json={"email": "verify@example.com", "password": "a-long-test-password-123"},
        ).status_code, 403)
        self.assertTrue(self.mock_send_email.called)
        raw_token = self.mock_send_email.call_args.args[1]
        verified = self.client.post("/api/auth/verify-email", headers=self.csrf_headers(), json={"token": raw_token})
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(verified.json()["status"], "verified")
        self.assertEqual(
            self.client.post("/api/auth/verify-email", headers=self.csrf_headers(), json={"token": raw_token}).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/auth/login",
                headers=self.csrf_headers(),
                json={"email": "verify@example.com", "password": "a-long-test-password-123"},
            ).status_code,
            200,
        )

    def test_password_reset_is_one_time_and_revokes_existing_sessions(self):
        self.register("reset@example.com")
        self.mock_send_email.reset_mock()
        requested = self.client.post(
            "/api/auth/forgot-password",
            headers=self.csrf_headers(),
            json={"email": "reset@example.com"},
        )
        self.assertEqual(requested.status_code, 202)
        raw_token = self.mock_send_email.call_args.args[1]
        reset = self.client.post(
            "/api/auth/reset-password",
            headers=self.csrf_headers(),
            json={"token": raw_token, "password": "a-new-secure-password-456"},
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/auth/reset-password",
                headers=self.csrf_headers(),
                json={"token": raw_token, "password": "another-new-password-789"},
            ).status_code,
            400,
        )
        login = self.client.post(
            "/api/auth/login",
            headers=self.csrf_headers(),
            json={"email": "reset@example.com", "password": "a-new-secure-password-456"},
        )
        self.assertEqual(login.status_code, 200)

    def test_forgot_password_response_does_not_disclose_unknown_email(self):
        response = self.client.post(
            "/api/auth/forgot-password",
            headers=self.csrf_headers(),
            json={"email": "unknown@example.com"},
        )
        self.assertEqual(response.status_code, 202)
        self.assertEqual(
            response.json(),
            {"status": "If the account exists, a password reset email will be sent."},
        )

    def test_cookie_authenticated_mutation_requires_csrf_header(self):
        registered = self.register("csrf@example.com")
        self.assertEqual(registered.status_code, 201)
        denied = self.client.post("/api/sessions")
        self.assertEqual(denied.status_code, 403)
        wrong_origin = self.client.post(
            "/api/sessions",
            headers={**self.auth_headers(self.token_for("csrf@example.com")), "Origin": "https://untrusted.example"},
        )
        self.assertEqual(wrong_origin.status_code, 403)
        allowed = self.client.post("/api/sessions", headers=self.csrf_headers())
        self.assertEqual(allowed.status_code, 201)

    def test_member_can_delete_account_and_cascaded_workout_history(self):
        registered = self.register("delete@example.com")
        self.assertEqual(registered.status_code, 201)
        started = self.client.post("/api/sessions", headers=self.csrf_headers())
        self.assertEqual(started.status_code, 201)
        session_id = started.json()["id"]
        wrong_password = self.client.request(
            "DELETE", "/api/auth/account", headers=self.csrf_headers(),
            json={"password": "incorrect-password"},
        )
        self.assertEqual(wrong_password.status_code, 401)
        deleted = self.client.request(
            "DELETE",
            "/api/auth/account",
            headers=self.csrf_headers(),
            json={"password": "a-long-test-password-123"},
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        with self.TestSession() as db:
            self.assertEqual(db.scalar(select(User).where(User.email == "delete@example.com")), None)
            self.assertIsNone(db.get(WorkoutSession, session_id))

    def test_duplicate_registration_is_rejected(self):
        self.assertEqual(self.register("duplicate@example.com").status_code, 201)
        duplicate = self.register("DUPLICATE@example.com")
        self.assertEqual(duplicate.status_code, 409)

    def test_workout_history_persists_and_is_private_between_members(self):
        self.assertEqual(self.register("a@example.com").status_code, 201)
        self.assertEqual(self.register("b@example.com").status_code, 201)
        member_a = self.token_for("a@example.com")
        member_b = self.token_for("b@example.com")
        headers_a = self.auth_headers(member_a)
        headers_b = self.auth_headers(member_b)

        created = self.client.post("/api/sessions", headers=headers_a)
        self.assertEqual(created.status_code, 201)
        session_id = created.json()["id"]

        saved = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Squat", "reps": 8},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["exercises"][0]["reps"], 8)
        self.assertIsNone(saved.json()["exercises"][0]["duration_seconds"])

        timed = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Plank", "duration_seconds": 35},
        )
        self.assertEqual(timed.status_code, 200)
        plank = next(item for item in timed.json()["exercises"] if item["exercise_name"] == "Plank")
        self.assertEqual(plank["reps"], 0)
        self.assertEqual(plank["duration_seconds"], 35)
        self.assertEqual(
            self.client.post(
                f"/api/sessions/{session_id}/exercises",
                headers=headers_a,
                json={"exercise_name": "Plank", "duration_seconds": 35},
            ).status_code,
            200,
        )
        invalid_measurement = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Empty set", "reps": 0},
        )
        self.assertEqual(invalid_measurement.status_code, 422)

        retried = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Squat", "reps": 8},
        )
        self.assertEqual(retried.status_code, 200)
        self.assertEqual(len(retried.json()["exercises"]), 1)

        finished = self.client.post(f"/api/sessions/{session_id}/finish", headers=headers_a)
        self.assertEqual(finished.status_code, 200)
        self.assertEqual(finished.json()["status"], "finished")
        self.assertEqual(len(finished.json()["exercises"]), 1)
        retry_after_finish = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Squat", "reps": 8},
        )
        self.assertEqual(retry_after_finish.status_code, 200)
        changed_after_finish = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers_a,
            json={"exercise_name": "Squat", "reps": 9},
        )
        self.assertEqual(changed_after_finish.status_code, 409)

        history = self.client.get("/api/sessions", headers=headers_a)
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.json()), 1)

        self.assertEqual(
            self.client.get(f"/api/sessions/{session_id}", headers=headers_b).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                f"/api/sessions/{session_id}/finish",
                headers=headers_b,
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/sessions", headers=headers_b).json(),
            [],
        )

    def test_finished_session_rejects_additional_exercises(self):
        self.assertEqual(self.register("finished@example.com").status_code, 201)
        token = self.token_for("finished@example.com")
        headers = self.auth_headers(token)
        session_id = self.client.post("/api/sessions", headers=headers).json()["id"]
        self.client.post(f"/api/sessions/{session_id}/finish", headers=headers)

        response = self.client.post(
            f"/api/sessions/{session_id}/exercises",
            headers=headers,
            json={"exercise_name": "Push-up", "reps": 5},
        )
        self.assertEqual(response.status_code, 409)


if __name__ == "__main__":
    unittest.main()
