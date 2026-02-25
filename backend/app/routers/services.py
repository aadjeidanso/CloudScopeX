from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user, get_org_id_from_api_key
from app.models import User, Service
from app.schemas import ServiceCreate, ServiceOut
from sqlalchemy import func 

router = APIRouter(prefix="/services", tags=["Services"])


@router.post("", response_model=ServiceOut, status_code=status.HTTP_201_CREATED)
def create_service(
    payload: ServiceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Basic duplicate protection: same org cannot have same service name twice
    existing = (
        db.query(Service)
        .filter(Service.org_id == current_user.org_id, Service.name == payload.name)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Service name already exists in your org")

    svc = Service(
        org_id=current_user.org_id,
        name=payload.name,
        provider=payload.provider.upper(),
        environment=payload.environment.lower(),
        team=payload.team,
    )
    db.add(svc)
    db.commit()
    db.refresh(svc)
    return svc


@router.get("", response_model=list[ServiceOut])
def list_services(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(Service)
        .filter(Service.org_id == current_user.org_id)
        .order_by(Service.id.asc())
        .all()
    )


@router.get("/{service_id}", response_model=ServiceOut)
def get_service(
    service_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc = (
        db.query(Service)
        .filter(Service.org_id == current_user.org_id, Service.id == service_id)
        .first()
    )
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")
    return svc


@router.post("/{service_id}/heartbeat", response_model=ServiceOut)
def heartbeat(
    service_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc = (
        db.query(Service)
        .filter(Service.org_id == current_user.org_id, Service.id == service_id)
        .first()
    )
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")

    svc.status = "healthy"
    svc.last_seen_at = func.now()
    db.commit()
    db.refresh(svc)
    return svc


@router.post("/{service_id}/heartbeat-ingest", response_model=ServiceOut)
def heartbeat_ingest(
    service_id: int,
    db: Session = Depends(get_db),
    org_id: int = Depends(get_org_id_from_api_key),
):
    svc = db.query(Service).filter(Service.org_id == org_id, Service.id == service_id).first()
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")

    svc.status = "healthy"
    svc.last_seen_at = func.now()
    db.commit()
    db.refresh(svc)
    return svc
