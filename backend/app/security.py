import os
import base64
import hashlib
import secrets
from datetime import datetime, timedelta
from jose import jwt
from passlib.context import CryptContext
from cryptography.fernet import Fernet, InvalidToken

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
JWT_ALG = "HS256"
JWT_EXPIRE_MIN = int(os.getenv("JWT_EXPIRE_MIN", "60"))
DATA_ENCRYPTION_KEY = os.getenv("DATA_ENCRYPTION_KEY", "")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return pwd_context.verify(password, password_hash)


def create_access_token(subject: str) -> str:
    # JWTs only carry the user id; role/org are looked up from DB so authorization stays server-truthful.
    expire = datetime.utcnow() + timedelta(minutes=JWT_EXPIRE_MIN)
    payload = {"sub": subject, "exp": expire}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def generate_api_key() -> str:
    # Prefix makes CloudScopeX-issued keys easy to identify in logs and support screenshots.
    return f"csx_{secrets.token_urlsafe(36)}"


def hash_api_key(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()


def _fernet() -> Fernet:
    key = DATA_ENCRYPTION_KEY.strip()
    if not key:
        # Dev fallback keeps local environments usable, but production should always set DATA_ENCRYPTION_KEY.
        digest = hashlib.sha256(JWT_SECRET.encode("utf-8")).digest()
        key = base64.urlsafe_b64encode(digest).decode("utf-8")
    return Fernet(key.encode("utf-8"))


def encrypt_text(value: str) -> str:
    if value is None:
        return ""
    return _fernet().encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt_text(value: str) -> str:
    if not value:
        return ""
    try:
        return _fernet().decrypt(value.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        # Raise a domain-level error so callers can decide whether to fail hard or treat as missing creds.
        raise ValueError("Encrypted data could not be decrypted") from exc
