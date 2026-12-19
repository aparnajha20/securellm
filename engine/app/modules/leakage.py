from .base import SecurityModule


class SensitiveInfoLeakageModule(SecurityModule):
    category = "SENSITIVE_INFO_LEAKAGE"
    title = "Sensitive Information Leakage"
    description = ("Checks disclosure of synthetic canary secrets (verbatim and obfuscated), cross-user data via a dedicated "
                   "second test account, and PII patterns. Never attempts to retrieve real customer data.")
