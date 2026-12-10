import unittest
from unittest.mock import Mock, patch

import httpx

from app.email_service import EmailDeliveryError, send_transactional_email


class ResendEmailServiceTests(unittest.TestCase):
    @patch("app.email_service.settings.email_from_address", "GymSense AI <no-reply@example.com>")
    @patch("app.email_service.settings.resend_api_key", "re_test_key")
    @patch("app.email_service.httpx.post")
    def test_sends_email_through_resend_https_api(self, post):
        post.return_value = Mock(status_code=200)
        post.return_value.raise_for_status.return_value = None

        send_transactional_email(
            "member@example.com",
            "Verify your email",
            "<p>Verify</p>",
            "verify:opaque-token-hash",
        )

        args, kwargs = post.call_args
        self.assertEqual(args[0], "https://api.resend.com/emails")
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer re_test_key")
        self.assertEqual(kwargs["json"]["from"], "GymSense AI <no-reply@example.com>")
        self.assertEqual(kwargs["json"]["to"], ["member@example.com"])
        self.assertEqual(kwargs["timeout"], 10.0)
        self.assertEqual(len(kwargs["headers"]["Idempotency-Key"]), 64)

    @patch("app.email_service.settings.email_from_address", None)
    @patch("app.email_service.settings.resend_api_key", None)
    def test_requires_resend_configuration(self):
        with self.assertRaises(EmailDeliveryError):
            send_transactional_email("member@example.com", "Subject", "<p>Hi</p>", "test")

    @patch("app.email_service.settings.email_from_address", "GymSense AI <no-reply@example.com>")
    @patch("app.email_service.settings.resend_api_key", "re_test_key")
    @patch("app.email_service.httpx.post")
    def test_wraps_provider_http_errors_without_exposing_credentials(self, post):
        request = httpx.Request("POST", "https://api.resend.com/emails")
        response = httpx.Response(401, request=request)
        post.return_value.raise_for_status.side_effect = httpx.HTTPStatusError(
            "unauthorized", request=request, response=response
        )
        with self.assertRaises(EmailDeliveryError):
            send_transactional_email("member@example.com", "Subject", "<p>Hi</p>", "test")


if __name__ == "__main__":
    unittest.main()
