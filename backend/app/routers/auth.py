from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Organization, User
from app.schemas import SignUpRequest, LoginRequest, TokenResponse
from app.security import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignUpRequest, db: Session = Depends(get_db)):
    # 1) Ensure org name is unique
    org_exists = db.query(Organization).filter(Organization.name == payload.organization_name).first()
    if org_exists:
        raise HTTPException(status_code=409, detail="Organization already exists")

    # 2) Ensure email is unique
    user_exists = db.query(User).filter(User.email == payload.email).first()
    if user_exists:
        raise HTTPException(status_code=409, detail="Email already registered")

    # 3) Create org
    org = Organization(name=payload.organization_name)
    db.add(org)
    db.commit()
    db.refresh(org)

    # 4) Bootstrap the first user in a new org as admin.
    user = User(
        org_id=org.id,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role="admin",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # 5) Return token immediately so signup flows directly into the app without a second login call.
    token = create_access_token(subject=str(user.id))
    return {"access_token": token, "token_type": "bearer", "role": user.role}


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    # Keep login errors intentionally generic so we do not leak whether an email exists.
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_access_token(subject=str(user.id))
    return {"access_token": token, "token_type": "bearer", "role": user.role}
