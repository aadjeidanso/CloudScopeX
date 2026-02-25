from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import User, Service, AlertRule
from app.schemas import AlertRuleCreate, AlertRuleOut

router = APIRouter(prefix="/alerts", tags=["Alert Rules"])


@router.post("", response_model=AlertRuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(
    payload: AlertRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Ensure the service belongs to this org
    svc = (
        db.query(Service)
        .filter(Service.org_id == current_user.org_id, Service.id == payload.service_id)
        .first()
    )
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")

    rule = AlertRule(
        org_id=current_user.org_id,
        service_id=payload.service_id,
        name=payload.name,
        rule_type="heartbeat_missing",
        threshold_minutes=payload.threshold_minutes,
        severity=payload.severity.lower(),
        enabled=payload.enabled,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.get("", response_model=list[AlertRuleOut])
def list_rules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(AlertRule)
        .filter(AlertRule.org_id == current_user.org_id)
        .order_by(AlertRule.id.asc())
        .all()
    )
