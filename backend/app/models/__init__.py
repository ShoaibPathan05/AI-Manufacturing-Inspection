"""Central registry exporting all SQLAlchemy ORM models for Alembic discovery."""

from app.models.ai_registry import (
    DatasetProvenance,
    DatasetRegistry,
    ModelRegistry,
    ModelVersion,
    StorageObject,
)
from app.models.batch import Batch
from app.models.enums import (
    Decision,
    DefectSource,
    InspectionSource,
    InspectionStatus,
    ReferenceProfileStatus,
    ReviewAction,
    ReviewState,
    Severity,
    VideoJobStatus,
)
from app.models.factory import Factory, User
from app.models.governance import (
    AuditLog,
    Permission,
    ProductFamily,
    Role,
    RolePermission,
    SystemConfig,
)
from app.models.inspection import Defect, Inspection, ModelRun
from app.models.line_machine import Camera, Machine, ProductionLine, SensorReading
from app.models.media import AnomalyResult, InspectionImage
from app.models.product import Product, ProductReferenceImage
from app.models.quality_rule import QualityRuleVersion
from app.models.report import Report
from app.models.review import FeedbackDatasetItem, InspectionReview
from app.models.video_inspection import TrackedProduct, VideoInspection

__all__ = [
    "AnomalyResult",
    "AuditLog",
    "Batch",
    "Camera",
    "DatasetProvenance",
    "DatasetRegistry",
    "Decision",
    "Defect",
    "DefectSource",
    "Factory",
    "FeedbackDatasetItem",
    "Inspection",
    "InspectionImage",
    "InspectionReview",
    "InspectionSource",
    "InspectionStatus",
    "Machine",
    "ModelRegistry",
    "ModelRun",
    "ModelVersion",
    "Permission",
    "Product",
    "ProductFamily",
    "ProductReferenceImage",
    "ProductionLine",
    "QualityRuleVersion",
    "ReferenceProfileStatus",
    "Report",
    "ReviewAction",
    "ReviewState",
    "Role",
    "RolePermission",
    "SensorReading",
    "Severity",
    "StorageObject",
    "SystemConfig",
    "TrackedProduct",
    "User",
    "VideoInspection",
    "VideoJobStatus",
]
