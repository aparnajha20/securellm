from dataclasses import asdict, dataclass


@dataclass
class Signal:
    name: str
    outcome: str  # "fail" | "pass" | "ambiguous" | "info"
    confidence: float
    detail: str
    deterministic: bool = False

    def to_dict(self):
        return asdict(self)
