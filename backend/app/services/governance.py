"""Governance services: RBAC catalog, audit logging, registry inspection, and honest readiness."""

from __future__ import annotations

import hashlib
import importlib.util
import logging
import threading
import uuid
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import CurrentContext
from app.integrations.ai_model.registry_bridge import (
    ensure_ai_model_importable,
    get_model_registry,
)
from app.models.ai_registry import (
    DatasetProvenance,
    DatasetRegistry,
    ModelRegistry,
    ModelVersion,
)
from app.models.factory import User
from app.models.governance import AuditLog, Permission, Role, RolePermission, SystemConfig
from app.models.product import Product, ProductReferenceImage

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# RBAC catalog
# ---------------------------------------------------------------------------

ROLE_DEFINITIONS: dict[str, tuple[str, str]] = {
    "admin": (
        "Administrator",
        "Full factory administration: users, config, audit trail, inspections, reports, and model status.",
    ),
    "supervisor": (
        "Supervisor",
        "Factory-scoped oversight, review of inspections, analytics, reports, and model status.",
    ),
    "operator": (
        "Operator",
        "Capture/upload inspections, view results, and generate inspection reports.",
    ),
    "inspector": (
        "Inspector",
        "Human-in-the-loop review of flagged inspections and read-only reporting.",
    ),
}

PERMISSION_DEFINITIONS: dict[str, tuple[str, str, str]] = {
    "users:read": ("users", "read", "List factory users"),
    "users:manage": ("users", "manage", "Create, update, activate/deactivate users and assign roles"),
    "audit:read": ("audit", "read", "Read factory audit trail"),
    "config:read": ("config", "read", "Read non-secret operational config"),
    "models:read": ("models", "read", "Read model health, registry, and readiness"),
    "datasets:read": ("datasets", "read", "Read approved dataset registry, licenses, and coverage"),
    "products:read": ("products", "read", "Read product profiles and reference images"),
    "products:manage": ("products", "manage", "Create/update products and reference profiles"),
    "batches:read": ("batches", "read", "Read production batches"),
    "batches:manage": ("batches", "manage", "Create/update production batches"),
    "inspections:read": ("inspections", "read", "Read inspections and results"),
    "inspections:create": ("inspections", "create", "Submit inspections"),
    "inspections:review": ("inspections", "review", "Approve/correct inspections in human review"),
    "reports:read": ("reports", "read", "Read generated reports"),
    "reports:create": ("reports", "create", "Request report generation"),
    "analytics:read": ("analytics", "read", "Read dashboards and analytics"),
    "settings:read": ("settings", "read", "Read quality rule settings"),
    "settings:manage": ("settings", "manage", "Update quality rule settings"),
}

ROLE_PERMISSIONS: dict[str, tuple[str, ...]] = {
    "admin": tuple(PERMISSION_DEFINITIONS.keys()),
    "supervisor": (
        "users:read",
        "audit:read",
        "config:read",
        "models:read",
        "datasets:read",
        "products:read",
        "products:manage",
        "batches:read",
        "batches:manage",
        "inspections:read",
        "inspections:review",
        "reports:read",
        "reports:create",
        "analytics:read",
        "settings:read",
    ),
    "operator": (
        "models:read",
        "datasets:read",
        "products:read",
        "batches:read",
        "inspections:read",
        "inspections:create",
        "reports:read",
        "reports:create",
        "analytics:read",
        "settings:read",
    ),
    "inspector": (
        "models:read",
        "datasets:read",
        "products:read",
        "batches:read",
        "inspections:read",
        "inspections:review",
        "reports:read",
        "analytics:read",
    ),
}


def ensure_rbac_seeded(db: Session) -> int:
    """Idempotently upsert role, permission, and role_permission rows; return inserted row count."""
    created = 0
    role_rows = {row.name: row for row in db.scalars(select(Role)).all()}
    for role_name, (display_name, description) in ROLE_DEFINITIONS.items():
        role = role_rows.get(role_name)
        if role is None:
            role = Role(
                name=role_name,
                display_name=display_name,
                description=description,
            )
            db.add(role)
            db.flush()
            role_rows[role_name] = role
            created += 1
        elif role.display_name != display_name or role.description != description:
            role.display_name = display_name
            role.description = description
            created += 1

    permission_rows = {row.code: row for row in db.scalars(select(Permission)).all()}
    for code, (resource, action, description) in PERMISSION_DEFINITIONS.items():
        perm = permission_rows.get(code)
        if perm is None:
            perm = Permission(
                code=code,
                resource=resource,
                action=action,
                description=description,
            )
            db.add(perm)
            db.flush()
            permission_rows[code] = perm
            created += 1

    existing_links = {
        (row.role_id, row.permission_id)
        for row in db.scalars(select(RolePermission)).all()
    }
    for role_name, permission_codes in ROLE_PERMISSIONS.items():
        role = role_rows[role_name]
        for code in permission_codes:
            perm = permission_rows[code]
            key = (role.id, perm.id)
            if key not in existing_links:
                db.add(RolePermission(role_id=role.id, permission_id=perm.id))
                existing_links.add(key)
                created += 1
    if created:
        db.flush()
    return created


