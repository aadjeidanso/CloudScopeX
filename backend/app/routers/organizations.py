from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.deps import get_current_user
from app.models import User
from app.db import get_db
from app.models import Organization
from app.schemas import  OrgOut

router = APIRouter(prefix="/orgs", tags=["Organizations"])


@router.post("", response_model=OrgOut, status_code=status.HTTP_403_FORBIDDEN)
def create_org(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    raise HTTPException(status_code=403, detail="Organizations are created during signup")

@router.get("/me", response_model=OrgOut)
def get_my_org(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    org = db.query(Organization).filter(Organization.id == current_user.org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    return org
