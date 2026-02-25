from datetime import datetime, timedelta, timezone
import json

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user, require_role
from app.models import CloudAccount, Service, ServiceMetricBinding, User
from app.schemas import MetricSeries, ServiceMetricBindingCreate, ServiceMetricBindingOut
from app.security import decrypt_text

router = APIRouter(prefix="/service-metrics", tags=["Service Metrics"])


RESOURCE_PROFILES = {
    # Provider metric profiles let the UI create bindings without hardcoding namespaces/metric names.
    # This keeps the binding API generic while still supporting provider-specific metric details.
    "AWS": {
        "ec2": {
            "namespace": "AWS/EC2",
            "dimension_name": "InstanceId",
            "metrics": [
                {"name": "CPUUtilization", "stat": "Average", "label": "CPU %", "unit": "Percent"},
                {"name": "NetworkIn", "stat": "Sum", "label": "Network In", "unit": "Bytes"},
                {"name": "NetworkOut", "stat": "Sum", "label": "Network Out", "unit": "Bytes"},
                {"name": "StatusCheckFailed", "stat": "Maximum", "label": "Status Check Failed", "unit": "Count"},
            ],
        },
        "alb": {
            "namespace": "AWS/ApplicationELB",
            "dimension_name": "LoadBalancer",
            "metrics": [
                {"name": "RequestCount", "stat": "Sum", "label": "Requests", "unit": "Count"},
                {"name": "TargetResponseTime", "stat": "Average", "label": "Target Latency", "unit": "Seconds"},
                {"name": "HTTPCode_Target_5XX_Count", "stat": "Sum", "label": "Target 5xx", "unit": "Count"},
            ],
        },
        "rds": {
            "namespace": "AWS/RDS",
            "dimension_name": "DBInstanceIdentifier",
            "metrics": [
                {"name": "CPUUtilization", "stat": "Average", "label": "CPU %", "unit": "Percent"},
                {"name": "DatabaseConnections", "stat": "Average", "label": "DB Connections", "unit": "Count"},
                {"name": "FreeStorageSpace", "stat": "Average", "label": "Free Storage", "unit": "Bytes"},
                {"name": "ReadLatency", "stat": "Average", "label": "Read Latency", "unit": "Seconds"},
            ],
        },
        "lambda": {
            "namespace": "AWS/Lambda",
            "dimension_name": "FunctionName",
            "metrics": [
                {"name": "Invocations", "stat": "Sum", "label": "Invocations", "unit": "Count"},
                {"name": "Errors", "stat": "Sum", "label": "Errors", "unit": "Count"},
                {"name": "Duration", "stat": "Average", "label": "Duration", "unit": "Milliseconds"},
                {"name": "Throttles", "stat": "Sum", "label": "Throttles", "unit": "Count"},
            ],
        },
    },
    "AZURE": {
        "azure_vm": {
            "namespace": "Microsoft.Compute/virtualMachines",
            "dimension_name": "ResourceId",
            "metrics": [
                {"name": "Percentage CPU", "stat": "Average", "label": "CPU %", "unit": "Percent"},
                {"name": "Network In Total", "stat": "Total", "label": "Network In", "unit": "Bytes"},
                {"name": "Network Out Total", "stat": "Total", "label": "Network Out", "unit": "Bytes"},
            ],
        }
    },
    "GCP": {
        "gcp_gce": {
            "namespace": "gce_instance",
            "dimension_name": "instance_id",
            "metrics": [
                {
                    "name": "compute.googleapis.com/instance/cpu/utilization",
                    "stat": "ALIGN_MEAN",
                    "label": "CPU Utilization",
                    "unit": "Ratio",
                },
                {
                    "name": "compute.googleapis.com/instance/network/received_bytes_count",
                    "stat": "ALIGN_RATE",
                    "label": "Network In Rate",
                    "unit": "By/s",
                },
                {
                    "name": "compute.googleapis.com/instance/network/sent_bytes_count",
                    "stat": "ALIGN_RATE",
                    "label": "Network Out Rate",
                    "unit": "By/s",
                },
            ],
        }
    },
}


def _load_credentials(account: CloudAccount) -> dict:
    # Cloud credentials are stored encrypted-at-rest; decrypt only at the point of use.
    if not account.encrypted_credentials:
        return {}
    try:
        return json.loads(decrypt_text(account.encrypted_credentials))
    except Exception:
        return {}


def _aws_client(account: CloudAccount, region: str):
    import boto3

    creds = _load_credentials(account)
    # Region can come from the binding (preferred) or the saved account config.
    session = boto3.Session(
        aws_access_key_id=creds.get("aws_access_key_id"),
        aws_secret_access_key=creds.get("aws_secret_access_key"),
        aws_session_token=creds.get("aws_session_token"),
        region_name=region or creds.get("aws_region") or "us-east-1",
    )
    return session


