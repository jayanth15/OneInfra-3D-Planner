from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "OneInfra 3D Planner API"
    database_url: str = f"sqlite:///{BACKEND_DIR / 'data' / 'oneinfra.db'}"

    # Admin auth credentials (override in backend/.env for real deployments)
    admin_email: str = "admin@oneinfra.local"
    admin_password: str = "admin123"
    session_secret: str = "change-me-in-backend-env-dev-secret-only"
    session_cookie_name: str = "oneinfra_session"
    session_ttl_seconds: int = 60 * 60 * 24 * 7  # 7 days
    cookie_secure: bool = False

    # Comma-separated list of allowed frontend origins
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Optional Pydantic AI / OpenRouter configuration
    ai_model: str = ""
    openrouter_api_key: str = ""
    openrouter_model: str = "deepseek/deepseek-v4.1-flash-1214"
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    google_api_key: str = ""
    gemini_api_key: str = ""

    # MCP server & public studio URL
    public_app_url: str = "http://localhost:3000"
    mcp_api_token: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def detected_ai_model(self) -> str | None:
        if self.ai_model.strip():
            return self.ai_model.strip()
        if self.openrouter_api_key.strip():
            model_id = self.openrouter_model.strip() or "deepseek/deepseek-v4.1-flash-1214"
            return model_id if model_id.startswith("openrouter:") else f"openrouter:{model_id}"
        if self.openai_api_key.strip():
            return "openai:gpt-4o-mini"
        if self.anthropic_api_key.strip():
            return "anthropic:claude-3-5-sonnet-latest"
        if self.google_api_key.strip() or self.gemini_api_key.strip():
            return "google-gla:gemini-2.0-flash"
        return None


settings = Settings()
