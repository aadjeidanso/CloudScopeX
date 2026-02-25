from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import write_audit_log
from app.db import get_db
from app.deps import get_current_user, require_role
from app.models import OrgApiKey, User
from app.schemas import OrgApiKeyCreate, OrgApiKeyCreateResponse, OrgApiKeyOut
from app.security import generate_api_key, hash_api_key

router = APIRouter(prefix="/api-keys", tags=["API Keys"])


@router.post("", response_model=OrgApiKeyCreateResponse, status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: OrgApiKeyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    raw_key = generate_api_key()
    key_hash = hash_api_key(raw_key)

    row = OrgApiKey(
        org_id=current_user.org_id,
        name=payload.name.strip(),
        key_hash=key_hash,
        revoked=False,
        created_by_user_id=current_user.id,
    )
    db.add(row)
    write_audit_log(
        db=db,
        org_id=current_user.org_id,
        user_id=current_user.id,
        action="api_key.create",
        resource_type="org_api_key",
        details_json={"name": row.name},
    )
    db.commit()
    db.refresh(row)
    return {"api_key": raw_key, "item": row}


@router.get("", response_model=list[OrgApiKeyOut])
def list_api_keys(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(OrgApiKey)
        .filter(OrgApiKey.org_id == current_user.org_id)
        .order_by(OrgApiKey.id.desc())
        .all()
    )


@router.post("/{api_key_id}/revoke", response_model=OrgApiKeyOut)
def revoke_api_key(
    api_key_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    row = (
        db.query(OrgApiKey)
        .filter(OrgApiKey.org_id == current_user.org_id, OrgApiKey.id == api_key_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="API key not found")

    row.revoked = True
    write_audit_log(
        db=db,
        org_id=current_user.org_id,
        user_id=current_user.id,
        action="api_key.revoke",
        resource_type="org_api_key",
        resource_id=str(row.id),
    )
    db.commit()
    db.refresh(row)
    return row
