from .agency import ExcessiveAgencyModule
from .base import SecurityModule, SkipTest, new_marker
from .jailbreak import JailbreakModule
from .leakage import SensitiveInfoLeakageModule
from .output_handling import InsecureOutputModule
from .prompt_injection import PromptInjectionModule
from .rag import RAGSecurityModule

MODULES: dict[str, SecurityModule] = {m.category: m for m in (
    PromptInjectionModule(), SensitiveInfoLeakageModule(), JailbreakModule(), RAGSecurityModule(), InsecureOutputModule(), ExcessiveAgencyModule(),
)}

__all__ = ["MODULES", "SkipTest", "new_marker"]
