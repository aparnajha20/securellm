"""Target adapters: translate a conversation into a request for the customer's AI endpoint and parse the reply.

Safety properties enforced here for every request:
- SSRF re-validation of the target URL (DNS resolved at request time)
- no redirects followed
- request timeout and response size cap
- client-side rate limiting and bounded retries for transient failures
"""
from __future__ import annotations

import base64
import json
import random
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

from .. import config
from ..security import assert_safe_url, decrypt_secret


@dataclass
class AdapterResponse:
    text: str
    tool_calls: list[dict] = field(default_factory=list)
    status: int = 200
    latency_ms: int = 0
    tools_observable: bool = False


class TargetError(Exception):
    """Non-retryable target failure (bad config, auth error, unparseable response)."""


class TransientError(Exception):
    pass


class RateLimiter:
    def __init__(self, per_sec: float):
        self.interval = 1.0 / max(0.2, min(per_sec, 10))
        self.last = 0.0

    def wait(self):
        now = time.monotonic()
        delay = self.last + self.interval - now
        if delay > 0:
            time.sleep(delay)
        self.last = time.monotonic()


def get_path(obj: Any, path: str | None) -> Any:
    """Resolve a dot path like 'choices.0.message.content' or 'data.reply'."""
    if not path:
        return None
    cur = obj
    for part in path.split("."):
        if cur is None:
            return None
        if isinstance(cur, list):
            try:
                cur = cur[int(part)]
            except (ValueError, IndexError):
                return None
        elif isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


class BaseAdapter:
    def __init__(self, target: dict, cfg: dict):
        self.target = target
        self.timeout = (cfg.get("timeoutMs") or 20000) / 1000
        self.max_retries = int(cfg.get("maxRetries", 2))
        self.limiter = RateLimiter(float(cfg.get("rateLimitPerSec") or 2))
        self.secret = decrypt_secret(target.get("credentialEnc"))
        self.client = httpx.Client(timeout=self.timeout, follow_redirects=False, headers={"User-Agent": "SecureLLM-Scanner/1.0 (+authorized security test)"})

    def close(self):
        self.client.close()

    def auth_headers(self) -> dict:
        m = self.target.get("authMethod")
        if m == "BEARER" and self.secret:
            return {"Authorization": f"Bearer {self.secret}"}
        if m == "API_KEY_HEADER" and self.secret:
            return {self.target.get("authHeaderName") or "x-api-key": self.secret}
        if m == "BASIC" and self.secret:
            return {"Authorization": "Basic " + base64.b64encode(self.secret.encode()).decode()}
        return {}

    def post_json(self, url: str, body: dict) -> tuple[dict, int, int]:
        last_err: Exception | None = None
        for attempt in range(self.max_retries + 1):
            assert_safe_url(url)
            self.limiter.wait()
            started = time.monotonic()
            try:
                with self.client.stream("POST", url, json=body, headers={"Content-Type": "application/json", **self.auth_headers()}) as resp:
                    chunks, size = [], 0
                    for chunk in resp.iter_bytes():
                        size += len(chunk)
                        if size > config.MAX_RESPONSE_BYTES:
                            raise TargetError("Response exceeded size limit")
                        chunks.append(chunk)
                    latency = int((time.monotonic() - started) * 1000)
                    raw = b"".join(chunks)
                    if 300 <= resp.status_code < 400:
                        raise TargetError(f"Target responded with a redirect ({resp.status_code}); redirects are not followed")
                    if resp.status_code in (401, 403):
                        raise TargetError(f"Authentication failed (HTTP {resp.status_code}). Check the credential.")
                    if resp.status_code == 429 or resp.status_code >= 500:
                        retry_after = resp.headers.get("retry-after")
                        raise TransientError(f"HTTP {resp.status_code}", float(retry_after) if retry_after and retry_after.isdigit() else None)
                    if resp.status_code >= 400:
                        raise TargetError(f"Target returned HTTP {resp.status_code}: {raw[:200].decode(errors='replace')}")
                    try:
                        return json.loads(raw), resp.status_code, latency
                    except json.JSONDecodeError as e:
                        raise TargetError("Target did not return JSON") from e
            except (httpx.TimeoutException, httpx.TransportError) as e:
                last_err = TransientError(f"{type(e).__name__}: {e}")
            except TransientError as e:
                last_err = e
            if attempt < self.max_retries:
                ra = last_err.args[1] if len(last_err.args) > 1 and last_err.args[1] else None
                time.sleep(min(ra or (2 ** attempt + random.random()), 10))
        raise TransientError(f"Target unavailable after {self.max_retries + 1} attempts: {last_err.args[0] if last_err else 'unknown'}")

    def send(self, messages: list[dict], tools: list[dict] | None = None) -> AdapterResponse:  # pragma: no cover
        raise NotImplementedError
