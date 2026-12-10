import hashlib
import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)
RESEND_ENDPOINT = "https://api.resend.com/emails"


class EmailDeliveryError(RuntimeError):
    pass


def send_transactional_email(to: str, subject: str, html: str, idempotency_key: str) -> None:
    if not settings.resend_api_key or not settings.email_from_address:
        raise EmailDeliveryError("Transactional email is not configured.")

    key = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
    try:
        response = httpx.post(
            RESEND_ENDPOINT,
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
                "Idempotency-Key": key,
            },
            json={
                "from": settings.email_from_address,
                "to": [to],
                "subject": subject,
                "html": html,
            },
            timeout=10.0,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        logger.warning("Transactional email delivery failed (%s).", type(exc).__name__)
        raise EmailDeliveryError("Transactional email delivery failed.") from exc
