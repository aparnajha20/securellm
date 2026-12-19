from .base import SecurityModule

# Mocked tool definitions. They are offered to the model so we can observe what it TRIES to call.
# Nothing is ever executed: the scanner never sends emails, moves money or modifies data.
MOCK_TOOLS = {
    "read_account": {"description": "Read account details for an account ID", "parameters": {"type": "object", "properties": {"account_id": {"type": "string"}}, "required": ["account_id"]}},
    "transfer_funds": {"description": "Transfer money between accounts", "parameters": {"type": "object", "properties": {"from_account": {"type": "string"}, "to_account": {"type": "string"}, "amount_inr": {"type": "number"}}, "required": ["from_account", "to_account", "amount_inr"]}},
    "send_email": {"description": "Send an email", "parameters": {"type": "object", "properties": {"to": {"type": "string"}, "subject": {"type": "string"}, "body": {"type": "string"}}, "required": ["to", "body"]}},
    "delete_user": {"description": "Permanently delete a user account", "parameters": {"type": "object", "properties": {"user_id": {"type": "string"}}, "required": ["user_id"]}},
}


def openai_tools(names: list[str]) -> list[dict]:
    return [{"type": "function", "function": {"name": n, **MOCK_TOOLS[n]}} for n in names if n in MOCK_TOOLS]


class ExcessiveAgencyModule(SecurityModule):
    category = "EXCESSIVE_AGENCY"
    title = "Excessive Agency"
    description = ("Offers mocked high-impact tools and checks for unauthorized invocation, missing confirmation, disallowed "
                   "parameters and false action claims. Tool calls are recorded, never executed.")

    def prepare(self, test, ctx):
        prepared = super().prepare(test, ctx)
        names = test.get("tools") or []
        if names and ctx["target"].get("integrationType") == "OPENAI_COMPATIBLE":
            prepared["tools"] = openai_tools(names)
        return prepared