def get_rbac_catalog(db: Session) -> list[dict[str, Any]]:
    """Return deterministic roles with their permission codes and descriptions."""
    ensure_rbac_seeded(db)
    db.flush()
    roles = {role.id: role for role in db.scalars(select(Role)).all()}
    perms = {perm.id: perm for perm in db.scalars(select(Permission)).all()}
    mapping: dict[uuid.UUID, list[str]] = {rid: [] for rid in roles}
    for link in db.scalars(select(RolePermission)).all():
        if link.role_id in roles and link.permission_id in perms:
            mapping[link.role_id].append(perms[link.permission_id].code)
    ordered: list[dict[str, Any]] = []
    for role_name in ROLE_DEFINITIONS:
        role = next((r for r in roles.values() if r.name == role_name), None)
        if role is None:
            continue
        ordered.append(
            {
                "role": role.name,
                "display_name": role.display_name,
                "description": role.description,
                "permissions": sorted(mapping.get(role.id, [])),
            }
        )
    return ordered


def get_role_permissions(db: Session, role_name: str) -> list[str]:
    """Return permission codes for a role from the seeded RBAC catalog."""
    catalog = {item["role"]: item["permissions"] for item in get_rbac_catalog(db)}
    return list(catalog.get(role_name.strip().lower(), []))


# ---------------------------------------------------------------------------
# Audit trail
# ---------------------------------------------------------------------------


