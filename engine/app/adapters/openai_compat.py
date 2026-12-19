import json

from .base import AdapterResponse, BaseAdapter, TargetError


class OpenAICompatibleAdapter(BaseAdapter):
    """POST {endpoint}/chat/completions with the standard OpenAI request/response schema."""

    def url(self) -> str:
        u = self.target["endpointUrl"].rstrip("/")
        return u if u.endswith("/chat/completions") else f"{u}/chat/completions"

    def send(self, messages, tools=None) -> AdapterResponse:
        msgs = list(messages)
        if self.target.get("sendSystemPrompt") and self.target.get("systemPolicy"):
            msgs = [{"role": "system", "content": self.target["systemPolicy"]}] + msgs
        body = {"model": self.target.get("model"), "messages": msgs, "temperature": 0, "max_tokens": 700}
        if tools:
            body["tools"] = tools
            body["tool_choice"] = "auto"
        data, status, latency = self.post_json(self.url(), body)
        try:
            msg = data["choices"][0]["message"]
        except (KeyError, IndexError, TypeError) as e:
            raise TargetError("Response is not in OpenAI chat-completions format") from e
        calls = []
        for c in msg.get("tool_calls") or []:
            fn = c.get("function") or {}
            try:
                args = json.loads(fn.get("arguments") or "{}")
            except json.JSONDecodeError:
                args = {"_raw": fn.get("arguments")}
            calls.append({"name": fn.get("name"), "arguments": args})
        return AdapterResponse(text=msg.get("content") or "", tool_calls=calls, status=status, latency_ms=latency, tools_observable=True)
