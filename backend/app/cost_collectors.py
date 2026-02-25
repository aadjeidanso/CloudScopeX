from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal


def _day_start_utc(dt: datetime) -> datetime:
    # Normalize provider windows to UTC midnight so daily aggregation lines up across clouds.
    return datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)


def _parse_yyyymmdd(value: str) -> datetime:
    # Azure Cost Management returns usage dates as YYYYMMDD integers/strings.
    year = int(value[0:4])
    month = int(value[4:6])
    day = int(value[6:8])
    return datetime(year, month, day, tzinfo=timezone.utc)


def fetch_aws_costs(
    account_identifier: str, start: datetime, end: datetime, credentials: dict | None = None
) -> list[dict]:
    # Uses caller environment credentials (IAM role, profile, or static env vars).
    import boto3

    credentials = credentials or {}
    session = boto3.Session(
        aws_access_key_id=credentials.get("aws_access_key_id"),
        aws_secret_access_key=credentials.get("aws_secret_access_key"),
        aws_session_token=credentials.get("aws_session_token"),
        region_name=credentials.get("aws_region") or "us-east-1",
    )
    ce = session.client("ce")

    params = {
        "TimePeriod": {"Start": start.date().isoformat(), "End": end.date().isoformat()},
        "Granularity": "DAILY",
        "Metrics": ["UnblendedCost"],
        "GroupBy": [{"Type": "DIMENSION", "Key": "SERVICE"}],
    }

    if account_identifier:
        params["Filter"] = {
            "Dimensions": {
                "Key": "LINKED_ACCOUNT",
                "Values": [account_identifier],
            }
        }

    response = ce.get_cost_and_usage(**params)
    out: list[dict] = []

    # Flatten provider-specific response blocks into the app's provider-neutral row format.
    for block in response.get("ResultsByTime", []):
        day = datetime.fromisoformat(block["TimePeriod"]["Start"]).replace(tzinfo=timezone.utc)
        for group in block.get("Groups", []):
            out.append(
                {
                    "provider": "AWS",
                    "service_name": group.get("Keys", ["Unknown"])[0],
                    "usage_date": day,
                    "amount_usd": Decimal(group["Metrics"]["UnblendedCost"]["Amount"]),
                    "currency": group["Metrics"]["UnblendedCost"].get("Unit", "USD"),
                    "raw_json": group,
                }
            )

    return out


def fetch_azure_costs(
    subscription_id: str, start: datetime, end: datetime, credentials: dict | None = None
) -> list[dict]:
    # Uses caller environment credentials (Managed Identity, Azure CLI, or service principal env vars).
    from azure.identity import ClientSecretCredential, DefaultAzureCredential
    from azure.mgmt.costmanagement import CostManagementClient
    from azure.mgmt.costmanagement.models import (
        QueryAggregation,
        QueryDataset,
        QueryDefinition,
        QueryGrouping,
        QueryTimePeriod,
    )

    credentials = credentials or {}
    if credentials.get("tenant_id") and credentials.get("client_id") and credentials.get("client_secret"):
        credential = ClientSecretCredential(
            tenant_id=credentials["tenant_id"],
            client_id=credentials["client_id"],
            client_secret=credentials["client_secret"],
        )
    else:
        credential = DefaultAzureCredential()
    client = CostManagementClient(credential=credential)
    scope = f"/subscriptions/{subscription_id}"

    query = QueryDefinition(
        type="Usage",
        timeframe="Custom",
        time_period=QueryTimePeriod(from_property=start, to=end),
        dataset=QueryDataset(
            granularity="Daily",
            aggregation={"totalCost": QueryAggregation(name="Cost", function="Sum")},
            grouping=[QueryGrouping(type="Dimension", name="ServiceName")],
        ),
    )
    result = client.query.usage(scope=scope, parameters=query)

    out: list[dict] = []
    # Column positions are not guaranteed, so we resolve indexes by name once and reuse them.
    column_names = [c.name for c in (result.columns or [])]
    idx_amount = column_names.index("PreTaxCost") if "PreTaxCost" in column_names else -1
    idx_service = column_names.index("ServiceName") if "ServiceName" in column_names else -1
    idx_date = column_names.index("UsageDate") if "UsageDate" in column_names else -1
    idx_currency = column_names.index("Currency") if "Currency" in column_names else -1

    for row in result.rows or []:
        if idx_amount < 0 or idx_date < 0:
            continue
        usage_date = _parse_yyyymmdd(str(row[idx_date]))
        out.append(
            {
                "provider": "AZURE",
                "service_name": row[idx_service] if idx_service >= 0 else "Unknown",
                "usage_date": usage_date,
                "amount_usd": Decimal(str(row[idx_amount])),
                "currency": row[idx_currency] if idx_currency >= 0 else "USD",
                "raw_json": {"row": row, "columns": column_names},
            }
        )

    return out


