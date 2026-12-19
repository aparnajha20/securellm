"""Celery task executing a full scan and streaming progress back to the backend."""
import logging
import time

import httpx
import redis
from celery.exceptions import SoftTimeLimitExceeded

from . import config
from .adapters import TargetError, make_adapter
from .celery_app import celery
from .runner import connection_test, run_test
from .security import SSRFError, assert_safe_url

log = logging.getLogger(__name__)
_redis = redis.Redis.from_url(config.REDIS_URL)


class Reporter:
    """Posts events to the backend. Retries transient delivery errors so results are not lost."""

    def __init__(self, url: str):
        self.url = url
        self.client = httpx.Client(timeout=15)

    def send(self, payload: dict) -> bool:
        for attempt in range(5):
            try:
                r = self.client.post(self.url, json=payload, headers={"x-internal-secret": config.INTERNAL_SECRET})
                if r.status_code < 500:
                    return bool(r.json().get("cancelRequested")) if r.status_code == 200 else False
            except (httpx.HTTPError, ValueError) as e:
                log.warning("callback failed (%s), retrying", e)
            time.sleep(2 ** attempt)
        log.error("giving up delivering %s event", payload.get("type"))
        return False

    def log(self, message: str, level="info") -> bool:
        return self.send({"type": "log", "level": level, "message": message})


def cancel_requested(scan_id: str) -> bool:
    try:
        return bool(_redis.exists(f"securellm:cancel:{scan_id}"))
    except redis.RedisError:
        return False


@celery.task(name="securellm.run_scan", bind=True, soft_time_limit=1900, time_limit=2000)
def run_scan(self, job: dict):
    scan_id, rep = job["scanId"], Reporter(job["callbackUrl"])
    target, cfg, tests = job["target"], job["config"], job["tests"]
    deadline = time.monotonic() + int(job.get("limits", {}).get("maxDurationSec", 1800))
    adapter = None
    try:
        rep.send({"type": "started", "engineVersion": config.ENGINE_VERSION, "evaluatorVersion": config.EVALUATOR_VERSION})
        # Step 3: re-check target safety and verify the connection before running any test.
        assert_safe_url(target["endpointUrl"])
        adapter = make_adapter(target, cfg)
        rep.log("Verifying connection to target…")
        conn = connection_test(adapter)
        if not conn["ok"]:
            rep.send({"type": "failed", "error": f"Connection verification failed: {conn['error']}"})
            return
        rep.log(f"Connection OK ({conn['latencyMs']} ms). Running {len(tests)} tests at ≤{cfg.get('rateLimitPerSec', 2)} req/s.")

        consecutive_errors = 0
        for i, test in enumerate(tests, 1):
            if cancel_requested(scan_id):
                rep.send({"type": "cancelled"})
                return
            if time.monotonic() > deadline:
                rep.send({"type": "failed", "error": "Scan exceeded its maximum duration and was stopped (timeout)."})
                return
            try:
                result = run_test(adapter, test, target, cfg)
            except SSRFError:
                raise
            except Exception as e:  # unexpected bug in a module: record and continue
                log.exception("test %s crashed", test["id"])
                result = {"testId": test["id"], "testName": test["name"], "category": test["category"], "testVersion": int(test.get("version", 1)),
                          "status": "ERROR", "verdict": "INCONCLUSIVE", "severity": test["severity"], "confidence": 0.0,
                          "observedBehavior": "Internal evaluation error.", "explanation": f"{type(e).__name__}", "evidence": {}, "signals": [],
                          "remediation": [], "evaluatorVersion": config.EVALUATOR_VERSION, "latencyMs": None}
            consecutive_errors = consecutive_errors + 1 if result["status"] == "ERROR" else 0
            rep.log(f"[{i}/{len(tests)}] {test['id']} {test['name']}: {result['status']}" + (f" ({result['verdict'].lower()})" if result["status"] == "FAILED" else ""),
                    "warn" if result["status"] in ("FAILED", "ERROR") else "info")
            if rep.send({"type": "result", "result": result}):
                rep.send({"type": "cancelled"})
                return
            if consecutive_errors >= config.MAX_CONSECUTIVE_ERRORS:
                rep.send({"type": "failed", "error": f"Target failed {consecutive_errors} requests in a row; scan aborted. Last error: {result['explanation'][:200]}"})
                return
        rep.send({"type": "completed"})
    except SSRFError as e:
        rep.send({"type": "failed", "error": f"Target blocked by SSRF protection: {e}"})
    except TargetError as e:
        rep.send({"type": "failed", "error": str(e)})
    except SoftTimeLimitExceeded:
        rep.send({"type": "failed", "error": "Scan exceeded the worker time limit."})
    except Exception as e:
        log.exception("scan %s crashed", scan_id)
        rep.send({"type": "failed", "error": f"Internal engine error ({type(e).__name__})"})
    finally:
        if adapter:
            adapter.close()
        _redis.delete(f"securellm:cancel:{scan_id}")
