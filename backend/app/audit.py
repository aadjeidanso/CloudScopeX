from sqlalchemy.orm import Session

from app.models import AuditLog


def write_audit_log(
    db: Session,
    org_id: int,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    user_id: int | None = None,
    details_json: dict | None = None,
) -> None:
    # Helper keeps audit writes lightweight and consistent across routes without forcing immediate commits.
    db.add(
        AuditLog(
            org_id=org_id,
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            details_json=details_json or {},
        )
    )
