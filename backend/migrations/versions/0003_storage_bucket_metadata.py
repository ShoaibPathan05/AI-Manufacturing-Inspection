"""Add storage provider, bucket, and file metadata columns on media and report tables.

Revision ID: 0003_storage_bucket_metadata
Revises: 0002_contract_alignment_columns
Create Date: 2026-12-18 19:50:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003_storage_bucket_metadata"
down_revision = "0002_contract_alignment_columns"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "product_reference_images",
        sa.Column("storage_provider", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "product_reference_images",
        sa.Column("storage_bucket", sa.String(length=128), nullable=True),
    )

    op.add_column(
        "inspections",
        sa.Column("storage_provider", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "inspections",
        sa.Column("storage_bucket", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "inspections",
        sa.Column("image_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )

    op.add_column(
        "defects",
        sa.Column("artifact_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )

    op.add_column(
        "reports",
        sa.Column("storage_provider", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "reports",
        sa.Column("storage_bucket", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "reports",
        sa.Column("report_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("reports", "report_metadata")
    op.drop_column("reports", "storage_bucket")
    op.drop_column("reports", "storage_provider")

    op.drop_column("defects", "artifact_metadata")

    op.drop_column("inspections", "image_metadata")
    op.drop_column("inspections", "storage_bucket")
    op.drop_column("inspections", "storage_provider")

    op.drop_column("product_reference_images", "storage_bucket")
    op.drop_column("product_reference_images", "storage_provider")
