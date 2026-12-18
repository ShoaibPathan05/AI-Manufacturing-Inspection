"""Add contract alignment columns on inspections, inspection_reviews, and reports.

Revision ID: 0002_contract_alignment_columns
Revises: 0001_initial_schema
Create Date: 2026-12-18 18:45:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002_contract_alignment_columns"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "inspections",
        sa.Column(
            "review_state",
            sa.Enum(
                "pending",
                "confirmed",
                "rejected",
                "corrected",
                name="reviewstate",
                native_enum=False,
                length=32,
            ),
            nullable=False,
            server_default="pending",
        ),
    )
    op.add_column(
        "inspections",
        sa.Column("score_breakdown", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column("inspections", sa.Column("error_message", sa.Text(), nullable=True))
    op.create_index("ix_inspections_review_state", "inspections", ["review_state"], unique=False)

    op.add_column(
        "inspection_reviews",
        sa.Column("defect_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "inspection_reviews",
        sa.Column("previous_defect_type", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "inspection_reviews",
        sa.Column("previous_severity", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "inspection_reviews",
        sa.Column("previous_decision", sa.String(length=32), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_inspection_reviews_defect_id_defects"),
        "inspection_reviews",
        "defects",
        ["defect_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_inspection_reviews_defect_id", "inspection_reviews", ["defect_id"], unique=False)

    op.add_column(
        "reports",
        sa.Column("report_type", sa.String(length=32), nullable=False, server_default="summary"),
    )
    op.add_column(
        "reports",
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_reports_inspection_id_inspections"),
        "reports",
        "inspections",
        ["inspection_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_reports_inspection_id", "reports", ["inspection_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_reports_inspection_id", table_name="reports")
    op.drop_constraint(op.f("fk_reports_inspection_id_inspections"), "reports", type_="foreignkey")
    op.drop_column("reports", "inspection_id")
    op.drop_column("reports", "report_type")

    op.drop_index("ix_inspection_reviews_defect_id", table_name="inspection_reviews")
    op.drop_constraint(op.f("fk_inspection_reviews_defect_id_defects"), "inspection_reviews", type_="foreignkey")
    op.drop_column("inspection_reviews", "previous_decision")
    op.drop_column("inspection_reviews", "previous_severity")
    op.drop_column("inspection_reviews", "previous_defect_type")
    op.drop_column("inspection_reviews", "defect_id")

    op.drop_index("ix_inspections_review_state", table_name="inspections")
    op.drop_column("inspections", "error_message")
    op.drop_column("inspections", "score_breakdown")
    op.drop_column("inspections", "review_state")
