import os
import smtplib
import logging
from email.message import EmailMessage
from typing import Optional

import requests

logger = logging.getLogger(__name__)


def _enabled() -> bool:
    # Notifications are opt-in so local/dev setups do not accidentally spam Slack/SMTP.
    return os.getenv("ALERT_NOTIFICATIONS_ENABLED", "false").lower() == "true"


def send_slack(text: str) -> bool:
    """Send a Slack message via Incoming Webhook. Returns True on success."""
    if not _enabled():
        return False

    url = os.getenv("SLACK_WEBHOOK_URL", "").strip()
    if not url:
        logger.warning("Slack webhook URL is not configured")
        return False

    try:
        # Keep Slack payload intentionally small/plain for compatibility with webhook receivers.
        res = requests.post(url, json={"text": text}, timeout=5)
        if res.status_code >= 400:
            logger.error("Slack notification failed: status=%s body=%s", res.status_code, res.text[:500])
            return False
        return True
    except Exception as exc:
        logger.exception("Slack notification error: %s", exc)
        return False


def send_email(subject: str, text: str) -> bool:
    """Send an email via SMTP (STARTTLS). Returns True on success."""
    if not _enabled():
        return False

    host = os.getenv("SMTP_HOST", "").strip()
    port_str = os.getenv("SMTP_PORT", "587").strip()
    user = os.getenv("SMTP_USERNAME", "").strip()
    pwd = os.getenv("SMTP_PASSWORD", "").strip()
    mail_from = os.getenv("EMAIL_FROM", "").strip()
    mail_to = os.getenv("EMAIL_TO", "").strip()

    if not (host and port_str and user and pwd and mail_from and mail_to):
        logger.warning("SMTP email settings are incomplete")
        return False

    try:
        port = int(port_str)
    except ValueError:
        logger.error("SMTP_PORT is invalid: %s", port_str)
        return False

    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = mail_from
        msg["To"] = mail_to
        msg.set_content(text)

        # STARTTLS keeps the MVP compatible with common SMTP providers (Gmail, SendGrid SMTP, etc.).
        with smtplib.SMTP(host, port, timeout=10) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            smtp.login(user, pwd)
            smtp.send_message(msg)
        return True
    except Exception as exc:
        logger.exception("Email notification error: %s", exc)
        return False


def notify_all(subject: str, text: str, slack_text: Optional[str] = None) -> dict:
    """Send to Slack + Email and return delivery flags."""
    # Return delivery flags so UI/admin diagnostics can report partial failures clearly.
    slack_ok = send_slack(slack_text or f"*{subject}*\n{text}")
    email_ok = send_email(subject, text)
    return {"slack_sent": slack_ok, "email_sent": email_ok}