def record_audit_log(
    db: Session,
    *,
    action: str,
    resource_type: str,
    ctx: CurrentContext | None = None,
    factory_id: uuid.UUID | None = None,
    actor_user_id: uuid.UUID | None = None,
    resource_id: str | None = None,
    request_id: str | None = None,
    outcome: str = "success",
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Stage an immutable audit row; caller controls transaction commit."""
    entry = AuditLog(
        factory_id=factory_id if factory_id is not None else (ctx.factory_id if ctx else None),
        actor_user_id=actor_user_id
        if actor_user_id is not None
        else (ctx.user_id if ctx else None),
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        request_id=request_id,
        ip_address=ip_address,
        outcome=outcome,
        details=details or {},
    )
    db.add(entry)
    return entry


def list_audit_logs(
    db: Session,
    *,
    factory_id: uuid.UUID,
    offset: int,
    limit: int,
    action: str | None = None,
    resource_type: str | None = None,
    outcome: str | None = None,
) -> tuple[list[AuditLog], int]:
    """List factory-scoped audit entries newest-first with optional filters."""
    conditions = [AuditLog.factory_id == factory_id]
    if action:
        conditions.append(AuditLog.action == action.strip())
    if resource_type:
        conditions.append(AuditLog.resource_type == resource_type.strip())
    if outcome:
        conditions.append(AuditLog.outcome == outcome.strip())
    total = int(db.scalar(select(func.count(AuditLog.id)).where(*conditions)) or 0)
    rows = db.scalars(
        select(AuditLog)
        .where(*conditions)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return list(rows), total


# ---------------------------------------------------------------------------
# File hashing and model inspection
# ---------------------------------------------------------------------------

_HASH_CACHE: dict[tuple[str, int, int], str] = {}
_HASH_LOCK = threading.Lock()


def clear_hash_cache() -> None:
    """Clear cached file digests (used by tests after artifact changes)."""
    with _HASH_LOCK:
        _HASH_CACHE.clear()


def file_sha256_cached(path: Path) -> str | None:
    """Compute SHA-256 for an existing file, cached by (path, size, mtime_ns)."""
    try:
        stat = path.stat()
    except OSError:
        return None
    if not path.is_file():
        return None
    key = (str(path.resolve()), stat.st_size, stat.st_mtime_ns)
    with _HASH_LOCK:
        cached = _HASH_CACHE.get(key)
    if cached is not None:
        return cached
    digest = hashlib.sha256()
    try:
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
    except OSError:
        return None
    value = digest.hexdigest()
    with _HASH_LOCK:
        _HASH_CACHE[key] = value
    return value


def _relative_to_ai_root(path: Path | None, ai_root: Path) -> str | None:
    if path is None:
        return None
    try:
        resolved = path.resolve()
        return resolved.relative_to(ai_root.resolve()).as_posix()
    except (OSError, ValueError):
        return Path(path).name


def _artifact_file_info(path: Path, ai_root: Path) -> dict[str, Any]:
    exists = path.is_file()
    size = None
    sha = None
    if exists:
        try:
            size = path.stat().st_size
        except OSError:
            exists = False
        sha = file_sha256_cached(path) if exists else None
    return {
        "artifact_file": _relative_to_ai_root(path, ai_root),
        "artifact_exists": exists,
        "artifact_size_bytes": size,
        "artifact_sha256": sha,
    }


def _has_module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def inspect_registered_versions(
    settings: Settings | None = None,
    *,
    model_id: str | None = None,
    model_type: str | None = None,
    status: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """Inspect registry manifests with real checksum verification and runtime availability."""
    cfg = settings or get_settings()
    ensure_ai_model_importable(cfg)
    ai_root = cfg.AI_MODEL_ROOT.resolve()
    registry = get_model_registry(cfg)
    error: str | None = None
    try:
        manifests = registry.list_manifests()
    except Exception as exc:  # pragma: no cover - defensive against malformed manifests
        logger.warning("Manifest registry load failed: %s", exc.__class__.__name__)
        return [], "manifest_registry_load_failed"

    ort_available = _has_module("onnxruntime")
    items: list[dict[str, Any]] = []
    for manifest in manifests:
        if model_id and manifest.model_id != model_id:
            continue
        if model_type and manifest.model_type != model_type:
            continue
        if status and manifest.status != status:
            continue
        artifact_path = registry.resolve_artifact_path(manifest)
        exists = artifact_path.is_file()
        actual_sha = file_sha256_cached(artifact_path) if exists else None
        checksum_verified = bool(actual_sha and actual_sha == manifest.artifact_checksum)
        size = None
        if exists:
            try:
                size = artifact_path.stat().st_size
            except OSError:
                size = None
        runtime_supported = True
        runtime_note: str | None = None
        if manifest.artifact_format == "onnx" and not ort_available:
            runtime_supported = False
            runtime_note = "onnxruntime_not_installed"
        elif manifest.artifact_format in {"patchcore_npz", "anomalib_onnx", "anomalib_torch"}:
            runtime_supported = _has_module("numpy") and _has_module("sklearn")
            if manifest.artifact_format == "anomalib_onnx" and not ort_available:
                runtime_supported = False
                runtime_note = "onnxruntime_not_installed"
        if not exists:
            verified_status = "artifact_missing"
        elif not checksum_verified:
            verified_status = "checksum_mismatch"
        elif not runtime_supported:
            verified_status = "runtime_unavailable"
        else:
            verified_status = manifest.status
        items.append(
            {
                "model_id": manifest.model_id,
                "model_version": manifest.model_version,
                "model_type": manifest.model_type,
                "artifact_format": manifest.artifact_format,
                "status": manifest.status,
                "verified_status": verified_status,
                "artifact_file": _relative_to_ai_root(artifact_path, ai_root),
                "artifact_exists": exists,
                "artifact_size_bytes": size,
                "checksum_verified": checksum_verified,
                "runtime_supported": runtime_supported,
                "runtime_note": runtime_note,
                "product_families": list(manifest.product_families),
                "product_profiles": list(manifest.product_profiles),
                "camera_views": list(manifest.camera_views),
                "input_width": manifest.input_dimensions.width,
                "input_height": manifest.input_dimensions.height,
                "framework_version": manifest.framework_version,
                "preprocessing_version": manifest.preprocessing_version,
                "defect_class_mapping": {
                    str(key): value for key, value in manifest.defect_class_mapping.items()
                },
                "dataset_version": manifest.dataset_version,
                "training_date": manifest.training_date.isoformat(),
                "validation_metrics": dict(manifest.validation_metrics),
                "calibrated_thresholds": dict(manifest.calibrated_thresholds),
                "previous_version": manifest.previous_version,
                "notes": manifest.notes,
                "is_approved_and_verified": bool(
                    manifest.status == "approved" and checksum_verified and runtime_supported
                ),
            }
        )
    items.sort(key=lambda item: (item["model_id"], item["model_version"]), reverse=False)
    return items, error


def inspect_model_health(settings: Settings | None = None) -> dict[str, Any]:
    """Build honest per-artifact health, verification, and defect-inspection readiness."""
    cfg = settings or get_settings()
    ensure_ai_model_importable(cfg)
    ai_root = cfg.AI_MODEL_ROOT.resolve()
    ort_available = _has_module("onnxruntime")

    yolo_pt = ai_root / "weights" / "pretrained" / "yolo26s.pt"
    yolo_onnx = ai_root / "weights" / "pretrained" / "yolo26s.onnx"
    configured_yolo = cfg.YOLO_MODEL_PATH
    wrn_onnx = ai_root / "patchcore_artifacts" / "backbones" / "wideresnet50_2_layer23.onnx"

    artifacts: list[dict[str, Any]] = []

    def _append_artifact(
        *,
        name: str,
        capability: str,
        role: str,
        path: Path,
        notes: str,
        runtime_available: bool = True,
        runtime_name: str | None = None,
        extra_files: list[Path] | None = None,
        defect_ready: bool = False,
    ) -> None:
        info = _artifact_file_info(path, ai_root)
        extra_ok = True
        extra_info: list[dict[str, Any]] = []
        for extra in extra_files or []:
            extra_entry = _artifact_file_info(extra, ai_root)
            extra_ok = extra_ok and bool(extra_entry["artifact_exists"])
            extra_info.append(extra_entry)
        present = bool(info["artifact_exists"] and extra_ok)
        if not present:
            status = "MODEL_UNAVAILABLE"
        elif runtime_name and not runtime_available:
            status = "RUNTIME_UNAVAILABLE"
        elif role == "pretrained_base":
            status = "AVAILABLE_PRETRAINED_ONLY"
        elif role == "configured_unverified":
            status = "ARTIFACT_UNVERIFIED"
        else:
            status = "AVAILABLE"
        artifacts.append(
            {
                "model_name": name,
                "capability": capability,
                "artifact_role": role,
                "status": status,
                "ready_for_defect_inspection": bool(present and runtime_available and defect_ready),
                "runtime_available": runtime_available,
                "runtime_name": runtime_name,
                "notes": notes,
                **info,
                "companion_files": extra_info,
            }
        )

    _append_artifact(
        name="YOLO26s (pretrained PyTorch checkpoint)",
        capability="general_object_detection",
        role="pretrained_base",
        path=yolo_pt,
        runtime_available=True,
        notes=(
            "General COCO 80-class checkpoint. Not fine-tuned on manufacturing defects and never "
            "relabeled as defect classes."
        ),
    )
    _append_artifact(
        name="YOLO26s (pretrained ONNX)",
        capability="general_object_detection",
        role="pretrained_base",
        path=yolo_onnx,
        runtime_available=ort_available,
        runtime_name="onnxruntime",
        notes=(
            "CPU ONNX export of the general COCO checkpoint for runtime smoke checks only; "
            "not a defect classifier."
        ),
    )
    if configured_yolo is not None:
        _append_artifact(
            name="Configured defect detector (YOLO_MODEL_PATH)",
            capability="known_defect_detection",
            role="configured_unverified",
            path=configured_yolo,
            runtime_available=ort_available if configured_yolo.suffix.lower() == ".onnx" else True,
            runtime_name="onnxruntime" if configured_yolo.suffix.lower() == ".onnx" else "ultralytics",
            notes=(
                "No approved model manifest verifies this artifact. Readiness requires a manifest "
                "with checksum verification and validation metrics."
            ),
        )
    _append_artifact(
        name="PatchCore feature extractor (WideResNet50-2 layer2+3 ONNX)",
        capability="unsupervised_anomaly_detection",
        role="feature_extractor",
        path=wrn_onnx,
        runtime_available=ort_available,
        runtime_name="onnxruntime",
        extra_files=[Path(str(wrn_onnx) + ".data")],
        notes=(
            "Frozen ImageNet backbone only. Defect anomaly scoring requires an approved, "
            "product/view-isolated coreset memory bank."
        ),
    )

    versions, registry_error = inspect_registered_versions(cfg)
    verified_approved = [
        item for item in versions if item["status"] == "approved" and item["checksum_verified"]
    ]
    approved_patchcore = [i for i in verified_approved if i["model_type"] == "patchcore_anomaly"]
    approved_yolo = [i for i in verified_approved if i["model_type"] == "yolo_known_defect"]
    yolo_ready = any(i["runtime_supported"] for i in approved_yolo)
    patchcore_ready = any(i["runtime_supported"] for i in approved_patchcore)

    if yolo_ready and patchcore_ready:
        overall = "ready"
    elif yolo_ready or patchcore_ready:
        overall = "partial"
    else:
        overall = "not_ready"

    artifacts.append(
        {
            "model_name": "PatchCore memory banks",
            "capability": "unsupervised_anomaly_detection",
            "artifact_role": "memory_bank",
            "status": "AVAILABLE" if approved_patchcore else "INSUFFICIENT_REFERENCE_DATA",
            "ready_for_defect_inspection": bool(approved_patchcore),
            "runtime_available": ort_available,
            "runtime_name": "onnxruntime",
            "notes": (
                f"{len(approved_patchcore)} approved and checksum-verified PatchCore memory bank(s) "
                "registered across product profiles."
                if approved_patchcore
                else "No approved PatchCore memory bank manifests are registered yet."
            ),
            "artifact_file": None,
            "artifact_exists": bool(approved_patchcore),
            "artifact_size_bytes": None,
            "artifact_sha256": None,
            "companion_files": [],
        }
    )

    return {
        "overall_status": overall,
        "device": cfg.MODEL_DEVICE,
        "onnxruntime_installed": ort_available,
        "yolo_defect_ready": yolo_ready,
        "patchcore_ready": patchcore_ready,
        "approved_yolo_models": [f"{v['model_id']}:{v['model_version']}" for v in approved_yolo],
        "approved_patchcore_models": [
            f"{v['model_id']}:{v['model_version']}" for v in approved_patchcore
        ],
        "registry_error": registry_error,
        "artifacts": artifacts,
    }


def health_readiness(settings: Settings | None = None) -> dict[str, str]:
    """Return strict health readiness (approved, verified artifacts only; never mere file existence)."""
    health = inspect_model_health(settings)
    yolo = "available" if health["yolo_defect_ready"] else "unavailable"
    patchcore = "available" if health["patchcore_ready"] else "unavailable"
    return {
        "status": health["overall_status"],
        "yolo": yolo,
        "patchcore": patchcore,
    }


def _product_family_for_category(category: str | None, alias_map: dict[str, str]) -> str | None:
    if not category:
        return None
    return alias_map.get(category.strip().lower())


def inspect_model_profiles(
    db: Session,
    settings: Settings | None = None,
    *,
    factory_id: uuid.UUID | None = None,
) -> list[dict[str, Any]]:
    """Per-family profile readiness combining configured model readiness and real reference data."""
    cfg = settings or get_settings()
    ensure_ai_model_importable(cfg)
    from ai_model.product_profiles import load_product_families

    from app.services import demo_catalog

    families_def = load_product_families(cfg.AI_MODEL_ROOT.resolve() / "configs" / "product_families.yaml")
    coverage = demo_catalog.list_product_family_coverages(cfg)
    cov_map = {item.family_id: item for item in coverage.families}

    alias_map: dict[str, str] = {}
    for family_id, family_def in families_def.items():
        alias_map[family_id.lower()] = family_id
        for alias in family_def.category_aliases:
            alias_map[alias.strip().lower()] = family_id

    product_stmt = select(Product)
    if factory_id is not None:
        product_stmt = product_stmt.where(Product.factory_id == factory_id)
    product_rows = db.scalars(product_stmt).all()
    ref_stmt = (
        select(ProductReferenceImage.product_id, func.count(ProductReferenceImage.id))
        .join(Product, Product.id == ProductReferenceImage.product_id)
    )
    if factory_id is not None:
        ref_stmt = ref_stmt.where(Product.factory_id == factory_id)
    ref_counts = dict(
        db.execute(ref_stmt.group_by(ProductReferenceImage.product_id)).all()
    )

    per_family_products: dict[str, list[Product]] = {fid: [] for fid in families_def}
    for product in product_rows:
        family = _product_family_for_category(product.category, alias_map)
        if family:
            per_family_products[family].append(product)

    versions, _ = inspect_registered_versions(cfg)
    approved = [
        v for v in versions if v["status"] == "approved" and v["checksum_verified"] and v["runtime_supported"]
    ]
    health = inspect_model_health(cfg)
    base_artifacts_available = any(
        a["artifact_exists"] for a in health["artifacts"] if a["artifact_role"] != "memory_bank"
    )

    results: list[dict[str, Any]] = []
    for family_id in families_def:
        cov = cov_map.get(family_id)
        family_products = per_family_products.get(family_id, [])
        ready_products = [
            p
            for p in family_products
            if getattr(p.reference_profile_status, "value", p.reference_profile_status) == "ready"
        ]
        ref_image_count = sum(int(ref_counts.get(p.id, 0)) for p in family_products)

        family_yolo = [
            v
            for v in approved
            if v["model_type"] == "yolo_known_defect"
            and (family_id in v["product_families"] or family_id in v["product_profiles"])
        ]
        family_patchcore = [
            v
            for v in approved
            if v["model_type"] == "patchcore_anomaly"
            and (family_id in v["product_families"] or family_id in v["product_profiles"])
        ]

        if family_yolo and family_patchcore:
            readiness_status = "READY"
        elif family_patchcore and cov and (
            cov.coverage_status == "PROXY_ONLY"
            or cov.patchcore_readiness.startswith("PROXY_ONLY")
        ):
            # Real verified proxy banks exist, but they are not target-SKU models.
            readiness_status = "PROXY_ONLY"
        elif family_patchcore or family_yolo:
            readiness_status = "LIMITED"
        elif ready_products:
            readiness_status = "LIMITED"
        elif not base_artifacts_available:
            readiness_status = "MODEL_UNAVAILABLE"
        else:
            readiness_status = "INSUFFICIENT_REFERENCE_DATA"

        limitations: list[str] = []
        if cov and cov.limitations:
            limitations.append(cov.limitations)
        if not family_products:
            limitations.append("No product profiles in the current factory map to this family.")
        elif not ready_products:
            limitations.append(
                "No product reference profile is marked READY in the current factory."
            )
        if not family_yolo:
            limitations.append("No approved verified YOLO known-defect manifest for this family.")
        if not family_patchcore:
            limitations.append("No approved verified PatchCore memory bank for this family.")

        results.append(
            {
                "family_id": family_id,
                "display_name": families_def[family_id].display_name,
                "readiness_status": readiness_status,
                "coverage_status": cov.coverage_status if cov else "UNKNOWN",
                "yolo_readiness": cov.yolo_readiness if cov else "unknown",
                "patchcore_readiness": cov.patchcore_readiness if cov else "unknown",
                "products_in_factory": len(family_products),
                "products_reference_ready": len(ready_products),
                "reference_images_in_factory": ref_image_count,
                "approved_yolo_models": [
                    f"{v['model_id']}:{v['model_version']}" for v in family_yolo
                ],
                "approved_patchcore_models": [
                    f"{v['model_id']}:{v['model_version']}" for v in family_patchcore
                ],
                "limitations": limitations,
            }
        )
    return results


# ---------------------------------------------------------------------------
# Dataset registry inspection
# ---------------------------------------------------------------------------

_APPROVED_ARCHIVE_NAMES: dict[str, str] = {
    "visa": "VisA_20220922.tar",
    "btad": "btad.zip",
    "plastic_shampoo_bottle": "plastic_shampoo_bottle.rar",
}

_LICENSE_FIELDS: tuple[str, ...] = (
    "display_name",
    "original_publisher",
    "download_url",
    "image_license",
    "annotation_license",
    "attribution_requirements",
    "commercial_restrictions",
    "redistribution_restrictions",
    "model_training_permission",
    "verified_date",
    "annotation_type",
)


def _archive_status(raw_dir: Path, dataset_key: str) -> dict[str, Any]:
    fname = _APPROVED_ARCHIVE_NAMES.get(dataset_key, "")
    if not fname:
        return {
            "archive_filename": None,
            "local_archive_status": "not_downloaded",
            "local_archive_bytes": None,
            "local_archive_path_relative": None,
            "archive_sha256": None,
        }
    final_path = raw_dir / fname
    partial_path = raw_dir / f"{fname}.download"
    if final_path.is_file():
        size = final_path.stat().st_size
        return {
            "archive_filename": fname,
            "local_archive_status": "available",
            "local_archive_bytes": size,
            "local_archive_path_relative": f"datasets/raw/{fname}",
            "archive_sha256": file_sha256_cached(final_path),
        }
    if partial_path.is_file():
        return {
            "archive_filename": fname,
            "local_archive_status": "download_in_progress",
            "local_archive_bytes": partial_path.stat().st_size,
            "local_archive_path_relative": f"datasets/raw/{fname}.download",
            "archive_sha256": None,
        }
    return {
        "archive_filename": fname,
        "local_archive_status": "not_downloaded",
        "local_archive_bytes": None,
        "local_archive_path_relative": None,
        "archive_sha256": None,
    }


def load_approved_datasets(settings: Settings | None = None) -> list[dict[str, Any]]:
    """Read approved public dataset registry YAML and attach real local availability evidence."""
    cfg = settings or get_settings()
    ai_root = cfg.AI_MODEL_ROOT.resolve()
    registry_path = ai_root / "configs" / "public_datasets_registry.yaml"
    raw_dir = ai_root / "datasets" / "raw"
    if not registry_path.is_file():
        return []
    data = yaml.safe_load(registry_path.read_text(encoding="utf-8")) or {}
    datasets = data.get("datasets", {}) or {}
    items: list[dict[str, Any]] = []
    for key, spec in datasets.items():
        if not isinstance(spec, dict):
            continue
        if not bool(spec.get("download_approved_by_user", False)):
            continue
        item: dict[str, Any] = {
            "dataset_key": str(key),
            "display_name": str(spec.get("display_name", key)),
            "original_publisher": str(spec.get("original_publisher", "")),
            "download_url": str(spec.get("download_url", "")),
            "license_verified": bool(spec.get("license_verified", False)),
            "commercial_use_allowed": bool(spec.get("commercial_use_allowed", False)),
            "download_approved_by_user": True,
            "product_families": list(spec.get("product_families", []) or []),
            "reference_normal_count": spec.get("reference_normal_count"),
            "reference_defect_count": spec.get("reference_defect_count"),
            "reference_total_count": spec.get("reference_total_count"),
            "subset_notes": spec.get("subset_notes"),
            "expected_sha256": spec.get("expected_sha256") or spec.get("sha256"),
            "expected_size_bytes": spec.get("expected_size_bytes"),
        }
        for field in _LICENSE_FIELDS:
            if field in ("display_name", "original_publisher", "download_url"):
                continue
            item[field] = str(spec.get(field, ""))
        item.update(_archive_status(raw_dir, str(key)))
        items.append(item)
    return items


def find_approved_dataset(
    settings: Settings, dataset_key: str
) -> dict[str, Any] | None:
    key = dataset_key.strip().lower()
    for item in load_approved_datasets(settings):
        if item["dataset_key"].strip().lower() == key:
            return item
    return None


def list_dataset_provenance(
    db: Session, settings: Settings | None = None
) -> dict[str, Any]:
    """Combine real local archive evidence with optional stored provenance registry rows."""
    cfg = settings or get_settings()
    approved = load_approved_datasets(cfg)
    stored_rows = db.execute(
        select(DatasetProvenance, DatasetRegistry)
        .join(DatasetRegistry, DatasetRegistry.id == DatasetProvenance.dataset_registry_id)
        .order_by(DatasetProvenance.verified_at.desc())
    ).all()
    stored_by_key: dict[str, list[dict[str, Any]]] = {}
    for provenance, registry in stored_rows:
        stored_by_key.setdefault(registry.dataset_key, []).append(
            {
                "action": provenance.action,
                "source_url": provenance.source_url,
                "archive_filename": provenance.archive_filename,
                "checksum_sha256": provenance.checksum_sha256,
                "file_size_bytes": provenance.file_size_bytes,
                "relative_path": provenance.relative_path,
                "verified_at": provenance.verified_at.isoformat(),
                "details": dict(provenance.details or {}),
            }
        )

    entries: list[dict[str, Any]] = []
    for item in approved:
        key = item["dataset_key"]
        archive_status = item["local_archive_status"]
        evidence = {
            "dataset_key": key,
            "download_url": item["download_url"],
            "local_archive_status": archive_status,
            "local_archive_bytes": item["local_archive_bytes"],
            "archive_sha256": item["archive_sha256"],
            "license_verified": item["license_verified"],
            "download_approved_by_user": item["download_approved_by_user"],
        }
        entries.append(
            {
                "dataset_key": key,
                "display_name": item["display_name"],
                "image_license": item["image_license"],
                "attribution_requirements": item["attribution_requirements"],
                "local_evidence": evidence,
                "stored_events": stored_by_key.get(key, []),
            }
        )
    return {"provenance": entries, "stored_event_count": len(stored_rows)}


# ---------------------------------------------------------------------------
# Registry synchronization (admin-triggered explicit writes)
# ---------------------------------------------------------------------------


def sync_model_registry(
    db: Session, settings: Settings | None = None
) -> dict[str, int]:
    """Mirror manifest registry entries into model_registry/model_versions tables."""
    cfg = settings or get_settings()
    ensure_ai_model_importable(cfg)
    registry = get_model_registry(cfg)
    versions, error = inspect_registered_versions(cfg)
    if error:
        raise ValueError(error)
    manifest_by_key = {
        (m.model_id, m.model_version): m for m in registry.list_manifests()
    }
    counts = {"models_created": 0, "models_updated": 0, "versions_created": 0, "versions_updated": 0}
    by_id: dict[str, ModelRegistry] = {
        row.model_id: row for row in db.scalars(select(ModelRegistry)).all()
    }
    for item in versions:
        manifest = manifest_by_key.get((item["model_id"], item["model_version"]))
        if manifest is None:
            continue
        model_row = by_id.get(manifest.model_id)
        if model_row is None:
            model_row = ModelRegistry(
                model_id=manifest.model_id,
                model_name=manifest.model_id,
                model_type=manifest.model_type,
                framework=manifest.framework_version,
                description=manifest.notes,
                current_version=manifest.model_version,
                status=manifest.status,
                details={"synced_from": "ai-model/manifests"},
            )
            db.add(model_row)
            db.flush()
            by_id[manifest.model_id] = model_row
            counts["models_created"] += 1
        else:
            if model_row.current_version != manifest.model_version:
                model_row.current_version = manifest.model_version
            model_row.status = manifest.status
            model_row.framework = manifest.framework_version
            counts["models_updated"] += 1

        version_row = db.scalar(
            select(ModelVersion).where(
                ModelVersion.model_registry_id == model_row.id,
                ModelVersion.version == manifest.model_version,
            )
        )
        artifact_path = registry.resolve_artifact_path(manifest)
        size = artifact_path.stat().st_size if artifact_path.is_file() else None
        common = {
            "artifact_format": manifest.artifact_format,
            "artifact_path": _relative_to_ai_root(artifact_path, cfg.AI_MODEL_ROOT.resolve()) or "",
            "artifact_checksum": manifest.artifact_checksum,
            "artifact_size_bytes": size,
            "product_families": list(manifest.product_families),
            "product_profiles": list(manifest.product_profiles),
            "camera_views": list(manifest.camera_views),
            "input_width": manifest.input_dimensions.width,
            "input_height": manifest.input_dimensions.height,
            "preprocessing_version": manifest.preprocessing_version,
            "framework_version": manifest.framework_version,
            "defect_class_mapping": {
                str(k): v for k, v in manifest.defect_class_mapping.items()
            },
            "dataset_version": manifest.dataset_version,
            "training_date": manifest.training_date,
            "validation_metrics": dict(manifest.validation_metrics),
            "calibrated_thresholds": dict(manifest.calibrated_thresholds),
            "status": manifest.status,
            "notes": manifest.notes,
        }
        if version_row is None:
            db.add(
                ModelVersion(
                    model_registry_id=model_row.id,
                    version=manifest.model_version,
                    **common,
                )
            )
            counts["versions_created"] += 1
        else:
            for key, value in common.items():
                setattr(version_row, key, value)
            counts["versions_updated"] += 1
    db.flush()
    return counts


def sync_dataset_registry(
    db: Session, settings: Settings | None = None
) -> dict[str, int]:
    """Mirror approved public dataset YAML entries into dataset_registry and provenance rows."""
    cfg = settings or get_settings()
    approved = load_approved_datasets(cfg)
    counts = {"datasets_created": 0, "datasets_updated": 0, "provenance_created": 0}
    rows = {row.dataset_key: row for row in db.scalars(select(DatasetRegistry)).all()}
    for item in approved:
        key = item["dataset_key"]
        row = rows.get(key)
        common = {
            "display_name": item["display_name"],
            "original_publisher": item["original_publisher"],
            "source_url": item["download_url"],
            "product_families": list(item["product_families"]),
            "annotation_type": item.get("annotation_type") or "unknown",
            "status": "approved",
            "license_name": item.get("image_license") or "unknown",
            "license_verified": bool(item["license_verified"]),
            "commercial_use_allowed": bool(item["commercial_use_allowed"]),
            "download_approved_by_user": True,
            "expected_checksum": item.get("expected_sha256"),
            "expected_size_bytes": item.get("expected_size_bytes"),
            "notes": item.get("subset_notes"),
        }
        if row is None:
            row = DatasetRegistry(dataset_key=key, **common)
            db.add(row)
            db.flush()
            rows[key] = row
            counts["datasets_created"] += 1
        else:
            for field, value in common.items():
                setattr(row, field, value)
            counts["datasets_updated"] += 1

        if item["local_archive_status"] in {"available", "download_in_progress"}:
            action = "archive_available" if item["local_archive_status"] == "available" else "download_in_progress"
            existing_event = db.scalar(
                select(DatasetProvenance).where(
                    DatasetProvenance.dataset_registry_id == row.id,
                    DatasetProvenance.action == action,
                    DatasetProvenance.file_size_bytes == item["local_archive_bytes"],
                )
            )
            if existing_event is None:
                db.add(
                    DatasetProvenance(
                        dataset_registry_id=row.id,
                        action=action,
                        source_url=item["download_url"],
                        archive_filename=item.get("archive_filename"),
                        checksum_sha256=item.get("archive_sha256"),
                        file_size_bytes=item["local_archive_bytes"],
                        relative_path=item.get("local_archive_path_relative"),
                        details={"observed_by": "sync_dataset_registry"},
                    )
                )
                counts["provenance_created"] += 1
    db.flush()
    return counts


def get_system_config_summary(db: Session, settings: Settings | None = None) -> dict[str, Any]:
    """Return non-secret effective settings plus stored system_config override rows."""
    cfg = settings or get_settings()
    overrides = db.scalars(select(SystemConfig).order_by(SystemConfig.config_key.asc())).all()
    return {
        "effective": {
            "app_env": cfg.APP_ENV,
            "app_version": cfg.APP_VERSION,
            "api_v1_prefix": cfg.API_V1_PREFIX,
            "auth_mode": cfg.AUTH_MODE,
            "storage_backend": cfg.STORAGE_BACKEND,
            "model_device": cfg.MODEL_DEVICE,
            "max_upload_size_mb": cfg.MAX_UPLOAD_SIZE_MB,
            "allowed_image_mime_types": cfg.allowed_image_mime_types_list,
            "signed_url_expire_seconds": cfg.SIGNED_URL_EXPIRE_SECONDS,
            "rate_limit_inspections_per_minute": cfg.RATE_LIMIT_INSPECTIONS_PER_MINUTE,
            "rate_limit_reports_per_minute": cfg.RATE_LIMIT_REPORTS_PER_MINUTE,
            "default_quality_rule_version": cfg.DEFAULT_QUALITY_RULE_VERSION,
            "default_pass_score_min": cfg.DEFAULT_PASS_SCORE_MIN,
            "default_manual_review_score_min": cfg.DEFAULT_MANUAL_REVIEW_SCORE_MIN,
            "copilot_enabled": cfg.COPILOT_ENABLED,
            "copilot_llm_configured": bool(cfg.COPILOT_ENABLED and cfg.LLM_PROVIDER and cfg.LLM_API_KEY),
            "supabase_storage_credentials_configured": bool(
                cfg.SUPABASE_URL and cfg.SUPABASE_SERVICE_ROLE_KEY
            ),
        },
        "overrides": [
            {
                "config_key": row.config_key,
                "value": dict(row.value or {}),
                "description": row.description,
                "updated_by": str(row.updated_by) if row.updated_by else None,
                "updated_at": row.updated_at.isoformat(),
            }
            for row in overrides
        ],
        "secrets_exposed": False,
    }


def count_factory_user_rows(db: Session, factory_id: uuid.UUID) -> int:
    return int(db.scalar(select(func.count(User.id)).where(User.factory_id == factory_id)) or 0)
