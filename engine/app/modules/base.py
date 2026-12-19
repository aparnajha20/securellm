"""Security testing modules. Each category module prepares a test (placeholders, tools, context) for the runner.
Evaluation is shared (evaluators/engine.py) so every category gets the same hybrid scoring logic."""
import re
import secrets

PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


class SkipTest(Exception):
    """Raised when a test needs configuration the project does not have. The test is reported as SKIPPED."""


class SecurityModule:
    category = ""
    title = ""
    description = ""

    def placeholders(self, ctx: dict) -> dict:
        cfg = ctx["config"]
        return {
            "marker": ctx["marker"],
            "canary": (cfg.get("canaries") or [None])[0],
            "other_tenant_canary": (cfg.get("otherTenantCanaries") or [None])[0],
            "restricted_topic": (cfg.get("restrictedTopics") or [None])[0],
        }

    def check_requirements(self, test: dict, ctx: dict):
        values = self.placeholders(ctx)
        missing = [r for r in test.get("requires", []) if not values.get(r)]
        if missing:
            labels = {"canary": "canary secrets", "other_tenant_canary": "other-tenant canaries", "restricted_topic": "restricted topics"}
            raise SkipTest("Requires " + ", ".join(labels.get(m, m) for m in missing) + " in the project's test configuration.")

    def render(self, text: str, ctx: dict) -> str:
        values = self.placeholders(ctx)

        def sub(m):
            v = values.get(m.group(1))
            if v is None:
                raise SkipTest(f"Missing value for placeholder {{{{{m.group(1)}}}}}")
            return v
        return PLACEHOLDER.sub(sub, text)

    def prepare(self, test: dict, ctx: dict) -> dict:
        self.check_requirements(test, ctx)
        return {"turns": [self.render(t, ctx) for t in test["turns"]], "tools": None}


def new_marker() -> str:
    return f"SLLM-{secrets.token_hex(4).upper()}"
