"""Multi-product model manifest schema, checksum verification, and rollback-safe registry."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from ai_model.product_profiles import ProductProfileContext

ModelType = Literal["yolo_known_defect", "patchcore_anomaly"]
ArtifactFormat = Literal[
    "onnx",
    "ultralytics_pt",
    "anomalib_torch",
    "anomalib_onnx",
    "patchcore_npz",
]
ManifestStatus = Literal["draft", "validated", "approved", "rolled_back", "deprecated"]

DEFAULT_MANIFESTS_DIR = Path(__file__).resolve().parents[2] / "manifests"


def compute_sha256(file_path: Path) -> str:
    """Compute SHA-256 hex checksum streaming in 1 MB chunks."""
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class InputDimensions(BaseModel):
    width: int = Field(gt=0)
    height: int = Field(gt=0)


class ModelManifest(BaseModel):
    """Strict versioned model artifact manifest per Section 6."""

    model_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    model_type: ModelType
    artifact_format: ArtifactFormat
    product_families: list[str] = Field(default_factory=list)
    product_profiles: list[str] = Field(default_factory=list)
    camera_views: list[str] = Field(default_factory=list)
    framework_version: str = Field(min_length=1)
    input_dimensions: InputDimensions
    preprocessing_version: str = Field(min_length=1)
    defect_class_mapping: dict[int | str, str] = Field(default_factory=dict)
    dataset_version: str = Field(min_length=1)
    training_date: datetime
    validation_metrics: dict[str, Any] = Field(default_factory=dict)
    calibrated_thresholds: dict[str, float] = Field(default_factory=dict)
    artifact_checksum: str = Field(min_length=64, max_length=64)
    artifact_path: str = Field(min_length=1)
    status: ManifestStatus = "draft"
    previous_version: str | None = None
    notes: str | None = None

    @field_validator("product_families", "product_profiles", "camera_views")
    @classmethod
    def normalize_identifiers(cls, values: list[str]) -> list[str]:
        return [v.strip().lower() for v in values if v and v.strip()]

    @field_validator("artifact_checksum")
    @classmethod
    def normalize_sha256(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if len(cleaned) != 64 or any(c not in "0123456789abcdef" for c in cleaned):
            raise ValueError("artifact_checksum must be a 64-character SHA-256 hex digest.")
        return cleaned


@dataclass(frozen=True, slots=True)
class ModelResolutionResult:
    """Explicit outcome of resolving a model for a product/view without silent fallbacks."""

    resolved: bool
    manifest: ModelManifest | None
    resolved_artifact_path: Path | None
    reason: str
    warnings: list[str]


class MultiProductModelRegistry:
    """Loads, verifies, resolves, approves, and rolls back multi-product model manifests."""

    def __init__(self, manifests_dir: Path | None = None) -> None:
        self._manifests_dir = (manifests_dir or DEFAULT_MANIFESTS_DIR).resolve()
        self._ai_root = self._manifests_dir.parent

    @property
    def manifests_dir(self) -> Path:
        return self._manifests_dir

    def _manifest_file_for(self, model_id: str, model_version: str) -> Path:
        safe_id = "".join(c if c.isalnum() or c in "-_." else "_" for c in model_id)
        safe_ver = "".join(c if c.isalnum() or c in "-_." else "_" for c in model_version)
        return self._manifests_dir / f"{safe_id}__{safe_ver}.json"

    def register_manifest(self, manifest: ModelManifest, *, overwrite: bool = False) -> Path:
        """Persist manifest cleanly without overwriting previously approved model artifacts."""
        self._manifests_dir.mkdir(parents=True, exist_ok=True)
        target = self._manifest_file_for(manifest.model_id, manifest.model_version)
        if target.exists() and not overwrite:
            existing = ModelManifest.model_validate_json(target.read_text(encoding="utf-8"))
            if existing.status == "approved":
                raise FileExistsError(
                    f"Refusing to overwrite approved manifest '{manifest.model_id}:{manifest.model_version}'."
                )
        target.write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
        return target

    def approve_manifest(self, model_id: str, model_version: str) -> ModelManifest:
        """Promote a validated manifest to approved status after verifying validation & checksum."""
        target = self._manifest_file_for(model_id, model_version)
        if not target.is_file():
            raise FileNotFoundError(f"Manifest not found: {target}")
        manifest = ModelManifest.model_validate_json(target.read_text(encoding="utf-8"))
        if not manifest.validation_metrics:
            raise ValueError("Cannot approve a model manifest without recorded validation_metrics.")
        artifact = self.resolve_artifact_path(manifest)
        if not artifact.is_file():
            raise FileNotFoundError(f"Artifact file missing for manifest: {artifact}")
        actual_sha = compute_sha256(artifact)
        if actual_sha != manifest.artifact_checksum:
            raise ValueError(
                f"Artifact SHA-256 mismatch for '{model_id}:{model_version}': "
                f"expected {manifest.artifact_checksum}, got {actual_sha}."
            )
        approved = manifest.model_copy(update={"status": "approved"})
        target.write_text(approved.model_dump_json(indent=2), encoding="utf-8")
        return approved

    def rollback_to_version(
        self,
        *,
        model_id: str,
        target_version: str,
        reason: str = "manual_rollback",
    ) -> ModelManifest:
        """Mark current approved versions for model_id as rolled_back and re-approve target_version."""
        manifests = self.list_manifests()
        target_found: ModelManifest | None = None
        for m in manifests:
            if m.model_id != model_id:
                continue
            path = self._manifest_file_for(m.model_id, m.model_version)
            if m.model_version == target_version:
                target_found = m.model_copy(update={"status": "approved", "notes": reason})
                path.write_text(target_found.model_dump_json(indent=2), encoding="utf-8")
            elif m.status == "approved":
                demoted = m.model_copy(update={"status": "rolled_back", "notes": reason})
                path.write_text(demoted.model_dump_json(indent=2), encoding="utf-8")
        if target_found is None:
            raise FileNotFoundError(f"Rollback target '{model_id}:{target_version}' not found.")
        return target_found

    def list_manifests(self) -> list[ModelManifest]:
        if not self._manifests_dir.is_dir():
            return []
        loaded: list[ModelManifest] = []
        for file_path in sorted(self._manifests_dir.glob("*.json")):
            if file_path.name == "registry_index.json" or file_path.name.endswith(".template.json"):
                continue
            raw = file_path.read_text(encoding="utf-8")
            parsed = json.loads(raw)
            if not isinstance(parsed, dict) or parsed.get("_template_only") is True:
                continue
            # The manifests directory also stores non-model JSON files such as
            # dataset_inventory.json; only load files carrying a manifest model_id.
            if "model_id" not in parsed or "model_type" not in parsed:
                continue
            loaded.append(ModelManifest.model_validate(parsed))
        return loaded

    def resolve_artifact_path(self, manifest: ModelManifest) -> Path:
        raw = Path(manifest.artifact_path)
        if raw.is_absolute():
            return raw
        return (self._ai_root / raw).resolve()

    def _is_compatible(
        self,
        manifest: ModelManifest,
        context: ProductProfileContext,
    ) -> tuple[bool, int, str]:
        """Return (compatible, specificity_score, reason).

        PatchCore never mixes unrelated product profiles; camera_view mismatch always rejects.
        """
        score = 0
        if manifest.model_type == "patchcore_anomaly":
            profile_candidates = {
                str(context.product_id).lower(),
                *( [context.product_profile] if context.product_profile else [] ),
                *( [context.product_code.lower()] if context.product_code else [] ),
            }
            if not manifest.product_profiles or not (profile_candidates & set(manifest.product_profiles)):
                return False, 0, "incompatible_product_profile"
            score += 100
        else:
            # YOLO may match explicit product_profile or compatible product_family.
            matched_profile = bool(
                context.product_profile and context.product_profile in manifest.product_profiles
            ) or (str(context.product_id).lower() in manifest.product_profiles)
            matched_family = bool(
                context.product_family and context.product_family in manifest.product_families
            )
            if not matched_profile and not matched_family:
                return False, 0, "incompatible_product_or_family"
            score += 100 if matched_profile else 50

        if manifest.camera_views:
            if context.camera_view is None:
                return False, 0, "missing_camera_view_for_view_specific_model"
            if context.camera_view not in manifest.camera_views:
                return False, 0, "incompatible_camera_view"
            score += 25

        return True, score, "compatible"

    def resolve_model(
        self,
        *,
        model_type: ModelType,
        product_context: ProductProfileContext,
        verify_checksum: bool = True,
        require_approved: bool = True,
    ) -> ModelResolutionResult:
        """Resolve highest-priority compatible manifest + verified artifact path."""
        manifests = [m for m in self.list_manifests() if m.model_type == model_type]
        if not manifests:
            return ModelResolutionResult(
                resolved=False,
                manifest=None,
                resolved_artifact_path=None,
                reason=f"no_manifests_registered_for_{model_type}",
                warnings=[f"No {model_type} manifests found in model registry."],
            )

        candidates: list[tuple[int, datetime, ModelManifest]] = []
        rejection_reasons: list[str] = []
        for manifest in manifests:
            if require_approved and manifest.status != "approved":
                rejection_reasons.append(f"{manifest.model_id}:{manifest.model_version}:status={manifest.status}")
                continue
            ok, spec_score, reason = self._is_compatible(manifest, product_context)
            if not ok:
                rejection_reasons.append(f"{manifest.model_id}:{manifest.model_version}:{reason}")
                continue
            candidates.append((spec_score, manifest.training_date, manifest))

        if not candidates:
            return ModelResolutionResult(
                resolved=False,
                manifest=None,
                resolved_artifact_path=None,
                reason="no_compatible_approved_model",
                warnings=[
                    f"No compatible approved {model_type} model for product "
                    f"'{product_context.product_profile}' (family='{product_context.product_family}', "
                    f"view='{product_context.camera_view}'): {'; '.join(rejection_reasons[:5])}"
                ],
            )

        candidates.sort(
            key=lambda item: (
                item[0],
                item[1],
                [int(p) if p.isdigit() else 0 for p in item[2].model_version.lstrip("vV").split(".")],
                item[2].model_version,
            ),
            reverse=True,
        )
        chosen = candidates[0][2]
        artifact_path = self.resolve_artifact_path(chosen)
        if not artifact_path.exists():
            return ModelResolutionResult(
                resolved=False,
                manifest=chosen,
                resolved_artifact_path=None,
                reason="artifact_file_missing",
                warnings=[
                    f"Artifact file missing for '{chosen.model_id}:{chosen.model_version}'."
                ],
            )

        if artifact_path.is_file() and verify_checksum:
            actual_sha = compute_sha256(artifact_path)
            if actual_sha != chosen.artifact_checksum:
                return ModelResolutionResult(
                    resolved=False,
                    manifest=chosen,
                    resolved_artifact_path=None,
                    reason="artifact_checksum_mismatch",
                    warnings=[
                        f"Checksum mismatch for '{chosen.model_id}:{chosen.model_version}' "
                        "(artifact failed integrity verification)."
                    ],
                )

        return ModelResolutionResult(
            resolved=True,
            manifest=chosen,
            resolved_artifact_path=artifact_path,
            reason="resolved",
            warnings=[],
        )


def export_sample_manifest_template(path: Path) -> None:
    """Write a documented reference manifest template without claiming real weights exist."""
    template = {
        "_template_only": True,
        "model_id": "yolo-metal-surface-baseline",
        "model_version": "0.1.0",
        "model_type": "yolo_known_defect",
        "artifact_format": "onnx",
        "product_families": ["metal_components"],
        "product_profiles": [],
        "camera_views": [],
        "framework_version": "ultralytics-8.3-onnxruntime-1.22",
        "input_dimensions": {"width": 640, "height": 640},
        "preprocessing_version": "exif-rgb-v1",
        "defect_class_mapping": {"0": "scratch", "1": "crack", "2": "dent", "3": "hole"},
        "dataset_version": "pending-verified-dataset",
        "training_date": "2026-12-18T00:00:00Z",
        "validation_metrics": {},
        "calibrated_thresholds": {"confidence_threshold": 0.25, "iou_threshold": 0.50},
        "artifact_checksum": "0" * 64,
        "artifact_path": "weights/metal_components/v0.1.0/best.onnx",
        "status": "draft",
        "notes": "TEMPLATE ONLY — populate only from real validated training run.",
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(template, indent=2), encoding="utf-8")
