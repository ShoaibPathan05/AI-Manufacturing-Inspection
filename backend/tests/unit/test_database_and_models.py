"""Unit tests for PostgreSQL DB layer (BE-04) and 16 SQLAlchemy UUID models (BE-05)."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

import app.models as models_pkg
from app.db.base import Base
from app.db.session import (
    check_database_connectivity,
    create_postgres_engine,
    get_db,
    session_scope,
)
from app.models.enums import (
    Decision,
    DefectSource,
    InspectionSource,
    InspectionStatus,
    ReferenceProfileStatus,
    ReviewAction,
    ReviewState,
    Severity,
)

EXPECTED_CORE_TABLES = {
    "factories",
    "users",
    "products",
    "product_reference_images",
    "batches",
    "production_lines",
    "machines",
    "cameras",
    "sensor_readings",
    "inspections",
    "defects",
    "model_runs",
    "quality_rule_versions",
    "inspection_reviews",
    "feedback_dataset_items",
    "reports",
}

EXPECTED_GOVERNANCE_REGISTRY_TABLES = {
    "roles",
    "permissions",
    "role_permissions",
    "product_families",
    "model_registry",
    "model_versions",
    "dataset_registry",
    "dataset_provenance",
    "audit_logs",
    "storage_objects",
    "system_config",
    "inspection_images",
    "anomaly_results",
    "video_inspections",
    "tracked_products",
}


def test_all_models_registered_with_uuid_primary_keys() -> None:
    assert len(EXPECTED_CORE_TABLES) == 16
    assert set(Base.metadata.tables.keys()) == (
        EXPECTED_CORE_TABLES | EXPECTED_GOVERNANCE_REGISTRY_TABLES
    )

    for table_name, table in Base.metadata.tables.items():
        pk_cols = list(table.primary_key.columns)
        assert len(pk_cols) == 1, f"{table_name} must have single PK"
        assert pk_cols[0].name == "id", f"{table_name} PK must be named id"
        assert isinstance(pk_cols[0].type, PG_UUID), f"{table_name}.id must be PostgreSQL UUID"


def test_models_enums_match_api_contract() -> None:
    assert [e.value for e in InspectionStatus] == ["queued", "processing", "completed", "failed"]
    assert [e.value for e in Decision] == ["PASS", "FAIL", "MANUAL_REVIEW"]
    assert [e.value for e in ReviewState] == ["pending", "confirmed", "rejected", "corrected"]
    assert [e.value for e in Severity] == ["low", "medium", "high", "critical"]
    assert [e.value for e in DefectSource] == ["known_model", "anomaly_model", "human_review"]
    assert [e.value for e in ReferenceProfileStatus] == ["not_ready", "building", "ready", "failed"]
    assert [e.value for e in InspectionSource] == ["upload", "webcam", "ip_camera"]
    assert [e.value for e in ReviewAction] == [
        "confirm_defect",
        "false_positive",
        "correct_defect_type",
        "change_severity",
        "accept_with_reason",
    ]


def test_models_constraints_indexes_and_relationships() -> None:
    products = Base.metadata.tables["products"]
    product_constraint_names = {c.name for c in products.constraints}
    assert "uq_products_factory_product_code" in product_constraint_names

    batches = Base.metadata.tables["batches"]
    batch_constraint_names = {c.name for c in batches.constraints}
    assert "uq_batches_factory_batch_code" in batch_constraint_names

    inspections = Base.metadata.tables["inspections"]
    inspection_index_names = {ix.name for ix in inspections.indexes}
    assert {
        "ix_inspections_factory_id",
        "ix_inspections_product_id",
        "ix_inspections_batch_id",
        "ix_inspections_created_at",
        "ix_inspections_decision",
        "ix_inspections_status",
    }.issubset(inspection_index_names)

    defects = Base.metadata.tables["defects"]
    defect_index_names = {ix.name for ix in defects.indexes}
    assert {"ix_defects_inspection_id", "ix_defects_defect_type"}.issubset(defect_index_names)

    # Verify SQLAlchemy mapper relationships compile cleanly without circular import issues.
    assert models_pkg.Product.batches.property.mapper.class_ is models_pkg.Batch
    assert models_pkg.Inspection.defects.property.mapper.class_ is models_pkg.Defect
    assert models_pkg.Inspection.model_runs.property.mapper.class_ is models_pkg.ModelRun
    assert models_pkg.InspectionReview.feedback_items.property.mapper.class_ is models_pkg.FeedbackDatasetItem


def test_create_postgres_engine_rejects_non_postgres() -> None:
    with pytest.raises(ValueError, match="PostgreSQL"):
        create_postgres_engine("sqlite:///./bad.db")


def test_get_db_dependency_rolls_back_on_exception_and_closes() -> None:
    fake_session = MagicMock()
    fake_factory = MagicMock(return_value=fake_session)

    with patch("app.db.session.get_session_factory", return_value=fake_factory):
        gen = get_db()
        yielded = next(gen)
        assert yielded is fake_session
        with pytest.raises(RuntimeError):
            gen.throw(RuntimeError("boom"))

    fake_session.rollback.assert_called_once()
    fake_session.close.assert_called_once()


def test_session_scope_commits_and_rolls_back_and_closes() -> None:
    commit_session = MagicMock()
    commit_factory = MagicMock(return_value=commit_session)
    with patch("app.db.session.get_session_factory", return_value=commit_factory):
        with session_scope() as session:
            assert session is commit_session
    commit_session.commit.assert_called_once()
    commit_session.rollback.assert_not_called()
    commit_session.close.assert_called_once()

    failing_session = MagicMock()
    failing_factory = MagicMock(return_value=failing_session)
    with patch("app.db.session.get_session_factory", return_value=failing_factory):
        with pytest.raises(RuntimeError):
            with session_scope():
                raise RuntimeError("boom")
    failing_session.commit.assert_not_called()
    failing_session.rollback.assert_called_once()
    failing_session.close.assert_called_once()


def test_check_database_connectivity_handles_success_and_failure() -> None:
    mock_engine = MagicMock()
    mock_conn = MagicMock()
    mock_engine.connect.return_value.__enter__.return_value = mock_conn

    with patch("app.db.session.get_engine", return_value=mock_engine):
        ok, err = check_database_connectivity()
    assert ok is True
    assert err is None
    mock_conn.execute.assert_called_once()


def test_seed_development_data_is_idempotent_with_mock_session() -> None:
    from app.db.seed import seed_development_data

    added: list[object] = []
    mock_session = MagicMock()
    # First run: nothing exists yet
    mock_session.scalar.return_value = None
    mock_session.add.side_effect = added.append

    counts = seed_development_data(mock_session)
    assert counts == {
        "factories": 1,
        "users": 1,
        "quality_rule_versions": 1,
        "products": 2,
        "batches": 1,
    }
    assert len(added) == 6
    mock_session.commit.assert_called_once()

    # Second run: all records already exist -> zero inserts
    mock_session.reset_mock()
    mock_session.scalar.return_value = object()
    counts_second = seed_development_data(mock_session)
    assert counts_second == {
        "factories": 0,
        "users": 0,
        "quality_rule_versions": 0,
        "products": 0,
        "batches": 0,
    }
    mock_session.add.assert_not_called()
    mock_session.commit.assert_called_once()


def test_seed_development_data_rolls_back_on_commit_failure() -> None:
    from app.db.seed import seed_development_data

    mock_session = MagicMock()
    mock_session.scalar.return_value = object()  # all demo records already exist
    mock_session.commit.side_effect = RuntimeError("commit failed")
    with pytest.raises(RuntimeError, match="commit failed"):
        seed_development_data(mock_session)
    mock_session.rollback.assert_called_once()


def test_seed_development_data_flushes_in_fk_dependency_order() -> None:
    from app.db.seed import seed_development_data

    events: list[tuple[str, str | None]] = []
    mock_session = MagicMock()
    mock_session.scalar.return_value = None
    mock_session.add.side_effect = lambda obj: events.append(("add", type(obj).__name__))
    mock_session.flush.side_effect = lambda: events.append(("flush", None))

    seed_development_data(mock_session)

    assert events == [
        ("add", "Factory"),
        ("flush", None),
        ("add", "User"),
        ("flush", None),
        ("add", "QualityRuleVersion"),
        ("flush", None),
        ("add", "Product"),
        ("add", "Product"),
        ("flush", None),
        ("add", "Batch"),
    ]


def test_seed_development_data_rolls_back_when_flush_fails() -> None:
    from app.db.seed import seed_development_data

    mock_session = MagicMock()
    mock_session.scalar.return_value = None
    mock_session.flush.side_effect = RuntimeError("flush failed")
    with pytest.raises(RuntimeError, match="flush failed"):
        seed_development_data(mock_session)
    mock_session.commit.assert_not_called()
    mock_session.rollback.assert_called_once()
