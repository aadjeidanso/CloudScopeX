from sqlalchemy import Column, Integer, String, DateTime, func, ForeignKey, Text
from sqlalchemy.orm import relationship
from .db import Base
from sqlalchemy import Boolean
from sqlalchemy import Numeric, JSON

class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, unique=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    users = relationship("User", back_populates="organization")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False)
    email = Column(String(255), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default="admin")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    organization = relationship("Organization", back_populates="users")


# (keep Organization and User above as they are)

class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)

    name = Column(String(200), nullable=False)
    provider = Column(String(20), nullable=False)       # AWS / AZURE / GCP
    environment = Column(String(20), nullable=False)    # prod / staging / dev
    team = Column(String(100), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    status = Column(String(20), nullable=False, default="unknown")
    last_seen_at = Column(DateTime(timezone=True), nullable=True)


class AlertRule(Base):
    __tablename__ = "alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False, index=True)

    name = Column(String(200), nullable=False)
    rule_type = Column(String(50), nullable=False, default="heartbeat_missing")
    threshold_minutes = Column(Integer, nullable=False, default=5)
    severity = Column(String(20), nullable=False, default="warning")
    enabled = Column(Boolean, nullable=False, default=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

class AlertEvent(Base):
    __tablename__ = "alert_events"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False, index=True)
    rule_id = Column(Integer, ForeignKey("alert_rules.id"), nullable=False, index=True)

    status = Column(String(20), nullable=False)  # "firing" or "resolved"
    message = Column(String(500), nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CloudAccount(Base):
    __tablename__ = "cloud_accounts"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)

    provider = Column(String(20), nullable=False)  # AWS / AZURE / GCP
    account_name = Column(String(200), nullable=False)
    account_identifier = Column(String(200), nullable=False)  # acct id / sub id / project id
    config_json = Column(JSON, nullable=True)
    encrypted_credentials = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_synced_at = Column(DateTime(timezone=True), nullable=True)


class CostRecord(Base):
    __tablename__ = "cost_records"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    cloud_account_id = Column(Integer, ForeignKey("cloud_accounts.id"), nullable=False, index=True)

    provider = Column(String(20), nullable=False)
    service_name = Column(String(255), nullable=False)
    usage_date = Column(DateTime(timezone=True), nullable=False, index=True)
    amount_usd = Column(Numeric(14, 4), nullable=False)
    currency = Column(String(10), nullable=False, default="USD")
    raw_json = Column(JSON, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    cloud_account_id = Column(Integer, ForeignKey("cloud_accounts.id"), nullable=False, index=True)

    provider = Column(String(20), nullable=False)
    title = Column(String(255), nullable=False)
    description = Column(String(1000), nullable=False)
    service_name = Column(String(255), nullable=True)
    estimated_monthly_savings_usd = Column(Numeric(14, 2), nullable=False, default=0)
    status = Column(String(30), nullable=False, default="open")  # open / dismissed / accepted

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class OrgApiKey(Base):
    __tablename__ = "org_api_keys"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)

    name = Column(String(200), nullable=False)
    key_hash = Column(String(255), nullable=False, unique=True, index=True)
    revoked = Column(Boolean, nullable=False, default=False)
    last_used_at = Column(DateTime(timezone=True), nullable=True)

    created_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    action = Column(String(100), nullable=False)
    resource_type = Column(String(100), nullable=False)
    resource_id = Column(String(100), nullable=True)
    details_json = Column(JSON, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class PlatformAlertEvent(Base):
    __tablename__ = "platform_alert_events"

    id = Column(Integer, primary_key=True, index=True)
    source = Column(String(50), nullable=False, default="alertmanager")
    status = Column(String(20), nullable=False)  # firing / resolved
    alert_name = Column(String(255), nullable=False)
    severity = Column(String(50), nullable=True)
    fingerprint = Column(String(255), nullable=True, index=True)
    summary = Column(String(1000), nullable=True)
    description = Column(String(2000), nullable=True)
    starts_at = Column(DateTime(timezone=True), nullable=True)
    ends_at = Column(DateTime(timezone=True), nullable=True)
    raw_json = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ServiceMetricBinding(Base):
    __tablename__ = "service_metric_bindings"

    id = Column(Integer, primary_key=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False, index=True)
    cloud_account_id = Column(Integer, ForeignKey("cloud_accounts.id"), nullable=False, index=True)

    provider = Column(String(20), nullable=False, default="AWS")
    resource_type = Column(String(50), nullable=False)  # ec2/alb/rds/lambda
    aws_region = Column(String(50), nullable=False, default="us-east-1")
    namespace = Column(String(100), nullable=False)
    dimension_name = Column(String(100), nullable=False)
    dimension_value = Column(String(255), nullable=False)
    period_seconds = Column(Integer, nullable=False, default=300)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
