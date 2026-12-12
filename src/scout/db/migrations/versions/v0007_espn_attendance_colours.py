"""ESPN match attendance and club colours, parsed from scoreboards already downloaded.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add ``fact_team_match.attendance`` and ``dim_team.color``."""
    with op.batch_alter_table("fact_team_match") as batch:
        batch.add_column(sa.Column("attendance", sa.Integer(), nullable=True))
    with op.batch_alter_table("dim_team") as batch:
        batch.add_column(sa.Column("color", sa.String(7), nullable=True))


def downgrade() -> None:
    """Drop the two columns."""
    with op.batch_alter_table("dim_team") as batch:
        batch.drop_column("color")
    with op.batch_alter_table("fact_team_match") as batch:
        batch.drop_column("attendance")
