from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import PlatformAlertEvent, User
from app.schemas import PlatformAlertEventOut

router = APIRouter(prefix="/platform-alerts", tags=["Platform Alerts"])


@router.get("", response_model=list[PlatformAlertEventOut])
def list_platform_alerts(
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row_limit = min(max(limit, 1), 1000)
    # Platform alerts are global to the current deployment; UI-side filtering handles display slicing.
    return (
        db.query(PlatformAlertEvent)
        .order_by(PlatformAlertEvent.id.desc())
        .limit(row_limit)
        .all()
    )
