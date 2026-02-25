from datetime import datetime, timezone
import json

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.cost_collectors import (
    default_window_days,
    fetch_aws_costs,
    fetch_azure_costs,
    fetch_gcp_costs,
    generate_recommendations,
)
from app.models import CloudAccount, CostRecord, Recommendation
from app.security import decrypt_text


def sync_account_costs(db: Session, org_id: int, account: CloudAccount, days: int = 30) -> dict:
    if days < 1 or days > 365:
        raise HTTPException(status_code=400, detail="days must be between 1 and 365")

    # Use one shared window across providers so UI comparisons and recommendation windows align.
    start, end = default_window_days(days=days)

    credentials = {}
    if account.encrypted_credentials:
        try:
            # Treat decryption errors as "no creds" so the caller gets a provider-specific auth error later.
            credentials = json.loads(decrypt_text(account.encrypted_credentials))
        except Exception:
            credentials = {}

    if account.provider == "AWS":
        rows = fetch_aws_costs(
            account.account_identifier,
            start=start,
            end=end,
            credentials=credentials,
        )
    elif account.provider == "AZURE":
        rows = fetch_azure_costs(
            account.account_identifier,
            start=start,
            end=end,
            credentials=credentials,
        )
    elif account.provider == "GCP":
        cfg = account.config_json or {}
        billing_export_table = cfg.get("billing_export_table")
        if not billing_export_table:
            raise HTTPException(
                status_code=400,
                detail="GCP account requires config_json.billing_export_table",
            )
        project_id = cfg.get("billing_project_id") or account.account_identifier
        rows = fetch_gcp_costs(
            project_id=project_id,
            billing_export_table=billing_export_table,
            start=start,
            end=end,
            credentials=credentials,
        )
    else:
        raise HTTPException(status_code=400, detail="Unsupported provider")

    # Replace the target window on each sync to keep retries/idempotent re-syncs simple.
    (
        db.query(CostRecord)
        .filter(
            CostRecord.org_id == org_id,
            CostRecord.cloud_account_id == account.id,
            CostRecord.usage_date >= start,
            CostRecord.usage_date < end,
        )
        .delete(synchronize_session=False)
    )

    for row in rows:
        db.add(
            CostRecord(
                org_id=org_id,
                cloud_account_id=account.id,
                provider=account.provider,
                service_name=row["service_name"],
                usage_date=row["usage_date"],
                amount_usd=row["amount_usd"],
                currency=row.get("currency", "USD"),
                raw_json=row.get("raw_json"),
            )
        )

    # Recommendations are regenerated from the fresh cost window each sync.
    db.query(Recommendation).filter(
        Recommendation.org_id == org_id,
        Recommendation.cloud_account_id == account.id,
    ).delete(synchronize_session=False)

    generated = generate_recommendations(rows)
    for rec in generated:
        db.add(
            Recommendation(
                org_id=org_id,
                cloud_account_id=account.id,
                provider=account.provider,
                title=rec["title"],
                description=rec["description"],
                service_name=rec.get("service_name"),
                estimated_monthly_savings_usd=rec["estimated_monthly_savings_usd"],
                status="open",
            )
        )

    account.last_synced_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "cloud_account_id": account.id,
        "inserted_cost_rows": len(rows),
        "recommendations_created": len(generated),
        "window_start": start.isoformat(),
        "window_end": end.isoformat(),
    }
