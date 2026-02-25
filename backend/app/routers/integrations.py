import os
from datetime import datetime

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import PlatformAlertEvent
from app.notify import notify_all

router = APIRouter(prefix="/integrations", tags=["Integrations"])


def _parse_iso(value: str | None):
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except Exception:
        return None


@router.post("/alertmanager/webhook", include_in_schema=False)
async def alertmanager_webhook(
    request: Request,
    token: str | None = Query(default=None),
):
    # Token is optional for local demos but should be set in any shared/public deployment.
    expected = os.getenv("ALERTMANAGER_WEBHOOK_TOKEN", "").strip()
    if expected and token != expected:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook token")

    payload = await request.json()
    alerts = payload.get("alerts", [])

    db: Session = SessionLocal()
    inserted = 0
    try:
        # Persist each Alertmanager alert as a first-class UI event, then fan out to notifications.
        for item in alerts:
            labels = item.get("labels", {}) or {}
            annotations = item.get("annotations", {}) or {}
            event = PlatformAlertEvent(
                source="alertmanager",
                status=item.get("status") or payload.get("status") or "firing",
                alert_name=labels.get("alertname", "UnknownAlert"),
                severity=labels.get("severity"),
                fingerprint=item.get("fingerprint"),
                summary=annotations.get("summary"),
                description=annotations.get("description"),
                starts_at=_parse_iso(item.get("startsAt")),
                ends_at=_parse_iso(item.get("endsAt")),
                raw_json=item,
            )
            db.add(event)
            inserted += 1

            status_label = (event.status or "firing").upper()
            alert_text = event.summary or event.description or event.alert_name
            notify_all(
                subject=f"PROMETHEUS ALERT {status_label} - {event.alert_name}",
                text=alert_text,
                slack_text=f"Prometheus alert {status_label}: {event.alert_name}\n{alert_text}",
            )

        db.commit()
    finally:
        db.close()

    return {"received": len(alerts), "stored": inserted}
