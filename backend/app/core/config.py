from functools import lru_cache
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PONOLIR_", env_file=".env", extra="ignore", env_ignore_empty=True)

    environment: Literal["development", "production"] = "development"
    database_url: str
    db_pool_size: int = 10
    db_max_overflow: int = 5
    redis_url: str | None = None
    secret_key: SecretStr
    allowed_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    storage: Literal["s3", "local"] = "s3"  # "local" keeps files in a folder, for development only
    local_media_dir: str = "media"
    s3_bucket: str = "ponolir-media"
    s3_region: str = "ap-south-1"
    s3_endpoint_url: str | None = None
    s3_access_key_id: str | None = None
    s3_secret_access_key: SecretStr | None = None
    media_base_url: str = "http://localhost:9000/ponolir-media"

    admin_session_hours: int = 12
    customer_session_days: int = 30
    otp_minutes: int = 5
    public_cache_seconds: int = 60

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @model_validator(mode="after")
    def _safe_for_production(self):
        if len(self.secret_key.get_secret_value()) < 32:
            raise ValueError("PONOLIR_SECRET_KEY must be at least 32 characters")
        if self.is_production:
            if not self.redis_url:
                raise ValueError("PONOLIR_REDIS_URL is required in production")
            if "change-me" in self.secret_key.get_secret_value():
                raise ValueError("Set a real PONOLIR_SECRET_KEY in production")
            if self.storage != "s3":
                raise ValueError("PONOLIR_STORAGE must be s3 in production")
            if any(not o.startswith("https://") for o in self.allowed_origins):
                raise ValueError("PONOLIR_ALLOWED_ORIGINS must use https in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
