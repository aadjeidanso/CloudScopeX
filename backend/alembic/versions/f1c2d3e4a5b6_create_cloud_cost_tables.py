"""create cloud accounts, cost records, recommendations tables

Revision ID: f1c2d3e4a5b6
Revises: 8af7832f6d4f
Create Date: 2026-02-22 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f1c2d3e4a5b6"
down_revision: Union[str, None] = "8af7832f6d4f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "cloud_accounts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("org_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("account_name", sa.String(length=200), nullable=False),
        sa.Column("account_identifier", sa.String(length=200), nullable=False),
        sa.Column("config_json", sa.JSON(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_cloud_accounts_id"), "cloud_accounts", ["id"], unique=False)
    op.create_index(op.f("ix_cloud_accounts_org_id"), "cloud_accounts", ["org_id"], unique=False)

    op.create_table(
        "cost_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("org_id", sa.Integer(), nullable=False),
        sa.Column("cloud_account_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("service_name", sa.String(length=255), nullable=False),
        sa.Column("usage_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("amount_usd", sa.Numeric(precision=14, scale=4), nullable=False),
        sa.Column("currency", sa.String(length=10), nullable=False),
        sa.Column("raw_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["cloud_account_id"], ["cloud_accounts.id"]),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_cost_records_id"), "cost_records", ["id"], unique=False)
    op.create_index(op.f("ix_cost_records_org_id"), "cost_records", ["org_id"], unique=False)
    op.create_index(op.f("ix_cost_records_cloud_account_id"), "cost_records", ["cloud_account_id"], unique=False)
    op.create_index(op.f("ix_cost_records_usage_date"), "cost_records", ["usage_date"], unique=False)

    op.create_table(
        "recommendations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("org_id", sa.Integer(), nullable=False),
        sa.Column("cloud_account_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.String(length=1000), nullable=False),
        sa.Column("service_name", sa.String(length=255), nullable=True),
        sa.Column("estimated_monthly_savings_usd", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["cloud_account_id"], ["cloud_accounts.id"]),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_recommendations_id"), "recommendations", ["id"], unique=False)
    op.create_index(op.f("ix_recommendations_org_id"), "recommendations", ["org_id"], unique=False)
    op.create_index(op.f("ix_recommendations_cloud_account_id"), "recommendations", ["cloud_account_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_recommendations_cloud_account_id"), table_name="recommendations")
    op.drop_index(op.f("ix_recommendations_org_id"), table_name="recommendations")
    op.drop_index(op.f("ix_recommendations_id"), table_name="recommendations")
    op.drop_table("recommendations")

    op.drop_index(op.f("ix_cost_records_usage_date"), table_name="cost_records")
    op.drop_index(op.f("ix_cost_records_cloud_account_id"), table_name="cost_records")
    op.drop_index(op.f("ix_cost_records_org_id"), table_name="cost_records")
    op.drop_index(op.f("ix_cost_records_id"), table_name="cost_records")
    op.drop_table("cost_records")

    op.drop_index(op.f("ix_cloud_accounts_org_id"), table_name="cloud_accounts")
    op.drop_index(op.f("ix_cloud_accounts_id"), table_name="cloud_accounts")
    op.drop_table("cloud_accounts")
