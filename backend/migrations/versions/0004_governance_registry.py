"""Add governance, registry, audit, provenance, and media metadata entities.

Revision ID: 0004_governance_registry_entities
Revises: 0003_storage_bucket_metadata
Create Date: 2026-12-19 10:30:00+00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004_governance_registry"
down_revision = "0003_storage_bucket_metadata"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "roles",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=50), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_roles")),
        sa.UniqueConstraint("name", name="uq_roles_name"),
    )
    op.create_index("ix_roles_name", "roles", ["name"], unique=False)

    op.create_table(
        "permissions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("code", sa.String(length=120), nullable=False),
        sa.Column("resource", sa.String(length=80), nullable=False),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_permissions")),
        sa.UniqueConstraint("code", name="uq_permissions_code"),
    )
    op.create_index("ix_permissions_code", "permissions", ["code"], unique=False)

    op.create_table(
        "role_permissions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("permission_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["permission_id"],
            ["permissions.id"],
            name=op.f("fk_role_permissions_permission_id_permissions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["role_id"], ["roles.id"], name=op.f("fk_role_permissions_role_id_roles"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_role_permissions")),
        sa.UniqueConstraint(
            "role_id", "permission_id", name="uq_role_permissions_role_permission"
        ),
    )
    op.create_index("ix_role_permissions_role_id", "role_permissions", ["role_id"], unique=False)
    op.create_index(
        "ix_role_permissions_permission_id", "role_permissions", ["permission_id"], unique=False
    )

    op.create_table(
        "product_families",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("family_key", sa.String(length=64), nullable=False),
        sa.Column("display_name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "supported_inspection_methods",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "supported_image_formats", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column(
            "inspection_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("reference_dataset_status", sa.String(length=64), nullable=False),
        sa.Column("validation_status", sa.String(length=64), nullable=False),
        sa.Column("model_readiness_status", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_families")),
        sa.UniqueConstraint("family_key", name="uq_product_families_family_key"),
    )
    op.create_index("ix_product_families_family_key", "product_families", ["family_key"], unique=False)

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("action", sa.String(length=120), nullable=False),
        sa.Column("resource_type", sa.String(length=80), nullable=False),
        sa.Column("resource_id", sa.String(length=120), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("details", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["actor_user_id"], ["users.id"], name=op.f("fk_audit_logs_actor_user_id_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_audit_logs_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_logs")),
    )
    op.create_index("ix_audit_logs_factory_id", "audit_logs", ["factory_id"], unique=False)
    op.create_index("ix_audit_logs_actor_user_id", "audit_logs", ["actor_user_id"], unique=False)
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"], unique=False)
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"], unique=False)

    op.create_table(
        "system_config",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("config_key", sa.String(length=120), nullable=False),
        sa.Column("value", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["updated_by"], ["users.id"], name=op.f("fk_system_config_updated_by_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_system_config")),
        sa.UniqueConstraint("config_key", name="uq_system_config_config_key"),
    )
    op.create_index("ix_system_config_config_key", "system_config", ["config_key"], unique=False)

    op.create_table(
        "model_registry",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_id", sa.String(length=120), nullable=False),
        sa.Column("model_name", sa.String(length=120), nullable=False),
        sa.Column("model_type", sa.String(length=40), nullable=False),
        sa.Column("framework", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("current_version", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_model_registry")),
        sa.UniqueConstraint("model_id", name="uq_model_registry_model_id"),
    )
    op.create_index("ix_model_registry_model_id", "model_registry", ["model_id"], unique=False)
    op.create_index("ix_model_registry_model_type", "model_registry", ["model_type"], unique=False)

    op.create_table(
        "model_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_registry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.String(length=64), nullable=False),
        sa.Column("artifact_format", sa.String(length=40), nullable=False),
        sa.Column("artifact_path", sa.String(length=512), nullable=False),
        sa.Column("artifact_checksum", sa.String(length=64), nullable=False),
        sa.Column("artifact_size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("product_families", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("product_profiles", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("camera_views", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("input_width", sa.Integer(), nullable=True),
        sa.Column("input_height", sa.Integer(), nullable=True),
        sa.Column("preprocessing_version", sa.String(length=120), nullable=False),
        sa.Column("framework_version", sa.String(length=120), nullable=False),
        sa.Column("defect_class_mapping", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("dataset_version", sa.String(length=120), nullable=False),
        sa.Column("training_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("validation_metrics", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("calibrated_thresholds", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["model_registry_id"],
            ["model_registry.id"],
            name=op.f("fk_model_versions_model_registry_id_model_registry"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_model_versions")),
        sa.UniqueConstraint("model_registry_id", "version", name="uq_model_versions_registry_version"),
    )
    op.create_index(
        "ix_model_versions_model_registry_id", "model_versions", ["model_registry_id"], unique=False
    )
    op.create_index("ix_model_versions_status", "model_versions", ["status"], unique=False)

    op.create_table(
        "dataset_registry",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dataset_key", sa.String(length=80), nullable=False),
        sa.Column("display_name", sa.String(length=200), nullable=False),
        sa.Column("original_publisher", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.String(length=1024), nullable=False),
        sa.Column("doi", sa.String(length=120), nullable=True),
        sa.Column("dataset_version", sa.String(length=120), nullable=True),
        sa.Column("product_families", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("annotation_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=48), nullable=False),
        sa.Column("license_name", sa.String(length=255), nullable=False),
        sa.Column("license_url", sa.String(length=1024), nullable=True),
        sa.Column("license_verified", sa.Boolean(), nullable=False),
        sa.Column("commercial_use_allowed", sa.Boolean(), nullable=False),
        sa.Column("download_approved_by_user", sa.Boolean(), nullable=False),
        sa.Column("expected_checksum", sa.String(length=128), nullable=True),
        sa.Column("expected_size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dataset_registry")),
        sa.UniqueConstraint("dataset_key", name="uq_dataset_registry_dataset_key"),
    )
    op.create_index("ix_dataset_registry_dataset_key", "dataset_registry", ["dataset_key"], unique=False)
    op.create_index("ix_dataset_registry_status", "dataset_registry", ["status"], unique=False)

    op.create_table(
        "dataset_provenance",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dataset_registry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("source_url", sa.String(length=1024), nullable=True),
        sa.Column("archive_filename", sa.String(length=255), nullable=True),
        sa.Column("checksum_sha256", sa.String(length=64), nullable=True),
        sa.Column("file_size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("relative_path", sa.String(length=512), nullable=True),
        sa.Column("details", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["dataset_registry_id"],
            ["dataset_registry.id"],
            name=op.f("fk_dataset_provenance_dataset_registry_id_dataset_registry"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dataset_provenance")),
    )
    op.create_index(
        "ix_dataset_provenance_dataset_registry_id",
        "dataset_provenance",
        ["dataset_registry_id"],
        unique=False,
    )
    op.create_index("ix_dataset_provenance_action", "dataset_provenance", ["action"], unique=False)
    op.create_index(
        "ix_dataset_provenance_verified_at", "dataset_provenance", ["verified_at"], unique=False
    )

    op.create_table(
        "storage_objects",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("storage_provider", sa.String(length=32), nullable=False),
        sa.Column("storage_bucket", sa.String(length=128), nullable=True),
        sa.Column("object_key", sa.String(length=512), nullable=False),
        sa.Column("purpose", sa.String(length=64), nullable=False),
        sa.Column("content_type", sa.String(length=128), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column("factory_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("related_entity_type", sa.String(length=64), nullable=True),
        sa.Column("related_entity_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["factory_id"], ["factories.id"], name=op.f("fk_storage_objects_factory_id_factories"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_storage_objects")),
        sa.UniqueConstraint("storage_key", name="uq_storage_objects_storage_key"),
    )
    op.create_index("ix_storage_objects_storage_key", "storage_objects", ["storage_key"], unique=False)
    op.create_index("ix_storage_objects_purpose", "storage_objects", ["purpose"], unique=False)
    op.create_index(
        "ix_storage_objects_related_entity",
        "storage_objects",
        ["related_entity_type", "related_entity_id"],
        unique=False,
    )

    op.create_table(
        "inspection_images",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("image_role", sa.String(length=32), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("storage_provider", sa.String(length=32), nullable=True),
        sa.Column("storage_bucket", sa.String(length=128), nullable=True),
        sa.Column("content_type", sa.String(length=128), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "image_role IN ('original', 'annotated', 'heatmap', 'evidence', 'report')",
            name=op.f("ck_inspection_images_image_role_allowed"),
        ),
        sa.CheckConstraint(
            "size_bytes IS NULL OR size_bytes >= 0",
            name=op.f("ck_inspection_images_image_size_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["inspection_id"],
            ["inspections.id"],
            name=op.f("fk_inspection_images_inspection_id_inspections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_inspection_images")),
        sa.UniqueConstraint(
            "inspection_id", "image_role", "storage_key", name="uq_inspection_images_role_key"
        ),
    )
    op.create_index(
        "ix_inspection_images_inspection_id", "inspection_images", ["inspection_id"], unique=False
    )
    op.create_index(
        "ix_inspection_images_image_role", "inspection_images", ["image_role"], unique=False
    )

    op.create_table(
        "anomaly_results",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inspection_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("defect_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("model_name", sa.String(length=100), nullable=False),
        sa.Column("model_version", sa.String(length=100), nullable=False),
        sa.Column("inference_status", sa.String(length=50), nullable=False),
        sa.Column("anomaly_score", sa.Float(), nullable=True),
        sa.Column("anomaly_threshold", sa.Float(), nullable=True),
        sa.Column("is_anomalous", sa.Boolean(), nullable=False),
        sa.Column("bbox", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("affected_area_px", sa.Float(), nullable=True),
        sa.Column("heatmap_storage_key", sa.String(length=512), nullable=True),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "anomaly_score IS NULL OR (anomaly_score >= 0.0 AND anomaly_score <= 1.0)",
            name=op.f("ck_anomaly_results_anomaly_score_range"),
        ),
        sa.CheckConstraint(
            "anomaly_threshold IS NULL OR anomaly_threshold >= 0.0",
            name=op.f("ck_anomaly_results_anomaly_threshold_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["defect_id"], ["defects.id"], name=op.f("fk_anomaly_results_defect_id_defects"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["inspection_id"],
            ["inspections.id"],
            name=op.f("fk_anomaly_results_inspection_id_inspections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_anomaly_results")),
    )
    op.create_index("ix_anomaly_results_inspection_id", "anomaly_results", ["inspection_id"], unique=False)
    op.create_index("ix_anomaly_results_defect_id", "anomaly_results", ["defect_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_anomaly_results_defect_id", table_name="anomaly_results")
    op.drop_index("ix_anomaly_results_inspection_id", table_name="anomaly_results")
    op.drop_table("anomaly_results")

    op.drop_index("ix_inspection_images_image_role", table_name="inspection_images")
    op.drop_index("ix_inspection_images_inspection_id", table_name="inspection_images")
    op.drop_table("inspection_images")

    op.drop_index("ix_storage_objects_related_entity", table_name="storage_objects")
    op.drop_index("ix_storage_objects_purpose", table_name="storage_objects")
    op.drop_index("ix_storage_objects_storage_key", table_name="storage_objects")
    op.drop_table("storage_objects")

    op.drop_index("ix_dataset_provenance_verified_at", table_name="dataset_provenance")
    op.drop_index("ix_dataset_provenance_action", table_name="dataset_provenance")
    op.drop_index("ix_dataset_provenance_dataset_registry_id", table_name="dataset_provenance")
    op.drop_table("dataset_provenance")

    op.drop_index("ix_dataset_registry_status", table_name="dataset_registry")
    op.drop_index("ix_dataset_registry_dataset_key", table_name="dataset_registry")
    op.drop_table("dataset_registry")

    op.drop_index("ix_model_versions_status", table_name="model_versions")
    op.drop_index("ix_model_versions_model_registry_id", table_name="model_versions")
    op.drop_table("model_versions")

    op.drop_index("ix_model_registry_model_type", table_name="model_registry")
    op.drop_index("ix_model_registry_model_id", table_name="model_registry")
    op.drop_table("model_registry")

    op.drop_index("ix_system_config_config_key", table_name="system_config")
    op.drop_table("system_config")

    op.drop_index("ix_audit_logs_created_at", table_name="audit_logs")
    op.drop_index("ix_audit_logs_action", table_name="audit_logs")
    op.drop_index("ix_audit_logs_actor_user_id", table_name="audit_logs")
    op.drop_index("ix_audit_logs_factory_id", table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("ix_product_families_family_key", table_name="product_families")
    op.drop_table("product_families")

    op.drop_index("ix_role_permissions_permission_id", table_name="role_permissions")
    op.drop_index("ix_role_permissions_role_id", table_name="role_permissions")
    op.drop_table("role_permissions")

    op.drop_index("ix_permissions_code", table_name="permissions")
    op.drop_table("permissions")

    op.drop_index("ix_roles_name", table_name="roles")
    op.drop_table("roles")
