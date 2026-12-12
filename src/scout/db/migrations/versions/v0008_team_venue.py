"""Club home stadiums with coordinates and capacity, from Wikidata (map, ADR-0003).

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create ``team_venue``."""
    op.create_table(
        "team_venue",
        sa.Column("team_id", sa.Integer(), nullable=False),
        sa.Column("stadium", sa.String(150), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lon", sa.Float(), nullable=False),
        sa.Column("capacity", sa.Integer(), nullable=True),
        sa.Column("wikidata_venue_id", sa.String(20), nullable=False),
        sa.Column("source", sa.String(30), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["team_id"], ["dim_team.team_id"], name="fk_team_venue_team_id_dim_team"
        ),
        sa.PrimaryKeyConstraint("team_id", name="pk_team_venue"),
    )


def downgrade() -> None:
    """Drop ``team_venue``."""
    op.drop_table("team_venue")
