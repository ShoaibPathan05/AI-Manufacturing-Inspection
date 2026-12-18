"""Add password_hash column to users for JWT-mode login.

Revision ID: 0005_user_password_hash
Revises: 0004_governance_registry
Create Date: 2026-12-19 11:30:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_user_password_hash"
down_revision = "0004_governance_registry"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("password_hash", sa.String(length=255), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "password_hash")
