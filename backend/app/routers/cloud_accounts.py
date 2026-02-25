from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
import json

from app.audit import write_audit_log
from app.cost_sync import sync_account_costs
from app.db import get_db
from app.deps import get_current_user, require_role
from app.models import CloudAccount, User
from app.schemas import CloudAccountCreate, CloudAccountOut, CloudAccountCredentialsUpdate
from app.security import encrypt_text

router = APIRouter(prefix="/cloud-accounts", tags=["Cloud Accounts"])


@router.post("", response_model=CloudAccountOut, status_code=status.HTTP_201_CREATED)
def create_cloud_account(
    payload: CloudAccountCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    # Normalize provider input up front so downstream queries stay strict/predictable.
    provider = payload.provider.upper().strip()
    if provider not in {"AWS", "AZURE", "GCP"}:
        raise HTTPException(status_code=400, detail="provider must be AWS, AZURE, or GCP")

    # Account identifier is the uniqueness anchor (AWS account ID, Azure subscription ID, GCP project ID).
    existing = (
        db.query(CloudAccount)
        .filter(
            CloudAccount.org_id == current_user.org_id,
            CloudAccount.provider == provider,
            CloudAccount.account_identifier == payload.account_identifier,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Cloud account already linked")

    # Credentials are encrypted before persistence; plaintext only exists in request scope.
    row = CloudAccount(
        org_id=current_user.org_id,
        provider=provider,
        account_name=payload.account_name.strip(),
        account_identifier=payload.account_identifier.strip(),
        config_json=payload.config_json or {},
        encrypted_credentials=encrypt_text(json.dumps(payload.credentials_json or {})),
        is_active=True,
    )
    db.add(row)
    # Cloud account linking is a high-value action, so we always audit it.
    write_audit_log(
        db=db,
        org_id=current_user.org_id,
        user_id=current_user.id,
        action="cloud_account.create",
        resource_type="cloud_account",
        details_json={
            "provider": provider,
            "account_identifier": payload.account_identifier.strip(),
        },
    )
    db.commit()
    db.refresh(row)
    return row


@router.get("", response_model=list[CloudAccountOut])
def list_cloud_accounts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(CloudAccount)
        .filter(CloudAccount.org_id == current_user.org_id)
        .order_by(CloudAccount.id.asc())
        .all()
    )


@router.post("/{cloud_account_id}/sync-costs")
def sync_costs_for_account(
    cloud_account_id: int,
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    account = (
        db.query(CloudAccount)
        .filter(CloudAccount.org_id == current_user.org_id, CloudAccount.id == cloud_account_id)
        .first()
    )
    if not account:
        raise HTTPException(status_code=404, detail="Cloud account not found")

    try:
        # Manual sync endpoint is intentionally thin and delegates provider-specific logic to cost_sync.
        result = sync_account_costs(db=db, org_id=current_user.org_id, account=account, days=days)
        write_audit_log(
            db=db,
            org_id=current_user.org_id,
            user_id=current_user.id,
            action="cloud_account.sync_costs",
            resource_type="cloud_account",
            resource_id=str(account.id),
            details_json={"days": days, "inserted": result.get("inserted_cost_rows", 0)},
        )
        db.commit()
        return result
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Cost sync failed: {exc}") from exc


@router.post("/{cloud_account_id}/credentials", response_model=CloudAccountOut)
def update_cloud_credentials(
    cloud_account_id: int,
    payload: CloudAccountCredentialsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    account = (
        db.query(CloudAccount)
        .filter(CloudAccount.org_id == current_user.org_id, CloudAccount.id == cloud_account_id)
        .first()
    )
    if not account:
        raise HTTPException(status_code=404, detail="Cloud account not found")

    # Credential rotation keeps the same cloud account record/bindings while refreshing secrets.
    account.encrypted_credentials = encrypt_text(json.dumps(payload.credentials_json))
    write_audit_log(
        db=db,
        org_id=current_user.org_id,
        user_id=current_user.id,
        action="cloud_account.update_credentials",
        resource_type="cloud_account",
        resource_id=str(account.id),
    )
    db.commit()
    db.refresh(account)
    return account
