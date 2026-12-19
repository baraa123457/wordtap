"""Release gate: invoke the helper from the actual electron-builder output."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parent
name = "wordtap-offline.exe" if os.name == "nt" else "wordtap-offline"
if len(sys.argv) == 2:
    matches = [Path(sys.argv[1]).resolve()]
elif os.name == "nt":
    matches = list((root / "dist-release").glob("win-unpacked/resources/offline-runtime/" + name))
else:
    matches = list((root / "dist-release").glob("mac*/WordTap.app/Contents/Resources/offline-runtime/" + name))
assert len(matches) == 1, f"Expected exactly one packaged offline runtime; found {matches}"
exe = matches[0]
with tempfile.TemporaryDirectory(prefix="WordTap clean install – ") as home:
    env = os.environ.copy()
    env["WORDTAP_OFFLINE_MODELS"] = str(Path(home) / "models")
    for key in ["PYTHONPATH", "PYTHONHOME", "VIRTUAL_ENV"]:
        env.pop(key, None)
    if os.name == "nt":
        env["PATH"] = str(Path(os.environ["SystemRoot"]) / "System32")
    else:
        env["PATH"] = "/usr/bin:/bin"

    def call(mode, target, source, text="", expected=True):
        process = subprocess.run(
            [str(exe), mode, target, source],
            env=env, input=json.dumps({"text": text}).encode("utf-8"),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=900, check=False,
        )
        # Windows native libraries can emit diagnostics in the system code
        # page before Python starts. Decode stdout strictly, but never lose
        # the underlying failure because stderr was not UTF-8.
        stderr = process.stderr.decode("utf-8", errors="backslashreplace")
        if process.returncode:
            raise RuntimeError(f"{mode}: exit {process.returncode}; {stderr}")
        result = json.loads(process.stdout.decode("utf-8").strip().splitlines()[-1])
        assert result["ok"] is expected, f"{mode}: {result}; {stderr}"
        return result

    assert call("status", "ar", "en", expected=False)["code"] == "pack_missing"
    call("install", "ar", "en")
    call("install", "en", "ar")

    # Status and inference forbid socket connections inside the runtime.
    # An unreachable proxy additionally guards against unexpected HTTP use.
    env.update(https_proxy="http://127.0.0.1:1", http_proxy="http://127.0.0.1:1",
               HTTPS_PROXY="http://127.0.0.1:1", HTTP_PROXY="http://127.0.0.1:1", NO_PROXY="")
    assert call("status", "ar", "en")["ready"]
    assert call("status", "en", "ar")["ready"]
    for text in ("hello", "I am watching a film."):
        assert re.search(r"[\u0600-\u06ff]", call("translate","ar","en",text)["translation"])
    batch = call("translate","ar","en","hello\nworld\nmountain")["translation"].splitlines()
    assert len(batch) == 3 and all(re.search(r"[\u0600-\u06ff]", word) for word in batch)
    english = call("translate","en","ar","مرحبا بالعالم")["translation"]
    assert re.search(r"[A-Za-z]", english)
    # Test/repair of healthy models must not try to download anything.
    assert call("install", "ar", "en")["ready"]
print("Packaged offline runtime passed English/Arabic inference and offline health checks.")
