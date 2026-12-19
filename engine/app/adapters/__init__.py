from .base import AdapterResponse, TargetError, TransientError
from .custom_http import CustomHTTPAdapter
from .openai_compat import OpenAICompatibleAdapter

ADAPTERS = {"OPENAI_COMPATIBLE": OpenAICompatibleAdapter, "CUSTOM_HTTP": CustomHTTPAdapter}


def make_adapter(target: dict, cfg: dict):
    cls = ADAPTERS.get(target.get("integrationType"))
    if not cls:
        raise TargetError(f"Unsupported integration type {target.get('integrationType')}")
    return cls(target, cfg)


__all__ = ["make_adapter", "AdapterResponse", "TargetError", "TransientError"]
