from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import User, AlertEvent
from app.schemas import AlertEventOut

router = APIRouter(prefix="/alert-events", tags=["Alert Events"])

@router.get("", response_model=list[AlertEventOut])
def list_events(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return (
        db.query(AlertEvent)
        .filter(AlertEvent.org_id == current_user.org_id)
        .order_by(AlertEvent.id.desc())
        .all()
    )
