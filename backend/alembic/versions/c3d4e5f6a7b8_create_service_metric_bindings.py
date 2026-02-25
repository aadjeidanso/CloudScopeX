"""create service metric bindings

Revision ID: c3d4e5f6a7b8
Revises: b1c2d3e4f5a6
Create Date: 2026-02-22 02:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, None] = "b1c2d3e4f5a6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "service_metric_bindings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("org_id", sa.Integer(), nullable=False),
        sa.Column("service_id", sa.Integer(), nullable=False),
        sa.Column("cloud_account_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("resource_type", sa.String(length=50), nullable=False),
        sa.Column("aws_region", sa.String(length=50), nullable=False),
        sa.Column("namespace", sa.String(length=100), nullable=False),
        sa.Column("dimension_name", sa.String(length=100), nullable=False),
        sa.Column("dimension_value", sa.String(length=255), nullable=False),
        sa.Column("period_seconds", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["cloud_account_id"], ["cloud_accounts.id"]),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"]),
        sa.ForeignKeyConstraint(["service_id"], ["services.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_service_metric_bindings_id"), "service_metric_bindings", ["id"], unique=False)
    op.create_index(op.f("ix_service_metric_bindings_org_id"), "service_metric_bindings", ["org_id"], unique=False)
    op.create_index(op.f("ix_service_metric_bindings_service_id"), "service_metric_bindings", ["service_id"], unique=False)
    op.create_index(
        op.f("ix_service_metric_bindings_cloud_account_id"),
        "service_metric_bindings",
        ["cloud_account_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_service_metric_bindings_cloud_account_id"), table_name="service_metric_bindings")
    op.drop_index(op.f("ix_service_metric_bindings_service_id"), table_name="service_metric_bindings")
    op.drop_index(op.f("ix_service_metric_bindings_org_id"), table_name="service_metric_bindings")
    op.drop_index(op.f("ix_service_metric_bindings_id"), table_name="service_metric_bindings")
    op.drop_table("service_metric_bindings")
