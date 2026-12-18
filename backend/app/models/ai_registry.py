"""Model registry, model versions, dataset registry, and dataset provenance ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now

if TYPE_CHECKING:
    pass


class ModelRegistry(Base):
    """Registered model family (YOLO26s, PatchCore) with current deployment state."""

    __tablename__ = "model_registry"
    __table_args__ = (
        UniqueConstraint("model_id", name="uq_model_registry_model_id"),
        Index("ix_model_registry_model_id", "model_id"),
        Index("ix_model_registry_model_type", "model_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[str] = mapped_column(String(120), nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    model_type: Mapped[str] = mapped_column(String(40), nullable=False)
    framework: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    current_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="registered")
    details: Mapped[dict[str, Any]] = mapped_column("metadata", JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    versions: Mapped[list[ModelVersion]] = relationship(
        back_populates="model", cascade="all, delete-orphan"
    )


class ModelVersion(Base):
    """Versioned model artifact record synced from ai-model manifests."""

    __tablename__ = "model_versions"
    __table_args__ = (
        UniqueConstraint("model_registry_id", "version", name="uq_model_versions_registry_version"),
        Index("ix_model_versions_model_registry_id", "model_registry_id"),
        Index("ix_model_versions_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_registry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("model_registry.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    artifact_format: Mapped[str] = mapped_column(String(40), nullable=False)
    artifact_path: Mapped[str] = mapped_column(String(512), nullable=False)
    artifact_checksum: Mapped[str] = mapped_column(String(64), nullable=False)
    artifact_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    product_families: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    product_profiles: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    camera_views: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    input_width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    input_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    preprocessing_version: Mapped[str] = mapped_column(String(120), nullable=False)
    framework_version: Mapped[str] = mapped_column(String(120), nullable=False)
    defect_class_mapping: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    dataset_version: Mapped[str] = mapped_column(String(120), nullable=False)
    training_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    validation_metrics: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    calibrated_thresholds: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    model: Mapped[ModelRegistry] = relationship(back_populates="versions")


class DatasetRegistry(Base):
    """Centralized registry of approved/unapproved public dataset license records."""

    __tablename__ = "dataset_registry"
    __table_args__ = (
        UniqueConstraint("dataset_key", name="uq_dataset_registry_dataset_key"),
        Index("ix_dataset_registry_dataset_key", "dataset_key"),
        Index("ix_dataset_registry_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    dataset_key: Mapped[str] = mapped_column(String(80), nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    original_publisher: Mapped[str] = mapped_column(String(255), nullable=False)
    source_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    doi: Mapped[str | None] = mapped_column(String(120), nullable=True)
    dataset_version: Mapped[str | None] = mapped_column(String(120), nullable=True)
    product_families: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    annotation_type: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(48), nullable=False, default="registered")
    license_name: Mapped[str] = mapped_column(String(255), nullable=False)
    license_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    license_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    commercial_use_allowed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    download_approved_by_user: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    expected_checksum: Mapped[str | None] = mapped_column(String(128), nullable=True)
    expected_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    provenance_events: Mapped[list[DatasetProvenance]] = relationship(
        back_populates="dataset", cascade="all, delete-orphan"
    )


class DatasetProvenance(Base):
    """Immutable provenance event for a dataset (license, download, checksum, extraction)."""

    __tablename__ = "dataset_provenance"
    __table_args__ = (
        Index("ix_dataset_provenance_dataset_registry_id", "dataset_registry_id"),
        Index("ix_dataset_provenance_action", "action"),
        Index("ix_dataset_provenance_verified_at", "verified_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    dataset_registry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("dataset_registry.id", ondelete="CASCADE"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    source_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    archive_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    checksum_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    relative_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    dataset: Mapped[DatasetRegistry] = relationship(back_populates="provenance_events")


class StorageObject(Base):
    """Central storage metadata row for objects stored via local (or future) adapters."""

    __tablename__ = "storage_objects"
    __table_args__ = (
        UniqueConstraint("storage_key", name="uq_storage_objects_storage_key"),
        Index("ix_storage_objects_storage_key", "storage_key"),
        Index("ix_storage_objects_purpose", "purpose"),
        Index("ix_storage_objects_related_entity", "related_entity_type", "related_entity_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    storage_provider: Mapped[str] = mapped_column(String(32), nullable=False)
    storage_bucket: Mapped[str | None] = mapped_column(String(128), nullable=True)
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    purpose: Mapped[str] = mapped_column(String(64), nullable=False, default="artifact")
    content_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    related_entity_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    related_entity_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column("metadata", JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
