"""add service status and last_seen

Revision ID: 6d83ba0f5458
Revises: 2acefcd33a52
Create Date: (auto)

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "6d83ba0f5458"
down_revision: Union[str, None] = "2acefcd33a52"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "services",
        sa.Column("status", sa.String(length=20), nullable=False, server_default="unknown"),
    )
    op.add_column(
        "services",
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
    )
    # optional cleanup: remove default after existing rows get backfilled
    op.alter_column("services", "status", server_default=None)


def downgrade() -> None:
    op.drop_column("services", "last_seen_at")
    op.drop_column("services", "status")
