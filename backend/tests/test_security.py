import unittest

from app.database import normalize_database_url
from app.security import create_access_token, decode_access_token, hash_password, verify_password


class SecurityTests(unittest.TestCase):
    def test_password_hash_verifies_without_storing_plaintext(self):
        password = "test-password-that-is-long-enough"
        encoded = hash_password(password)
        self.assertNotEqual(encoded, password)
        self.assertTrue(verify_password(password, encoded))
        self.assertFalse(verify_password("incorrect-password", encoded))

    def test_managed_postgres_urls_use_psycopg_driver(self):
        self.assertEqual(
            normalize_database_url("postgresql://user:pass@host/db"),
            "postgresql+psycopg://user:pass@host/db",
        )
        self.assertEqual(
            normalize_database_url("postgres://user:pass@host/db"),
            "postgresql+psycopg://user:pass@host/db",
        )
        self.assertEqual(
            normalize_database_url("postgresql+psycopg://user:pass@host/db"),
            "postgresql+psycopg://user:pass@host/db",
        )

    def test_access_token_round_trip(self):
        token = create_access_token("42")
        payload = decode_access_token(token)
        self.assertEqual(payload["sub"], "42")
        self.assertIn("exp", payload)


if __name__ == "__main__":
    unittest.main()
