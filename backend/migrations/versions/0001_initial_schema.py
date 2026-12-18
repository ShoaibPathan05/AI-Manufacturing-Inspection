"""Initial PostgreSQL schema for all 16 manufacturing inspection tables.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-18 14:35:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. factories
    op.create_table(
        "factories",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("settings", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_factories")),
    )

    # 2. users
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=50), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_users_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("factory_id", "email", name="uq_users_factory_email"),
    )
    op.create_index("ix_users_factory_id", "users", ["factory_id"], unique=False)

    # 3. products
    op.create_table(
        "products",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product_code", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("inspection_criteria", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "reference_profile_status",
            sa.Enum("not_ready", "building", "ready", "failed", name="referenceprofilestatus", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_products_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_products")),
        sa.UniqueConstraint("factory_id", "product_code", name="uq_products_factory_product_code"),
    )
    op.create_index("ix_products_factory_id", "products", ["factory_id"], unique=False)
    op.create_index("ix_products_product_code", "products", ["product_code"], unique=False)
    op.create_index(
        "uq_products_product_code_null_factory",
        "products",
        ["product_code"],
        unique=True,
        postgresql_where=sa.text("factory_id IS NULL"),
    )

    # 4. production_lines
    op.create_table(
        "production_lines",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["factory_id"],
            ["factories.id"],
            name=op.f("fk_production_lines_factory_id_factories"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_production_lines")),
        sa.UniqueConstraint("factory_id", "code", name="uq_production_lines_factory_code"),
    )
    op.create_index("ix_production_lines_factory_id", "production_lines", ["factory_id"], unique=False)

    # 5. machines
    op.create_table(
        "machines",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("production_line_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("machine_code", sa.String(length=64), nullable=False),
        sa.Column("machine_type", sa.String(length=100), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["production_line_id"],
            ["production_lines.id"],
            name=op.f("fk_machines_production_line_id_production_lines"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_machines")),
    )
    op.create_index("ix_machines_production_line_id", "machines", ["production_line_id"], unique=False)

    # 6. cameras
    op.create_table(
        "cameras",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("production_line_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("source_type", sa.String(length=50), nullable=False),
        sa.Column("config_secret_ref", sa.String(length=255), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["production_line_id"],
            ["production_lines.id"],
            name=op.f("fk_cameras_production_line_id_production_lines"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cameras")),
    )
    op.create_index("ix_cameras_production_line_id", "cameras", ["production_line_id"], unique=False)

    # 7. sensor_readings
    op.create_table(
        "sensor_readings",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("machine_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("metric_name", sa.String(length=100), nullable=False),
        sa.Column("numeric_value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(length=32), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["machine_id"], ["machines.id"], name=op.f("fk_sensor_readings_machine_id_machines"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sensor_readings")),
    )
    op.create_index(
        "ix_sensor_readings_machine_metric_time",
        "sensor_readings",
        ["machine_id", "metric_name", "recorded_at"],
        unique=False,
    )

    # 8. product_reference_images
    op.create_table(
        "product_reference_images",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("image_type", sa.String(length=32), nullable=False),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_reference_images_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name=op.f("fk_product_reference_images_uploaded_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_reference_images")),
    )
    op.create_index(
        "ix_product_reference_images_product_id", "product_reference_images", ["product_id"], unique=False
    )

    # 9. batches
    op.create_table(
        "batches",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("batch_code", sa.String(length=100), nullable=False),
        sa.Column("production_line_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("planned_quantity", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_batches_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_batches_product_id_products"), ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["production_line_id"],
            ["production_lines.id"],
            name=op.f("fk_batches_production_line_id_production_lines"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_batches")),
        sa.UniqueConstraint("factory_id", "batch_code", name="uq_batches_factory_batch_code"),
    )
    op.create_index("ix_batches_factory_id", "batches", ["factory_id"], unique=False)
    op.create_index("ix_batches_product_id", "batches", ["product_id"], unique=False)
    op.create_index("ix_batches_status", "batches", ["status"], unique=False)
    op.create_index(
        "uq_batches_batch_code_null_factory",
        "batches",
        ["batch_code"],
        unique=True,
        postgresql_where=sa.text("factory_id IS NULL"),
    )

    # 10. quality_rule_versions
    op.create_table(
        "quality_rule_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("version", sa.String(length=64), nullable=False),
        sa.Column("rules", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("active_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_quality_rule_versions_created_by_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["factory_id"],
            ["factories.id"],
            name=op.f("fk_quality_rule_versions_factory_id_factories"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_quality_rule_versions")),
        sa.UniqueConstraint("factory_id", "version", name="uq_quality_rule_versions_factory_version"),
    )
    op.create_index("ix_quality_rule_versions_factory_id", "quality_rule_versions", ["factory_id"], unique=False)

    # 11. inspections
    op.create_table(
        "inspections",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("serial_number", sa.String(length=150), nullable=True),
        sa.Column("barcode_value", sa.String(length=150), nullable=True),
        sa.Column("production_line_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("camera_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("image_storage_key", sa.String(length=512), nullable=False),
        sa.Column(
            "source",
            sa.Enum("upload", "webcam", "ip_camera", name="inspectionsource", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum("queued", "processing", "completed", "failed", name="inspectionstatus", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column(
            "decision",
            sa.Enum("PASS", "FAIL", "MANUAL_REVIEW", name="decision", native_enum=False, length=32),
            nullable=True,
        ),
        sa.Column("quality_score", sa.Float(), nullable=True),
        sa.Column("quality_rule_version", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("operator_note", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "quality_score IS NULL OR (quality_score >= 0.0 AND quality_score <= 100.0)",
            name=op.f("ck_inspections_quality_score_range"),
        ),
        sa.ForeignKeyConstraint(
            ["batch_id"], ["batches.id"], name=op.f("fk_inspections_batch_id_batches"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["camera_id"], ["cameras.id"], name=op.f("fk_inspections_camera_id_cameras"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_inspections_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_inspections_product_id_products"), ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["production_line_id"],
            ["production_lines.id"],
            name=op.f("fk_inspections_production_line_id_production_lines"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_inspections")),
    )
    op.create_index("ix_inspections_batch_id", "inspections", ["batch_id"], unique=False)
    op.create_index("ix_inspections_created_at", "inspections", ["created_at"], unique=False)
    op.create_index("ix_inspections_decision", "inspections", ["decision"], unique=False)
    op.create_index("ix_inspections_factory_id", "inspections", ["factory_id"], unique=False)
    op.create_index("ix_inspections_product_id", "inspections", ["product_id"], unique=False)
    op.create_index("ix_inspections_status", "inspections", ["status"], unique=False)

    # 12. defects
    op.create_table(
        "defects",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("defect_type", sa.String(length=128), nullable=False),
        sa.Column(
            "source",
            sa.Enum("known_model", "anomaly_model", "human_review", name="defectsource", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column(
            "severity",
            sa.Enum("low", "medium", "high", "critical", name="severity", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("anomaly_score", sa.Float(), nullable=True),
        sa.Column("bbox", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("affected_area_px", sa.Float(), nullable=True),
        sa.Column("affected_area_ratio", sa.Float(), nullable=True),
        sa.Column("affected_area_mm2", sa.Float(), nullable=True),
        sa.Column("evidence_storage_key", sa.String(length=512), nullable=True),
        sa.Column("heatmap_storage_key", sa.String(length=512), nullable=True),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)",
            name=op.f("ck_defects_confidence_range"),
        ),
        sa.ForeignKeyConstraint(
            ["inspection_id"], ["inspections.id"], name=op.f("fk_defects_inspection_id_inspections"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_defects")),
    )
    op.create_index("ix_defects_defect_type", "defects", ["defect_type"], unique=False)
    op.create_index("ix_defects_inspection_id", "defects", ["inspection_id"], unique=False)

    # 13. model_runs
    op.create_table(
        "model_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_name", sa.String(length=100), nullable=False),
        sa.Column("model_version", sa.String(length=100), nullable=False),
        sa.Column("inference_status", sa.String(length=50), nullable=False),
        sa.Column("parameters", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("warnings", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("duration_ms", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["inspection_id"],
            ["inspections.id"],
            name=op.f("fk_model_runs_inspection_id_inspections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_model_runs")),
    )
    op.create_index("ix_model_runs_inspection_id", "model_runs", ["inspection_id"], unique=False)

    # 14. inspection_reviews
    op.create_table(
        "inspection_reviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reviewer_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "action",
            sa.Enum(
                "confirm_defect",
                "false_positive",
                "correct_defect_type",
                "change_severity",
                "accept_with_reason",
                name="reviewaction",
                native_enum=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("corrected_defect_type", sa.String(length=128), nullable=True),
        sa.Column(
            "corrected_severity",
            sa.Enum("low", "medium", "high", "critical", name="severity", native_enum=False, length=32),
            nullable=True,
        ),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["inspection_id"],
            ["inspections.id"],
            name=op.f("fk_inspection_reviews_inspection_id_inspections"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_id"], ["users.id"], name=op.f("fk_inspection_reviews_reviewer_id_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_inspection_reviews")),
    )
    op.create_index("ix_inspection_reviews_inspection_id", "inspection_reviews", ["inspection_id"], unique=False)

    # 15. feedback_dataset_items
    op.create_table(
        "feedback_dataset_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("review_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("image_storage_key", sa.String(length=512), nullable=False),
        sa.Column(
            "label_status",
            sa.Enum("pending", "confirmed", "rejected", "corrected", name="reviewstate", native_enum=False, length=32),
            nullable=False,
        ),
        sa.Column("dataset_version", sa.String(length=64), nullable=True),
        sa.Column("included_in_training", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["review_id"],
            ["inspection_reviews.id"],
            name=op.f("fk_feedback_dataset_items_review_id_inspection_reviews"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_feedback_dataset_items")),
    )
    op.create_index("ix_feedback_dataset_items_review_id", "feedback_dataset_items", ["review_id"], unique=False)

    # 16. reports
    op.create_table(
        "reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("requested_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("filters", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_reports_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["requested_by"], ["users.id"], name=op.f("fk_reports_requested_by_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reports")),
    )
    op.create_index("ix_reports_factory_id", "reports", ["factory_id"], unique=False)
    op.create_index("ix_reports_status", "reports", ["status"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_reports_status", table_name="reports")
    op.drop_index("ix_reports_factory_id", table_name="reports")
    op.drop_table("reports")

    op.drop_index("ix_feedback_dataset_items_review_id", table_name="feedback_dataset_items")
    op.drop_table("feedback_dataset_items")

    op.drop_index("ix_inspection_reviews_inspection_id", table_name="inspection_reviews")
    op.drop_table("inspection_reviews")

    op.drop_index("ix_model_runs_inspection_id", table_name="model_runs")
    op.drop_table("model_runs")

    op.drop_index("ix_defects_inspection_id", table_name="defects")
    op.drop_index("ix_defects_defect_type", table_name="defects")
    op.drop_table("defects")

    op.drop_index("ix_inspections_status", table_name="inspections")
    op.drop_index("ix_inspections_product_id", table_name="inspections")
    op.drop_index("ix_inspections_factory_id", table_name="inspections")
    op.drop_index("ix_inspections_decision", table_name="inspections")
    op.drop_index("ix_inspections_created_at", table_name="inspections")
    op.drop_index("ix_inspections_batch_id", table_name="inspections")
    op.drop_table("inspections")

    op.drop_index("ix_quality_rule_versions_factory_id", table_name="quality_rule_versions")
    op.drop_table("quality_rule_versions")

    op.drop_index("uq_batches_batch_code_null_factory", table_name="batches")
    op.drop_index("ix_batches_status", table_name="batches")
    op.drop_index("ix_batches_product_id", table_name="batches")
    op.drop_index("ix_batches_factory_id", table_name="batches")
    op.drop_table("batches")

    op.drop_index("ix_product_reference_images_product_id", table_name="product_reference_images")
    op.drop_table("product_reference_images")

    op.drop_index("ix_sensor_readings_machine_metric_time", table_name="sensor_readings")
    op.drop_table("sensor_readings")

    op.drop_index("ix_cameras_production_line_id", table_name="cameras")
    op.drop_table("cameras")

    op.drop_index("ix_machines_production_line_id", table_name="machines")
    op.drop_table("machines")

    op.drop_index("ix_production_lines_factory_id", table_name="production_lines")
    op.drop_table("production_lines")

    op.drop_index("uq_products_product_code_null_factory", table_name="products")
    op.drop_index("ix_products_product_code", table_name="products")
    op.drop_index("ix_products_factory_id", table_name="products")
    op.drop_table("products")

    op.drop_index("ix_users_factory_id", table_name="users")
    op.drop_table("users")

    op.drop_table("factories")
