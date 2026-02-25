from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import CostRecord, Recommendation, User
from app.schemas import CostRecordOut, CostSummaryItem, CostTrendPoint, RecommendationOut

router = APIRouter(prefix="/costs", tags=["Costs"])


def _start_for_days(days: int) -> datetime:
    # Route helpers share the same relative-window convention (last N days from "now").
    return datetime.now(timezone.utc) - timedelta(days=days)


@router.get("/records", response_model=list[CostRecordOut])
def list_cost_records(
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = _start_for_days(max(days, 1))
    return (
        db.query(CostRecord)
        .filter(CostRecord.org_id == current_user.org_id, CostRecord.usage_date >= start)
        .order_by(CostRecord.usage_date.desc(), CostRecord.id.desc())
        .all()
    )


@router.get("/summary", response_model=list[CostSummaryItem])
def cost_summary(
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = _start_for_days(max(days, 1))
    # Summary is grouped by provider/service for the "top cost drivers" cards in the UI.
    rows = (
        db.query(
            CostRecord.provider.label("provider"),
            CostRecord.service_name.label("service_name"),
            func.coalesce(func.sum(CostRecord.amount_usd), 0).label("total_usd"),
        )
        .filter(CostRecord.org_id == current_user.org_id, CostRecord.usage_date >= start)
        .group_by(CostRecord.provider, CostRecord.service_name)
        .order_by(func.sum(CostRecord.amount_usd).desc())
        .limit(50)
        .all()
    )
    return [
        {
            "provider": r.provider,
            "service_name": r.service_name,
            "total_usd": Decimal(str(r.total_usd)),
        }
        for r in rows
    ]


@router.get("/trend", response_model=list[CostTrendPoint])
def cost_trend(
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = _start_for_days(max(days, 1))
    # Trend is daily aggregate spend for lightweight charting and KPI deltas on the frontend.
    rows = (
        db.query(
            func.date_trunc("day", CostRecord.usage_date).label("day"),
            func.coalesce(func.sum(CostRecord.amount_usd), 0).label("total_usd"),
        )
        .filter(CostRecord.org_id == current_user.org_id, CostRecord.usage_date >= start)
        .group_by(func.date_trunc("day", CostRecord.usage_date))
        .order_by(func.date_trunc("day", CostRecord.usage_date).asc())
        .all()
    )
    return [{"date": r.day, "total_usd": Decimal(str(r.total_usd))} for r in rows]


@router.get("/recommendations", response_model=list[RecommendationOut])
def list_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Highest estimated savings first keeps the recommendations panel immediately actionable.
    return (
        db.query(Recommendation)
        .filter(Recommendation.org_id == current_user.org_id)
        .order_by(Recommendation.estimated_monthly_savings_usd.desc(), Recommendation.id.desc())
        .all()
    )