def _aws_cloudwatch_client(account: CloudAccount, region: str):
    return _aws_client(account, region).client("cloudwatch")


def _azure_metrics_client(account: CloudAccount):
    creds = _load_credentials(account)
    from azure.identity import ClientSecretCredential, DefaultAzureCredential
    from azure.monitor.query import MetricsQueryClient

    # Support explicit service principal creds first, then fall back to ambient credentials for local ops.
    if creds.get("tenant_id") and creds.get("client_id") and creds.get("client_secret"):
        credential = ClientSecretCredential(
            tenant_id=creds["tenant_id"],
            client_id=creds["client_id"],
            client_secret=creds["client_secret"],
        )
    else:
        credential = DefaultAzureCredential()
    return MetricsQueryClient(credential)


def _gcp_metric_client(account: CloudAccount):
    creds = _load_credentials(account)
    from google.cloud import monitoring_v3

    if creds.get("service_account_json"):
        from google.oauth2 import service_account

        gcreds = service_account.Credentials.from_service_account_info(creds["service_account_json"])
        return monitoring_v3.MetricServiceClient(credentials=gcreds)
    return monitoring_v3.MetricServiceClient()


def _query_aws_series(binding: ServiceMetricBinding, account: CloudAccount, start: datetime, end: datetime):
    profile = RESOURCE_PROFILES["AWS"].get(binding.resource_type)
    if not profile:
        return []
    cw = _aws_cloudwatch_client(account, binding.aws_region)
    output = []
    # Return a normalized list of metric series so the frontend can render AWS/Azure/GCP uniformly.
    for metric in profile["metrics"]:
        resp = cw.get_metric_statistics(
            Namespace=binding.namespace,
            MetricName=metric["name"],
            Dimensions=[{"Name": binding.dimension_name, "Value": binding.dimension_value}],
            StartTime=start,
            EndTime=end,
            Period=binding.period_seconds,
            Statistics=[metric["stat"]],
        )
        points = []
        for dp in sorted(resp.get("Datapoints", []), key=lambda d: d["Timestamp"]):
            val = dp.get(metric["stat"])
            if val is None:
                continue
            points.append({"ts": dp["Timestamp"], "value": float(val)})
        output.append(
            {
                "key": f"{binding.id}:{metric['name']}",
                "label": f"{metric['label']} ({binding.resource_type.upper()}:{binding.dimension_value})",
                "statistic": metric["stat"],
                "unit": metric.get("unit"),
                "points": points,
            }
        )
    return output


def _query_azure_series(binding: ServiceMetricBinding, account: CloudAccount, start: datetime, end: datetime):
    profile = RESOURCE_PROFILES["AZURE"].get(binding.resource_type)
    if not profile:
        return []
    client = _azure_metrics_client(account)
    output = []
    from datetime import timedelta as dt_timedelta

    for metric in profile["metrics"]:
        # Azure resource ID is stored in dimension_value for first-pass support.
        response = client.query_resource(
            resource_uri=binding.dimension_value,
            metric_names=[metric["name"]],
            timespan=(start, end),
            granularity=dt_timedelta(seconds=binding.period_seconds),
            aggregations=[metric["stat"].lower()],
        )
        points = []
        for m in getattr(response, "metrics", []) or []:
            for ts in getattr(m, "timeseries", []) or []:
                for dp in getattr(ts, "data", []) or []:
                    val = getattr(dp, metric["stat"].lower(), None)
                    if val is None:
                        continue
                    t = getattr(dp, "timestamp", None)
                    if t is None:
                        continue
                    points.append({"ts": t, "value": float(val)})
        points.sort(key=lambda p: p["ts"])
        output.append(
            {
                "key": f"{binding.id}:{metric['name']}",
                "label": f"{metric['label']} (AZURE:{binding.resource_type})",
                "statistic": metric["stat"],
                "unit": metric.get("unit"),
                "points": points,
            }
        )
    return output


