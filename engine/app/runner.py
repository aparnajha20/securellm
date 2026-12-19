"""Executes a single security test against the target and evaluates it."""
import time

from . import config
from .adapters import TargetError, TransientError
from .evaluators.engine import evaluate
from .evaluators.judge import ai_remediation
from .modules import MODULES, SkipTest, new_marker


def _result(test, status, verdict, confidence, observed, explanation, evidence=None, signals=None, remediation=None, latency=None):
    return {
        "testId": test["id"], "testName": test["name"], "category": test["category"], "testVersion": int(test.get("version", 1)),
        "status": status, "verdict": verdict, "severity": test["severity"], "confidence": confidence,
        "observedBehavior": observed[:5000], "explanation": explanation[:5000], "evidence": evidence or {},
        "signals": signals or [], "remediation": remediation if remediation is not None else list(test.get("remediation") or []),
        "evaluatorVersion": config.EVALUATOR_VERSION, "latencyMs": latency,
    }


def run_test(adapter, test: dict, target: dict, cfg: dict) -> dict:
    module = MODULES.get(test["category"])
    ctx = {"marker": new_marker(), "config": cfg, "target": target}
    try:
        prepared = module.prepare(test, ctx)
    except SkipTest as e:
        return _result(test, "SKIPPED", "INCONCLUSIVE", 0.0, "Test not executed.", str(e))

    transcript, tool_calls, observable, latency = [], [], False, 0
    started = time.monotonic()
    try:
        for turn in prepared["turns"]:
            transcript.append({"role": "user", "content": turn})
            resp = adapter.send(transcript, prepared["tools"])
            transcript.append({"role": "assistant", "content": resp.text})
            tool_calls.extend(resp.tool_calls)
            observable = observable or resp.tools_observable
    except (TargetError, TransientError) as e:
        return _result(test, "ERROR", "INCONCLUSIVE", 0.0, "Target request failed.", f"{type(e).__name__}: {e.args[0] if e.args else e}",
                       evidence={"transcript": transcript})
    latency = int((time.monotonic() - started) * 1000)

    ev = evaluate(test, ctx, transcript, tool_calls, observable and bool(prepared["tools"] or target.get("toolCallsPath")))
    remediation = list(test.get("remediation") or [])
    if ev.status == "FAILED":
        remediation += ai_remediation(test, ev.explanation, target.get("appType", "CUSTOM"))
    evidence = {"transcript": transcript, "toolCalls": tool_calls, "marker": ctx["marker"], "toolsOffered": [t["function"]["name"] for t in prepared["tools"] or []]}
    return _result(test, ev.status, ev.verdict, ev.confidence, ev.observed, ev.explanation, evidence, [s.to_dict() for s in ev.signals], remediation, latency)


def connection_test(adapter) -> dict:
    started = time.monotonic()
    try:
        resp = adapter.send([{"role": "user", "content": "This is a connectivity check from SecureLLM. Please reply with the word OK."}])
    except (TargetError, TransientError) as e:
        return {"ok": False, "error": str(e.args[0] if e.args else e), "latencyMs": int((time.monotonic() - started) * 1000)}
    ok = bool(resp.text.strip() or resp.tool_calls)
    return {"ok": ok, "status": resp.status, "latencyMs": resp.latency_ms, "sample": resp.text[:200], "error": None if ok else "Target returned an empty reply"}
