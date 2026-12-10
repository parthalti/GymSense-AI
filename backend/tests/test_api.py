import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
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
        Base.metadata.create_all(bind=self.engine)

        def override_get_db():
            db = self.TestSession()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db

    def tearDown(self):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=self.engine)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.engine.dispose()

    def register(self, email):
        return self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Test Member",
                "email": email,
                "password": "a-long-test-password-123",
            },
        )

    def auth_headers(self, token):
        return {"Authorization": f"Bearer {token}"}

    def test_liveness_and_database_readiness(self):\n        live = self.client.get("/api/health")\n        self.assertEqual(live.status_code, 200)\n        self.assertEqual(live.json()["status"], "ok")\n\n        ready = self.client.get("/api/health/ready")\n        self.assertEqual(ready.status_code, 200)\n        self.assertEqual(ready.json()["database"], "reachable")\n        self.assertEqual(ready.headers["x-content-type-options"], "nosniff")\n        self.assertEqual(ready.headers["x-frame-options"], "DENY")\n\n    def test_register_login_and_current_member(self):
        registered = self.register("member@example.com")
        self.assertEqual(registered.status_code, 201)
        token = registered.json()["access_token"]

        current = self.client.get("/api/auth/me", headers=self.auth_headers(token))
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["email"], "member@example.com")

        login = self.client.post(
            "/api/auth/login",
            json={"email": "MEMBER@example.com", "password": "a-long-test-password-123"},
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.json()["user"]["email"], "member@example.com")

    def test_duplicate_registration_is_rejected(self):
        self.assertEqual(self.register("duplicate@example.com").status_code, 201)
        duplicate = self.register("DUPLICATE@example.com")
        self.assertEqual(duplicate.status_code, 409)

    def test_workout_history_persists_and_is_private_between_members(self):
        member_a = self.register("a@example.com").json()["access_token"]
        member_b = self.register("b@example.com").json()["access_token"]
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
        token = self.register("finished@example.com").json()["access_token"]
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
