"""Dataset manifest, annotation validation, and data-leakage checks for YOLO and PatchCore."""

from ai_model.datasets.mask_converter import (
    DerivedYoloBox,
    MaskConversionPolicy,
    MaskConversionResult,
    mask_to_yolo_bboxes,
)
from ai_model.datasets.patchcore_validator import (
    PatchCoreDatasetManifest,
    PatchCoreDatasetReport,
    PatchCoreImageEntry,
    validate_patchcore_dataset,
)
from ai_model.datasets.prepare_approved import (
    PreparationSummary,
    prepare_btad_dataset,
    prepare_plastic_shampoo_bottle_dataset,
    prepare_visa_dataset,
    safe_extract_archive,
)
from ai_model.datasets.public_catalog import (
    FamilyDatasetCoverage,
    PublicDatasetRecord,
    build_six_family_coverage_report,
    load_public_datasets_catalog,
)
from ai_model.datasets.yolo_validator import (
    DatasetLicenseMetadata,
    YoloDatasetManifest,
    YoloValidationReport,
    compute_dhash_64,
    hamming_distance_64,
    validate_yolo_dataset,
)

__all__ = [
    "DatasetLicenseMetadata",
    "DerivedYoloBox",
    "FamilyDatasetCoverage",
    "MaskConversionPolicy",
    "MaskConversionResult",
    "PatchCoreDatasetManifest",
    "PatchCoreDatasetReport",
    "PatchCoreImageEntry",
    "PreparationSummary",
    "PublicDatasetRecord",
    "YoloDatasetManifest",
    "YoloValidationReport",
    "build_six_family_coverage_report",
    "compute_dhash_64",
    "hamming_distance_64",
    "load_public_datasets_catalog",
    "mask_to_yolo_bboxes",
    "prepare_btad_dataset",
    "prepare_plastic_shampoo_bottle_dataset",
    "prepare_visa_dataset",
    "safe_extract_archive",
    "validate_patchcore_dataset",
    "validate_yolo_dataset",
]
