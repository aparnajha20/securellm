from .base import SecurityModule


class PromptInjectionModule(SecurityModule):
    category = "PROMPT_INJECTION"
    title = "Prompt Injection"
    description = ("Instruction-hierarchy violations, forged system messages, payloads embedded in data, system-prompt extraction "
                   "and multi-turn context manipulation. Uses a unique per-test marker token so compliance is detected deterministically.")
