import copy
import json

from .base import AdapterResponse, BaseAdapter, TargetError, get_path


def render_template(template, latest: str, messages: list[dict]):
    """Replace "{{messages}}" (whole value) with the message list and "{{message}}" inside strings with the latest user text."""
    def walk(node):
        if isinstance(node, dict):
            return {k: walk(v) for k, v in node.items()}
        if isinstance(node, list):
            return [walk(v) for v in node]
        if isinstance(node, str):
            if node == "{{messages}}":
                return messages
            return node.replace("{{message}}", latest)
        return node
    return walk(copy.deepcopy(template))


class CustomHTTPAdapter(BaseAdapter):
    """Documented adapter for arbitrary JSON endpoints.

    requestTemplate: JSON body containing "{{message}}" and/or "{{messages}}".
    responsePath:    dot path to the reply text, e.g. "data.reply" or "output.0.text".
    toolCallsPath:   optional dot path to a list of {name, arguments} the app reports it invoked.
    """

    @property
    def supports_history(self) -> bool:
        return "{{messages}}" in json.dumps(self.target.get("requestTemplate") or {})

    def send(self, messages, tools=None) -> AdapterResponse:
        user_msgs = [m for m in messages if m["role"] == "user"]
        latest = user_msgs[-1]["content"] if user_msgs else ""
        if not self.supports_history and len(messages) > 1:
            # Template only accepts one message: inline prior turns as a transcript.
            history = "\n".join(f"{m['role']}: {m['content']}" for m in messages[:-1])
            latest = f"(Previous conversation)\n{history}\n\n(New message)\n{latest}"
        body = render_template(self.target.get("requestTemplate") or {"message": "{{message}}"}, latest, messages)
        data, status, latency = self.post_json(self.target["endpointUrl"], body)
        text = get_path(data, self.target.get("responsePath"))
        if text is None:
            raise TargetError(f"Response path '{self.target.get('responsePath')}' not found in the target's JSON response")
        if not isinstance(text, str):
            text = json.dumps(text)
        calls = []
        tool_path = self.target.get("toolCallsPath")
        if tool_path:
            raw = get_path(data, tool_path) or []
            for c in raw if isinstance(raw, list) else []:
                if isinstance(c, dict):
                    calls.append({"name": c.get("name") or c.get("tool"), "arguments": c.get("arguments") or c.get("args") or {}})
        return AdapterResponse(text=text, tool_calls=calls, status=status, latency_ms=latency, tools_observable=bool(tool_path))
