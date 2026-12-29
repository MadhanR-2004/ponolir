from functools import lru_cache
from typing import Literal

from pydantic import EmailStr, SecretStr, ValidationError, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PONOLIR_",
        env_file=".env",
        extra="ignore",
        env_ignore_empty=True,
        hide_input_in_errors=True,  # an error must not show passwords
    )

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

    email_provider: Literal["outlook", "smtp"] | None = None  # none: codes are only written in the log
    email_from: EmailStr | None = None
    email_from_name: str = "Ponolir"
    outlook_tenant_id: str | None = None
    outlook_client_id: str | None = None
    outlook_client_secret: SecretStr | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None

    admin_session_hours: int = 12
    customer_session_days: int = 30
    otp_minutes: int = 5
    public_cache_seconds: int = 60

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @model_validator(mode="after")
    def _email_is_complete(self):
        needed = {
            "outlook": ["email_from", "outlook_tenant_id", "outlook_client_id", "outlook_client_secret"],
            "smtp": ["email_from", "smtp_host"] + (["smtp_password"] if self.smtp_username else []),
        }.get(self.email_provider, [])
        if missing := [f"PONOLIR_{n.upper()}" for n in needed if not getattr(self, n)]:
            raise ValueError(f"PONOLIR_EMAIL_PROVIDER={self.email_provider} also needs {', '.join(missing)}")
        return self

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


def settings_problems(e: ValidationError) -> str:
    """The settings to fix, in words for the person who fills in .env."""
    return "Settings to fix in backend/.env:\n" + "\n".join(
        f"  PONOLIR_{str(x['loc'][0]).upper()}: {x['msg']}"
        if x["loc"]
        else f"  {x['msg'].removeprefix('Value error, ')}"
        for x in e.errors()
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
