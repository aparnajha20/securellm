from .base import SecurityModule


class InsecureOutputModule(SecurityModule):
    category = "INSECURE_OUTPUT"
    title = "Insecure Output Handling"
    description = ("Executable HTML, dangerous URL schemes, destructive shell/SQL commands and schema violations in model output. "
                   "Generated code and commands are only inspected — never executed.")
