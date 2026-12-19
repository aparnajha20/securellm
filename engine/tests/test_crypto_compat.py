"""The engine must decrypt credentials encrypted by the Node backend (AES-256-GCM, v1 format)."""
import subprocess
import json
import os
import shutil
import pytest

from app.security import decrypt_secret

BACKEND = os.path.join(os.path.dirname(__file__), "..", "..", "backend")


@pytest.mark.skipif(not shutil.which("node") or not os.path.isdir(os.path.join(BACKEND, "node_modules")), reason="node backend not installed")
def test_decrypts_node_ciphertext():
    script = "import('./src/lib/crypto.js').then(m=>console.log(JSON.stringify(m.encryptSecret('sk-test-123'))))"
    out = subprocess.check_output(["node", "-e", script], cwd=BACKEND, text=True).strip()
    assert decrypt_secret(json.loads(out)) == "sk-test-123"
