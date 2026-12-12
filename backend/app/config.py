from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    cors_origins: list[str] = ["http://localhost:5173"]
    cookie_secure: bool = False
    resend_api_key: str | None = None
    email_from_address: str | None = None
    app_base_url: str = "http://localhost:5173"
    email_token_expire_minutes: int = 30
    email_auth_enabled: bool = True

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("database_url")
    @classmethod
    def require_postgresql(cls, value: str) -> str:
        if not value.startswith(("postgresql", "postgres://")):
            raise ValueError("DATABASE_URL must point to PostgreSQL.")
        return value

    @field_validator("jwt_secret_key")
    @classmethod
    def require_strong_secret(cls, value: str) -> str:
        if len(value) < 32 or value == "replace_with_a_long_random_secret":
            raise ValueError("Set a unique JWT_SECRET_KEY of at least 32 characters.")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
