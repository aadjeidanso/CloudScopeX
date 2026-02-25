import os
from datetime import datetime, timezone
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer, APIKeyHeader
from jose import jwt, JWTError
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import OrgApiKey, User
from app.security import hash_api_key

JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
JWT_ALG = "HS256"

bearer_scheme = HTTPBearer(auto_error=False)
api_key_scheme = APIKeyHeader(name="X-API-Key", auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    # Most routes use bearer auth; API-key auth is handled by a separate dependency for service endpoints.
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    token = creds.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    # We resolve the user from DB on each request so role/org changes take effect immediately.
    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    return user


def require_role(*roles: str):
    allowed = {r.lower() for r in roles}

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role.lower() not in allowed:
            raise HTTPException(status_code=403, detail="Forbidden")
        return current_user

    return _dependency


def get_org_id_from_api_key(
    api_key: str = Depends(api_key_scheme),
    db: Session = Depends(get_db),
) -> int:
    # API keys are org-scoped and intended for automation-style access (ingestion/heartbeats).
    if not api_key:
        raise HTTPException(status_code=401, detail="Missing API key")

    key_hash = hash_api_key(api_key)
    row = (
        db.query(OrgApiKey)
        .filter(OrgApiKey.key_hash == key_hash, OrgApiKey.revoked.is_(False))
        .first()
    )
    if not row:
        raise HTTPException(status_code=401, detail="Invalid API key")

    # last_used_at supports admin visibility/revocation decisions.
    row.last_used_at = datetime.now(timezone.utc)
    db.commit()
    return row.org_id
