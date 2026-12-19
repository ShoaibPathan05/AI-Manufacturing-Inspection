"""Application configuration loaded safely from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ENV_FILE = BACKEND_ROOT / ".env"


class Settings(BaseSettings):
    """Validated runtime settings for the FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=str(DEFAULT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    APP_ENV: Literal["development", "test", "staging", "production"] = "development"
    APP_NAME: str = "AI Manufacturing Quality Inspection System"
    APP_VERSION: str = "0.1.0"
    API_V1_PREFIX: str = "/api/v1"
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    # Server & CORS
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = Field(default=8000, ge=1, le=65535)
    CORS_ORIGINS: list[str] | str = "http://localhost:5173,http://127.0.0.1:5173"

    # PostgreSQL Database (required, no SQLite fallback)
    DATABASE_URL: str = Field(..., min_length=1)
    TEST_DATABASE_URL: str | None = None
    DB_POOL_SIZE: int = Field(default=5, ge=1, le=100)
    DB_MAX_OVERFLOW: int = Field(default=10, ge=0, le=100)
    DB_POOL_TIMEOUT_SECONDS: int = Field(default=30, ge=1)
    DB_ECHO: bool = False

    # Security & Auth
    SECRET_KEY: str = Field(..., min_length=16)
    AUTH_MODE: Literal["demo", "supabase_jwt", "jwt"] = "demo"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, ge=1)

    # Storage
    STORAGE_BACKEND: Literal["local", "supabase"] = "local"
    LOCAL_STORAGE_DIR: Path = BACKEND_ROOT / "storage"
    SUPABASE_URL: str | None = None
    SUPABASE_SERVICE_ROLE_KEY: str | None = None
    SUPABASE_STORAGE_BUCKET: str = "inspection-media"
    SUPABASE_BUCKET_INSPECTION_IMAGES: str = "inspection-images"
    SUPABASE_BUCKET_REFERENCE_IMAGES: str = "reference-images"
    SUPABASE_BUCKET_INSPECTION_EVIDENCE: str = "inspection-evidence"
    SUPABASE_BUCKET_INSPECTION_REPORTS: str = "inspection-reports"
    SIGNED_URL_EXPIRE_SECONDS: int = Field(default=900, ge=60, le=86400)
    MAX_UPLOAD_SIZE_MB: int = Field(default=10, ge=1, le=250)
    ALLOWED_IMAGE_MIME_TYPES: list[str] | str = "image/jpeg,image/png,image/webp"

    # Optional one-time ML artifact transfer token (disabled when unset)
    ML_ARTIFACT_SYNC_TOKEN: str | None = None

    # AI/ML Integration (consumes Developer 1 ai-model/ artifacts; never fakes outputs)
    AI_MODEL_ROOT: Path = BACKEND_ROOT.parent / "ai-model"
    YOLO_MODEL_PATH: Path | None = BACKEND_ROOT.parent / "ai-model" / "weights" / "best.pt"
    YOLO_DEFAULT_CONFIDENCE_THRESHOLD: float = Field(default=0.25, ge=0.0, le=1.0)
    PATCHCORE_ARTIFACTS_DIR: Path | None = BACKEND_ROOT.parent / "ai-model" / "patchcore_artifacts"
    PATCHCORE_ANOMALY_THRESHOLD: float = Field(default=0.50, ge=0.0)
    MODEL_DEVICE: Literal["cpu", "cuda", "mps"] = "cpu"

    # Default Quality Decision Rules (seeded as quality_rule_versions v1; admin-configurable per factory)
    DEFAULT_QUALITY_RULE_VERSION: str = Field(default="v1", min_length=1, max_length=64)
    DEFAULT_PASS_SCORE_MIN: float = Field(default=90.0, ge=0.0, le=100.0)
    DEFAULT_MANUAL_REVIEW_SCORE_MIN: float = Field(default=70.0, ge=0.0, le=100.0)

    # Rate Limiting (consumed by BE-22 middleware/dependency)
    RATE_LIMIT_INSPECTIONS_PER_MINUTE: int = Field(default=30, ge=1, le=100000)
    RATE_LIMIT_REPORTS_PER_MINUTE: int = Field(default=10, ge=1, le=100000)

    # Optional AI Copilot (stretch scope; disabled by default; read-only allowlisted tools only)
    COPILOT_ENABLED: bool = False
    LLM_PROVIDER: str | None = None
    LLM_MODEL: str | None = None
    LLM_API_KEY: str | None = None

    # Default Factory Context (single-tenant hackathon convenience when nullable scoping is used)
    DEFAULT_FACTORY_NAME: str = "Default Demo Factory"

    @field_validator("API_V1_PREFIX")
    @classmethod
    def validate_api_prefix(cls, value: str) -> str:
        """Ensure API prefix starts with '/' and has no trailing slash."""
        cleaned = value.strip()
        if not cleaned.startswith("/"):
            raise ValueError("API_V1_PREFIX must start with '/'")
        return cleaned.rstrip("/") or "/api/v1"

    @field_validator("DATABASE_URL", "TEST_DATABASE_URL")
    @classmethod
    def validate_postgres_url(cls, value: str | None) -> str | None:
        """Reject SQLite URLs, normalize postgres://, and require a PostgreSQL scheme."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if cleaned.startswith("postgres://"):
            cleaned = "postgresql+psycopg2://" + cleaned[len("postgres://") :]
        if not cleaned.startswith(("postgresql://", "postgresql+psycopg2://")):
            raise ValueError(
                "DATABASE_URL must be a PostgreSQL connection string "
                "(postgresql:// or postgresql+psycopg2://). "
                "SQLite is not permitted."
            )
        return cleaned

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, value: str, info) -> str:
        """Reject default placeholder secrets outside local development and tests."""
        app_env = info.data.get("APP_ENV", "development")
        if app_env in {"staging", "production"} and "change-me" in value.lower():
            raise ValueError("SECRET_KEY must be replaced with a real secret in staging/production")
        return value

    @field_validator("CORS_ORIGINS", "ALLOWED_IMAGE_MIME_TYPES", mode="before")
    @classmethod
    def parse_csv_list(cls, value: list[str] | str) -> list[str]:
        """Parse comma-separated config strings into a normalized list."""
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return [item.strip() for item in value if item.strip()]

    @field_validator("ALLOWED_IMAGE_MIME_TYPES")
    @classmethod
    def normalize_allowed_mime_types(cls, value: list[str]) -> list[str]:
        """Lowercase allowed image MIME types and ensure at least one safe type is configured."""
        allowed_safe = {"image/jpeg", "image/png", "image/webp"}
        normalized: list[str] = []
        for item in value:
            mime = item.lower()
            if mime not in allowed_safe:
                raise ValueError(
                    f"Unsupported ALLOWED_IMAGE_MIME_TYPES entry '{item}'. "
                    "Allowed types: image/jpeg, image/png, image/webp."
                )
            if mime not in normalized:
                normalized.append(mime)
        if not normalized:
            raise ValueError("ALLOWED_IMAGE_MIME_TYPES must include at least one image MIME type.")
        return normalized

    @field_validator(
        "SUPABASE_STORAGE_BUCKET",
        "SUPABASE_BUCKET_INSPECTION_IMAGES",
        "SUPABASE_BUCKET_REFERENCE_IMAGES",
        "SUPABASE_BUCKET_INSPECTION_EVIDENCE",
        "SUPABASE_BUCKET_INSPECTION_REPORTS",
    )
    @classmethod
    def validate_storage_bucket(cls, value: str) -> str:
        """Ensure bucket name is non-empty and safe."""
        cleaned = value.strip()
        if not cleaned or "/" in cleaned or "\\" in cleaned or ".." in cleaned:
            raise ValueError("SUPABASE_STORAGE_BUCKET must be a simple non-empty bucket name.")
        return cleaned

    @property
    def supabase_bucket_names(self) -> tuple[str, ...]:
        """Return unique configured bucket names including legacy fallback and 4 purpose buckets."""
        ordered = [
            self.SUPABASE_BUCKET_INSPECTION_IMAGES,
            self.SUPABASE_BUCKET_REFERENCE_IMAGES,
            self.SUPABASE_BUCKET_INSPECTION_EVIDENCE,
            self.SUPABASE_BUCKET_INSPECTION_REPORTS,
            self.SUPABASE_STORAGE_BUCKET,
        ]
        unique: list[str] = []
        for item in ordered:
            if item and item not in unique:
                unique.append(item)
        return tuple(unique)

    @field_validator(
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "LLM_PROVIDER",
        "LLM_MODEL",
        "LLM_API_KEY",
        "ML_ARTIFACT_SYNC_TOKEN",
        mode="before",
    )
    @classmethod
    def empty_optional_string_to_none(cls, value: object) -> object:
        """Treat blank optional env values (e.g. ``KEY=``) as unset."""
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator(
        "LOCAL_STORAGE_DIR",
        "AI_MODEL_ROOT",
        "YOLO_MODEL_PATH",
        "PATCHCORE_ARTIFACTS_DIR",
        mode="before",
    )
    @classmethod
    def resolve_backend_relative_paths(cls, value: object) -> object:
        """Resolve relative storage/model paths against backend/ root, never the caller CWD."""
        if value is None:
            return None
        raw = str(value).strip()
        if not raw:
            return None
        path = Path(raw).expanduser()
        if not path.is_absolute():
            path = (BACKEND_ROOT / path).resolve()
        return path

    @model_validator(mode="after")
    def validate_quality_rule_thresholds(self) -> Settings:
        """Ensure demo default thresholds produce a non-empty MANUAL_REVIEW band."""
        if self.DEFAULT_MANUAL_REVIEW_SCORE_MIN >= self.DEFAULT_PASS_SCORE_MIN:
            raise ValueError(
                "DEFAULT_MANUAL_REVIEW_SCORE_MIN must be lower than DEFAULT_PASS_SCORE_MIN."
            )
        if self.COPILOT_ENABLED and not self.LLM_PROVIDER:
            raise ValueError("LLM_PROVIDER is required when COPILOT_ENABLED=true.")
        return self

    @model_validator(mode="after")
    def validate_supabase_storage_config(self) -> Settings:
        """Fail fast in staging/production if Supabase storage lacks credentials."""
        if self.STORAGE_BACKEND == "supabase" and self.APP_ENV in {"staging", "production"}:
            if not self.SUPABASE_URL or not self.SUPABASE_SERVICE_ROLE_KEY:
                raise ValueError(
                    "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when "
                    "STORAGE_BACKEND='supabase' in staging/production."
                )
        return self

    @property
    def cors_origins_list(self) -> list[str]:
        """Return configured CORS origins as a list of strings."""
        if isinstance(self.CORS_ORIGINS, str):
            return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        return list(self.CORS_ORIGINS)

    @property
    def allowed_image_mime_types_list(self) -> list[str]:
        """Return configured allowed image MIME types as lowercase strings."""
        if isinstance(self.ALLOWED_IMAGE_MIME_TYPES, str):
            return [
                item.strip().lower()
                for item in self.ALLOWED_IMAGE_MIME_TYPES.split(",")
                if item.strip()
            ]
        return [item.lower() for item in self.ALLOWED_IMAGE_MIME_TYPES]

    @property
    def max_upload_size_bytes(self) -> int:
        """Return maximum allowed upload size in bytes."""
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def effective_database_url(self) -> str:
        """Return TEST_DATABASE_URL when APP_ENV=='test' and it is set, otherwise DATABASE_URL."""
        if self.APP_ENV == "test" and self.TEST_DATABASE_URL:
            return self.TEST_DATABASE_URL
        return self.DATABASE_URL


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance loaded from environment."""
    return Settings()