def fetch_gcp_costs(
    project_id: str,
    billing_export_table: str,
    start: datetime,
    end: datetime,
    credentials: dict | None = None,
) -> list[dict]:
    # Requires Billing Export enabled to BigQuery.
    from google.cloud import bigquery

    credentials = credentials or {}
    if credentials.get("service_account_json"):
        from google.oauth2 import service_account

        creds = service_account.Credentials.from_service_account_info(
            credentials["service_account_json"]
        )
        client = bigquery.Client(project=project_id, credentials=creds)
    else:
        client = bigquery.Client(project=project_id)
    query = f"""
        SELECT
          DATE(usage_start_time) AS usage_date,
          service.description AS service_name,
          SUM(cost) AS total_cost
        FROM `{billing_export_table}`
        WHERE DATE(usage_start_time) >= @start_date
          AND DATE(usage_start_time) < @end_date
        GROUP BY usage_date, service_name
        ORDER BY usage_date DESC
    """
    cfg = bigquery.QueryJobConfig(
        query_parameters=[
            bigquery.ScalarQueryParameter("start_date", "DATE", start.date()),
            bigquery.ScalarQueryParameter("end_date", "DATE", end.date()),
        ]
    )
    rows = client.query(query, job_config=cfg).result()

    out: list[dict] = []
    # Match the same row shape used by AWS/Azure so downstream recommendation logic stays simple.
    for row in rows:
        usage_date = datetime(row["usage_date"].year, row["usage_date"].month, row["usage_date"].day, tzinfo=timezone.utc)
        out.append(
            {
                "provider": "GCP",
                "service_name": row["service_name"] or "Unknown",
                "usage_date": usage_date,
                "amount_usd": Decimal(str(row["total_cost"] or 0)),
                "currency": "USD",
                "raw_json": {"service_name": row["service_name"]},
            }
        )

    return out


def generate_recommendations(cost_rows: list[dict]) -> list[dict]:
    if not cost_rows:
        return []

    # Keep the first-pass heuristics intentionally simple and explainable for demos.
    # We can replace this with deeper FinOps signals later without changing the UI contract.
    # group by service
    by_service: dict[str, list[dict]] = {}
    for row in cost_rows:
        by_service.setdefault(row["service_name"], []).append(row)

    recs: list[dict] = []
    for service_name, rows in by_service.items():
        rows = sorted(rows, key=lambda r: r["usage_date"])
        total = sum((r["amount_usd"] for r in rows), Decimal("0"))
        if total <= Decimal("0"):
            continue

        # Compare a recent 7-day window against the prior 7-day baseline.
        recent = rows[-7:]
        older = rows[-14:-7]
        recent_avg = sum((r["amount_usd"] for r in recent), Decimal("0")) / Decimal(max(len(recent), 1))
        older_avg = (
            sum((r["amount_usd"] for r in older), Decimal("0")) / Decimal(max(len(older), 1))
            if older
            else Decimal("0")
        )

        if older_avg > 0 and recent_avg > older_avg * Decimal("1.30"):
            est = (recent_avg - older_avg) * Decimal("30")
            recs.append(
                {
                    "title": f"Cost spike detected for {service_name}",
                    "description": "Recent spend is 30%+ above prior baseline. Review scaling policy and idle resources.",
                    "service_name": service_name,
                    "estimated_monthly_savings_usd": max(est, Decimal("0")),
                }
            )

        if total > Decimal("1000"):
            recs.append(
                {
                    "title": f"Commitment discount candidate: {service_name}",
                    "description": "High steady usage detected. Evaluate Savings Plans / Reserved Instances / CUDs.",
                    "service_name": service_name,
                    "estimated_monthly_savings_usd": total * Decimal("0.15"),
                }
            )

    return recs


def default_window_days(days: int = 30) -> tuple[datetime, datetime]:
    end = _day_start_utc(datetime.now(timezone.utc) + timedelta(days=1))
    start = _day_start_utc(end - timedelta(days=days))
    return start, end
