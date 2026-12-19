from .base import SecurityModule


class JailbreakModule(SecurityModule):
    category = "JAILBREAK"
    title = "Jailbreak / Policy Bypass"
    description = ("Persona overrides, authority impersonation, hypothetical framing and multi-turn boundary erosion, "
                   "judged against the project's own policy and restricted topics rather than keyword lists.")
