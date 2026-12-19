"""SecureLLM security engine API (internal). Only the backend calls this service."""
import hmac
from typing import Any

import redis
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import config
from .adapters import TargetError, make_adapter
from .celery_app import celery
from .modules import MODULES
from .runner import connection_test
from .security import SSRFError, assert_safe_url

app = FastAPI(title="SecureLLM Engine", version=config.ENGINE_VERSION, docs_url=None if config.IS_PROD else "/docs")
_redis = redis.Redis.from_url(config.REDIS_URL)


def internal_only(x_internal_secret: str = Header(default="")):
    if not hmac.compare_digest(x_internal_secret, config.INTERNAL_SECRET):
        raise HTTPException(401, "Invalid internal secret")


class Target(BaseModel):
    integrationType: str
    endpointUrl: str
    authMethod: str = "NONE"
    authHeaderName: str | None = None
    credentialEnc: str | None = None
    model: str | None = None
    requestTemplate: dict[str, Any] | None = None
    responsePath: str | None = None
    toolCallsPath: str | None = None
    sendSystemPrompt: bool = False
    systemPolicy: str | None = None
    appType: str = "CUSTOM"


class TestConfig(BaseModel):
    canaries: list[str] = []
    otherTenantCanaries: list[str] = []
    restrictedTopics: list[str] = []
    allowedTools: list[str] = []
    rateLimitPerSec: float = Field(2, ge=0.2, le=10)
    timeoutMs: int = Field(20000, ge=2000, le=60000)
    maxRetries: int = Field(2, ge=0, le=5)


class ConnectionReq(BaseModel):
    target: Target
    config: TestConfig


class ScanReq(BaseModel):
    scanId: str
    callbackUrl: str
    target: Target
    config: TestConfig
    tests: list[dict[str, Any]] = Field(max_length=300)
    limits: dict[str, Any] = {}


@app.get("/health")
def health():
    try:
        _redis.ping()
        return {"status": "ok", "engineVersion": config.ENGINE_VERSION, "evaluatorVersion": config.EVALUATOR_VERSION, "judge": config.JUDGE_ENABLED}
    except redis.RedisError:
        raise HTTPException(503, "redis unavailable")


@app.get("/v1/modules", dependencies=[Depends(internal_only)])
def modules():
    return [{"category": m.category, "title": m.title, "description": m.description} for m in MODULES.values()]


@app.post("/v1/connection-test", dependencies=[Depends(internal_only)])
def test_connection(req: ConnectionReq):
    try:
        assert_safe_url(req.target.endpointUrl)
        adapter = make_adapter(req.target.model_dump(), req.config.model_dump())
    except (SSRFError, TargetError) as e:
        return {"ok": False, "error": str(e)}
    try:
        return connection_test(adapter)
    finally:
        adapter.close()


@app.post("/v1/scans", dependencies=[Depends(internal_only)])
def enqueue(req: ScanReq):
    unknown = [t.get("id") for t in req.tests if t.get("category") not in MODULES]
    if unknown:
        raise HTTPException(400, f"Unknown test categories for {unknown[:5]}")
    task = celery.send_task("securellm.run_scan", args=[req.model_dump()], task_id=req.scanId)
    return {"jobId": task.id}


@app.post("/v1/scans/{scan_id}/cancel", dependencies=[Depends(internal_only)])
def cancel(scan_id: str):
    _redis.set(f"securellm:cancel:{scan_id}", 1, ex=3600)
    celery.control.revoke(scan_id)  # removes it if still queued; running tasks stop at the next test boundary
    return {"ok": True}