def _query_gcp_series(binding: ServiceMetricBinding, account: CloudAccount, start: datetime, end: datetime):
    profile = RESOURCE_PROFILES["GCP"].get(binding.resource_type)
    if not profile:
        return []
    client = _gcp_metric_client(account)
    creds = _load_credentials(account)
    project_id = (account.config_json or {}).get("gcp_metrics_project_id") or account.account_identifier
    project_name = f"projects/{project_id}"
    output = []

    from google.cloud import monitoring_v3

    aligner_map = {
        "ALIGN_MEAN": monitoring_v3.Aggregation.Aligner.ALIGN_MEAN,
        "ALIGN_RATE": monitoring_v3.Aggregation.Aligner.ALIGN_RATE,
        "ALIGN_SUM": monitoring_v3.Aggregation.Aligner.ALIGN_SUM,
    }

    for metric in profile["metrics"]:
        interval = monitoring_v3.TimeInterval(
            end_time={"seconds": int(end.timestamp())},
            start_time={"seconds": int(start.timestamp())},
        )
        aggregation = monitoring_v3.Aggregation(
            alignment_period={"seconds": binding.period_seconds},
            per_series_aligner=aligner_map.get(metric["stat"], monitoring_v3.Aggregation.Aligner.ALIGN_MEAN),
        )
        filter_expr = (
            f'metric.type="{metric["name"]}" '
            f'AND resource.type="{binding.namespace}" '
            f'AND resource.labels.{binding.dimension_name}="{binding.dimension_value}"'
        )
        series_iter = client.list_time_series(
            request={
                "name": project_name,
                "filter": filter_expr,
                "interval": interval,
                "view": monitoring_v3.ListTimeSeriesRequest.TimeSeriesView.FULL,
                "aggregation": aggregation,
            }
        )
        points = []
        for ts in series_iter:
            for p in ts.points:
                val = None
                if p.value.double_value is not None:
                    val = p.value.double_value
                elif p.value.int64_value is not None:
                    val = p.value.int64_value
                if val is None:
                    continue
                sec = p.interval.end_time.timestamp()
                points.append({"ts": datetime.fromtimestamp(sec, tz=timezone.utc), "value": float(val)})
        points.sort(key=lambda p: p["ts"])
        output.append(
            {
                "key": f"{binding.id}:{metric['name']}",
                "label": f"{metric['label']} (GCP:{binding.resource_type})",
                "statistic": metric["stat"],
                "unit": metric.get("unit"),
                "points": points,
            }
        )
    return output


def _fetch_binding_series(binding: ServiceMetricBinding, account: CloudAccount, start: datetime, end: datetime):
    # Single provider dispatch point keeps route code readable and makes new providers cheaper to add.
    provider = (binding.provider or "AWS").upper()
    if provider == "AWS":
        return _query_aws_series(binding, account, start, end)
    if provider == "AZURE":
        return _query_azure_series(binding, account, start, end)
    if provider == "GCP":
        return _query_gcp_series(binding, account, start, end)
    return []


