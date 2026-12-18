"""Add video_inspections and tracked_products tables for conveyor-belt video inspection.

Revision ID: 0006_video_inspection_tables
Revises: 0005_user_password_hash
Create Date: 2026-12-19 01:20:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0006_video_inspection_tables"
down_revision = "0005_user_password_hash"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "video_inspections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "factory_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("factories.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("products.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "batch_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("batches.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "uploaded_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("product_family", sa.String(length=64), nullable=False, server_default="electronic_pcbs"),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("storage_provider", sa.String(length=32), nullable=False, server_default="local"),
        sa.Column(
            "storage_bucket", sa.String(length=120), nullable=False, server_default="inspection-videos"
        ),
        sa.Column("storage_key", sa.String(length=500), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("fps", sa.Float(), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("total_frames", sa.Integer(), nullable=True),
        sa.Column("sampled_frames", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("frames_inspected", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="UPLOADED"),
        sa.Column("progress_percent", sa.Float(), nullable=False, server_default="0"),
        sa.Column("total_products_detected", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("passed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("manual_review_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tracking_failures_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "summary_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "report_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("reports.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "progress_percent >= 0 AND progress_percent <= 100",
            name="ck_video_inspections_progress_range",
        ),
    )
    op.create_index(
        "ix_video_inspections_factory_created",
        "video_inspections",
        ["factory_id", "created_at"],
    )
    op.create_index(
        "ix_video_inspections_factory_status",
        "video_inspections",
        ["factory_id", "status"],
    )

    op.create_table(
        "tracked_products",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "video_inspection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("video_inspections.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tracking_label", sa.String(length=64), nullable=False),
        sa.Column(
            "inspection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("inspections.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("first_timestamp_sec", sa.Float(), nullable=False, server_default="0"),
        sa.Column("last_timestamp_sec", sa.Float(), nullable=False, server_default="0"),
        sa.Column("best_frame_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("best_timestamp_sec", sa.Float(), nullable=False, server_default="0"),
        sa.Column("best_frame_sharpness", sa.Float(), nullable=True),
        sa.Column("bbox", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("product_family", sa.String(length=64), nullable=False),
        sa.Column("detection_confidence", sa.Float(), nullable=True),
        sa.Column("tracking_status", sa.String(length=32), nullable=False, server_default="tracked"),
        sa.Column("crop_storage_key", sa.String(length=500), nullable=True),
        sa.Column("annotated_storage_key", sa.String(length=500), nullable=True),
        sa.Column("heatmap_storage_key", sa.String(length=500), nullable=True),
        sa.Column("quality_score", sa.Float(), nullable=True),
        sa.Column("anomaly_score", sa.Float(), nullable=True),
        sa.Column("decision", sa.String(length=32), nullable=False, server_default="MANUAL_REVIEW"),
        sa.Column("severity", sa.String(length=16), nullable=True),
        sa.Column("explanation", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "scoring_breakdown",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "model_info",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "video_inspection_id",
            "tracking_label",
            name="uq_tracked_products_video_label",
        ),
    )
    op.create_index(
        "ix_tracked_products_video_id",
        "tracked_products",
        ["video_inspection_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_tracked_products_video_id", table_name="tracked_products")
    op.drop_table("tracked_products")
    op.drop_index("ix_video_inspections_factory_status", table_name="video_inspections")
    op.drop_index("ix_video_inspections_factory_created", table_name="video_inspections")
    op.drop_table("video_inspections")
