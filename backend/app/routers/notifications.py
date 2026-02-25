from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.audit import write_audit_log
from app.db import get_db
from app.deps import require_role
from app.models import User
from app.notify import notify_all

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.post("/test")
def send_test_notification(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    # Admin-only test path validates end-to-end notifier wiring without waiting for a real incident.
    result = notify_all(
        subject="CloudScopeX Test Notification",
        text="This is a test notification from CloudScopeX.",
        slack_text="CloudScopeX test notification: notifications are configured.",
    )
    write_audit_log(
        db=db,
        org_id=current_user.org_id,
        user_id=current_user.id,
        action="notifications.test",
        resource_type="notification",
    )
    db.commit()
    return {"status": "sent", **result}


@router.get("/status")
def notification_status(
    current_user: User = Depends(require_role("admin")),
):
    import os

    # Surface config presence (not secret values) so admins can debug setup safely in the UI.
    return {
        "enabled": os.getenv("ALERT_NOTIFICATIONS_ENABLED", "false").lower() == "true",
        "slack_configured": bool(os.getenv("SLACK_WEBHOOK_URL", "").strip()),
        "email_configured": all(
            [
                os.getenv("SMTP_HOST", "").strip(),
                os.getenv("SMTP_PORT", "").strip(),
                os.getenv("SMTP_USERNAME", "").strip(),
                os.getenv("SMTP_PASSWORD", "").strip(),
                os.getenv("EMAIL_FROM", "").strip(),
                os.getenv("EMAIL_TO", "").strip(),
            ]
        ),
        "requested_by_user_id": current_user.id,
    }