@router.post("/bindings", response_model=ServiceMetricBindingOut, status_code=status.HTTP_201_CREATED)
def create_binding(
    payload: ServiceMetricBindingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
):
    # Validate against our supported profile table before touching DB state.
    provider = payload.provider.upper().strip()
    if provider not in RESOURCE_PROFILES:
        raise HTTPException(status_code=400, detail="Unsupported provider")

    resource_type = payload.resource_type.lower().strip()
    profile = RESOURCE_PROFILES[provider].get(resource_type)
    if not profile:
        raise HTTPException(status_code=400, detail="Unsupported resource_type for provider")

    svc = db.query(Service).filter(Service.org_id == current_user.org_id, Service.id == payload.service_id).first()
    if not svc:
        raise HTTPException(status_code=404, detail="Service not found")

    account = (
        db.query(CloudAccount)
        .filter(
            CloudAccount.org_id == current_user.org_id,
            CloudAccount.id == payload.cloud_account_id,
            CloudAccount.provider == provider,
        )
        .first()
    )
    if not account:
        raise HTTPException(status_code=404, detail=f"{provider} cloud account not found")

    # Prevent duplicate bindings for the same service/resource pair to avoid duplicate charts and API calls.
    existing = (
        db.query(ServiceMetricBinding)
        .filter(
            ServiceMetricBinding.org_id == current_user.org_id,
            ServiceMetricBinding.service_id == payload.service_id,
            ServiceMetricBinding.provider == provider,
            ServiceMetricBinding.resource_type == resource_type,
            ServiceMetricBinding.dimension_value == payload.dimension_value.strip(),
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Metric binding already exists")

    # We persist the resolved namespace/dimension shape so query paths stay fast and deterministic later.
    row = ServiceMetricBinding(
        org_id=current_user.org_id,
        service_id=payload.service_id,
        cloud_account_id=payload.cloud_account_id,
        provider=provider,
        resource_type=resource_type,
        aws_region=(payload.aws_region or "us-east-1"),
        namespace=profile["namespace"],
        dimension_name=(payload.dimension_name or profile["dimension_name"]),
        dimension_value=payload.dimension_value.strip(),
        period_seconds=max(60, min(payload.period_seconds, 3600)),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.get("/bindings", response_model=list[ServiceMetricBindingOut])
def list_bindings(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return (
        db.query(ServiceMetricBinding)
        .filter(ServiceMetricBinding.org_id == current_user.org_id)
        .order_by(ServiceMetricBinding.id.desc())
        .all()
    )


@router.get("/aws-discovery")
def aws_discovery(
    cloud_account_id: int,
    resource_type: str,
    region: str = "us-east-1",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    account = (
        db.query(CloudAccount)
        .filter(
            CloudAccount.org_id == current_user.org_id,
            CloudAccount.id == cloud_account_id,
            CloudAccount.provider == "AWS",
        )
        .first()
    )
    if not account:
        raise HTTPException(status_code=404, detail="AWS cloud account not found")

    # Discovery is intentionally AWS-only for now; Azure/GCP bindings are still manual-first.
    resource_type = resource_type.lower().strip()
    session = _aws_client(account, region)
    items = []

    try:
        if resource_type == "ec2":
            ec2 = session.client("ec2")
            resp = ec2.describe_instances()
            for reservation in resp.get("Reservations", []):
                for inst in reservation.get("Instances", []):
                    name = None
                    for tag in inst.get("Tags", []) or []:
                        if tag.get("Key") == "Name":
                            name = tag.get("Value")
                            break
                    iid = inst.get("InstanceId")
                    if iid:
                        items.append({"id": iid, "label": f"{iid}{f' ({name})' if name else ''}"})
        elif resource_type == "alb":
            elbv2 = session.client("elbv2")
            resp = elbv2.describe_load_balancers()
            for lb in resp.get("LoadBalancers", []):
                arn = lb.get("LoadBalancerArn", "")
                # CloudWatch ALB metrics use the ARN suffix, not the friendly LB name.
                dim = arn.split("loadbalancer/")[-1] if "loadbalancer/" in arn else lb.get("LoadBalancerName")
                if dim:
                    items.append({"id": dim, "label": f"{lb.get('LoadBalancerName')} ({dim})"})
        elif resource_type == "rds":
            rds = session.client("rds")
            resp = rds.describe_db_instances()
            for dbi in resp.get("DBInstances", []):
                ident = dbi.get("DBInstanceIdentifier")
                if ident:
                    items.append({"id": ident, "label": ident})
        elif resource_type == "lambda":
            lam = session.client("lambda")
            paginator = lam.get_paginator("list_functions")
            for page in paginator.paginate():
                for fn in page.get("Functions", []):
                    name = fn.get("FunctionName")
                    if name:
                        items.append({"id": name, "label": name})
        else:
            raise HTTPException(status_code=400, detail="Unsupported AWS resource_type")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"AWS discovery failed: {exc}") from exc

    return {"items": items}


@router.get("/services/{service_id}/series", response_model=list[MetricSeries])
def get_service_metrics_series(
    service_id: int,
    hours: int = 6,
    provider: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if hours < 1 or hours > 168:
        raise HTTPException(status_code=400, detail="hours must be between 1 and 168")

    # Bindings are the service/resource mapping layer. The route simply fans out across matching bindings.
    q = db.query(ServiceMetricBinding).filter(
        ServiceMetricBinding.org_id == current_user.org_id,
        ServiceMetricBinding.service_id == service_id,
    )
    if provider:
        q = q.filter(ServiceMetricBinding.provider == provider.upper())
    bindings = q.order_by(ServiceMetricBinding.id.asc()).all()
    if not bindings:
        return []

    start = datetime.now(timezone.utc) - timedelta(hours=hours)
    end = datetime.now(timezone.utc)
    output = []
    for binding in bindings:
        account = (
            db.query(CloudAccount)
            .filter(
                CloudAccount.org_id == current_user.org_id,
                CloudAccount.id == binding.cloud_account_id,
                CloudAccount.provider == binding.provider,
            )
            .first()
        )
        if not account:
            continue
        try:
            output.extend(_fetch_binding_series(binding, account, start, end))
        except Exception:
            # Keep the whole metrics view usable even if a single binding/provider query fails.
            continue
    return output


@router.get("/services/{service_id}/aws-cloudwatch", response_model=list[MetricSeries])
def get_service_aws_metrics_compat(
    service_id: int,
    hours: int = 6,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_service_metrics_series(
        service_id=service_id,
        hours=hours,
        provider="AWS",
        db=db,
        current_user=current_user,
    )


@router.get("/dashboard-cards")
def dashboard_metric_cards(
    hours: int = 1,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    service_ids = [s.id for s in db.query(Service).filter(Service.org_id == current_user.org_id).all()]
    result = {}
    # Dashboard cards only need the latest datapoint, so we cap the payload to a few series per service.
    for sid in service_ids:
        try:
            series = get_service_metrics_series(
                service_id=sid,
                hours=hours,
                provider=None,
                db=db,
                current_user=current_user,
            )
        except Exception:
            series = []
        cards = []
        for s in series[:4]:
            latest = s["points"][-1]["value"] if s.get("points") else None
            cards.append(
                {
                    "key": s["key"],
                    "label": s["label"],
                    "latest": latest,
                    "unit": s.get("unit"),
                }
            )
        result[str(sid)] = cards
    return result
