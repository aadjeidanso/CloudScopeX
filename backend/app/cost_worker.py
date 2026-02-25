import time

from fastapi import HTTPException

from app.cost_sync import sync_account_costs
from app.db import SessionLocal
from app.models import CloudAccount


SYNC_WINDOW_DAYS = 30
SYNC_EVERY_SECONDS = 60 * 60 * 6  # every 6 hours


def run_once():
    db = SessionLocal()
    try:
        # We sync every active account in one cycle so operators can reason about worker behavior
        # from a single log stream.
        accounts = db.query(CloudAccount).filter(CloudAccount.is_active.is_(True)).all()
        for account in accounts:
            try:
                result = sync_account_costs(
                    db=db,
                    org_id=account.org_id,
                    account=account,
                    days=SYNC_WINDOW_DAYS,
                )
                print(
                    f"[cost-worker] synced account={account.id} provider={account.provider} "
                    f"rows={result['inserted_cost_rows']} recs={result['recommendations_created']}"
                )
            except HTTPException as exc:
                # Provider/auth/config issues should not stop the rest of the accounts from syncing.
                print(f"[cost-worker] account={account.id} skipped: {exc.detail}")
            except Exception as exc:
                # Keep the worker alive; failures for one account are isolated to that account.
                print(f"[cost-worker] account={account.id} failed: {exc}")
    finally:
        db.close()


def main():
    while True:
        print("[cost-worker] sync cycle started")
        run_once()
        print("[cost-worker] sync cycle finished")
        # Cost APIs are delayed by nature, so a 6-hour cadence is a practical default for MVP.
        time.sleep(SYNC_EVERY_SECONDS)


if __name__ == "__main__":
    main()
