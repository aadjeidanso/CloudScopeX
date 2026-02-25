import time
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.notify import notify_all
from app.db import SessionLocal
from app.models import Service, AlertRule, AlertEvent


def _to_utc(dt: datetime) -> datetime:
    # Heartbeats may come back as naive timestamps depending on DB/driver settings.
    # Normalize before comparing so alert windows are consistent.
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def check_alerts():
    db: Session = SessionLocal()

    try:
        # Evaluate all enabled rules in one pass and commit once at the end to keep the worker simple.
        rules = db.query(AlertRule).filter(AlertRule.enabled.is_(True)).all()

        for rule in rules:
            service = (
                db.query(Service)
                .filter(Service.id == rule.service_id, Service.org_id == rule.org_id)
                .first()
            )
            if not service:
                continue

            # New services often exist before the first heartbeat arrives.
            # Skipping here avoids immediate false positives.
            if not service.last_seen_at:
                continue

            now = datetime.now(timezone.utc)
            delta = now - _to_utc(service.last_seen_at)
            is_missing = delta > timedelta(minutes=rule.threshold_minutes)

            last_event = (
                db.query(AlertEvent)
                .filter(
                    AlertEvent.org_id == rule.org_id,
                    AlertEvent.service_id == rule.service_id,
                    AlertEvent.rule_id == rule.id,
                )
                .order_by(AlertEvent.id.desc())
                .first()
            )

            if is_missing:
                service.status = "critical"

                # Only emit a new firing event on state transition.
                if (last_event is None) or (last_event.status != "firing"):
                    msg = f"Service {service.name} missed heartbeat for > {rule.threshold_minutes} minute(s)"
                    db.add(
                        AlertEvent(
                            org_id=rule.org_id,
                            service_id=rule.service_id,
                            rule_id=rule.id,
                            status="firing",
                            message=msg,
                        )
                    )

                    notify_all(
                        subject=f"ALERT FIRING [{rule.severity.upper()}] - {service.name}",
                        text=f"Service '{service.name}' missed heartbeat for > {rule.threshold_minutes} minute(s).",
                        slack_text=(
                            f"ALERT FIRING [{rule.severity.upper()}] {service.name}\n"
                            f"Missed heartbeat for > {rule.threshold_minutes} minute(s)."
                        ),
                    )

            else:
                service.status = "healthy"

                # Mirror the transition back to healthy with a resolved event/notification.
                if last_event and last_event.status == "firing":
                    msg = f"Service {service.name} recovered (heartbeat received)"
                    db.add(
                        AlertEvent(
                            org_id=rule.org_id,
                            service_id=rule.service_id,
                            rule_id=rule.id,
                            status="resolved",
                            message=msg,
                        )
                    )

                    notify_all(
                        subject=f"ALERT RESOLVED - {service.name}",
                        text=f"Service '{service.name}' recovered (heartbeat received).",
                        slack_text=(
                            f"ALERT RESOLVED {service.name}\n"
                            "Heartbeat received. Service recovered."
                        ),
                    )

        db.commit()

    finally:
        db.close()


def main():
    while True:
        print("Checking alerts...")
        check_alerts()
        # Short interval keeps the demo responsive while still being cheap to run locally.
        time.sleep(10)


if __name__ == "__main__":
    main()
