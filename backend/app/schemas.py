from pydantic import BaseModel
from datetime import datetime
from decimal import Decimal


class OrgCreate(BaseModel):
    name: str

class OrgOut(BaseModel):
    id: int
    name: str

    class Config:
        from_attributes = True

class SignUpRequest(BaseModel):
    organization_name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str | None = None


class ServiceCreate(BaseModel):
    name: str
    provider: str
    environment: str
    team: str | None = None


class ServiceOut(BaseModel):
    id: int
    name: str
    provider: str
    environment: str
    team: str | None = None
    status: str
    last_seen_at: datetime | None = None

    class Config:
        from_attributes = True

class AlertRuleCreate(BaseModel):
    service_id: int
    name: str
    threshold_minutes: int = 5
    severity: str = "warning"
    enabled: bool = True


class AlertRuleOut(BaseModel):
    id: int
    service_id: int
    name: str
    rule_type: str
    threshold_minutes: int
    severity: str
    enabled: bool

    class Config:
        from_attributes = True

class AlertEventOut(BaseModel):
    id: int
    service_id: int
    rule_id: int
    status: str
    message: str
    created_at: datetime

    class Config:
        from_attributes = True


class CloudAccountCreate(BaseModel):
    provider: str
    account_name: str
    account_identifier: str
    config_json: dict | None = None
    credentials_json: dict | None = None


class CloudAccountOut(BaseModel):
    id: int
    provider: str
    account_name: str
    account_identifier: str
    config_json: dict | None = None
    is_active: bool
    created_at: datetime
    last_synced_at: datetime | None = None

    class Config:
        from_attributes = True


class CloudAccountCredentialsUpdate(BaseModel):
    credentials_json: dict


class CostRecordOut(BaseModel):
    id: int
    cloud_account_id: int
    provider: str
    service_name: str
    usage_date: datetime
    amount_usd: Decimal
    currency: str

    class Config:
        from_attributes = True


class CostSummaryItem(BaseModel):
    provider: str
    service_name: str
    total_usd: Decimal


class CostTrendPoint(BaseModel):
    date: datetime
    total_usd: Decimal


class RecommendationOut(BaseModel):
    id: int
    cloud_account_id: int
    provider: str
    title: str
    description: str
    service_name: str | None = None
    estimated_monthly_savings_usd: Decimal
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class OrgApiKeyCreate(BaseModel):
    name: str


class OrgApiKeyOut(BaseModel):
    id: int
    name: str
    revoked: bool
    last_used_at: datetime | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class OrgApiKeyCreateResponse(BaseModel):
    api_key: str
    item: OrgApiKeyOut


class AuditLogOut(BaseModel):
    id: int
    user_id: int | None = None
    action: str
    resource_type: str
    resource_id: str | None = None
    details_json: dict | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class PlatformAlertEventOut(BaseModel):
    id: int
    source: str
    status: str
    alert_name: str
    severity: str | None = None
    fingerprint: str | None = None
    summary: str | None = None
    description: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class ServiceMetricBindingCreate(BaseModel):
    provider: str = "AWS"
    service_id: int
    cloud_account_id: int
    resource_type: str
    aws_region: str = "us-east-1"
    dimension_value: str
    dimension_name: str | None = None
    period_seconds: int = 300


class ServiceMetricBindingOut(BaseModel):
    id: int
    service_id: int
    cloud_account_id: int
    provider: str
    resource_type: str
    aws_region: str
    namespace: str
    dimension_name: str
    dimension_value: str
    period_seconds: int
    created_at: datetime

    class Config:
        from_attributes = True


class MetricPoint(BaseModel):
    ts: datetime
    value: float


class MetricSeries(BaseModel):
    key: str
    label: str
    statistic: str
    unit: str | None = None
    points: list[MetricPoint]
