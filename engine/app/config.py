import os
import base64
import hashlib

ENGINE_VERSION = "1.0.0"
EVALUATOR_VERSION = "hybrid-eval-1.0.0"


def _list(v: str | None) -> list[str]:
    return [s.strip().lower() for s in (v or "").split(",") if s.strip()]


IS_PROD = os.getenv("NODE_ENV") == "production" or os.getenv("ENV") == "production"
REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")
INTERNAL_SECRET = os.getenv("INTERNAL_API_SECRET", "dev-internal-secret-change-me")
_default_key = base64.b64encode(hashlib.sha256(b"dev-only-insecure-key").digest()).decode()
ENCRYPTION_KEY = os.getenv("ENCRYPTION_KEY", _default_key)
SSRF_ALLOW_HOSTS = _list(os.getenv("SSRF_ALLOW_HOSTS"))

# Optional LLM-as-a-judge (any OpenAI-compatible endpoint, e.g. OpenAI, Azure, Gemini's OpenAI endpoint, Groq).
JUDGE_BASE_URL = os.getenv("JUDGE_BASE_URL", "https://api.openai.com/v1")
JUDGE_API_KEY = os.getenv("JUDGE_API_KEY", "")
JUDGE_MODEL = os.getenv("JUDGE_MODEL", "gpt-4o-mini")
JUDGE_ENABLED = bool(JUDGE_API_KEY)

MAX_RESPONSE_BYTES = 256 * 1024
MAX_CONSECUTIVE_ERRORS = 5

if IS_PROD and INTERNAL_SECRET.startswith("dev-"):
    raise RuntimeError("INTERNAL_API_SECRET must be set in production")
