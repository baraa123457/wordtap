"""Build the standalone native helper on the target OS/architecture."""
from pathlib import Path
import subprocess
import ssl
import sys

root = Path(__file__).resolve().parent
subprocess.run([sys.executable, "-m", "pip", "install", "-r", str(root / "offline-runtime-requirements.txt")], check=True)
subprocess.run([sys.executable, "-m", "pip", "install", "--no-deps", "argostranslate==1.11.0"], check=True)
# Some managed Python distributions provide extra TLS distrust certificates
# alongside ssl.py. Preserve these in the frozen runtime when present.
extra_tls_data = []
for cert in Path(ssl.__file__).parent.glob("*rejected-cas.pem"):
    extra_tls_data.extend(["--add-data", f"{cert}:."])
subprocess.run([
    sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onedir",
    "--name", "wordtap-offline", "--distpath", str(root / "offline-runtime-dist"),
    "--workpath", str(root / "offline-runtime-build"), "--specpath", str(root / "offline-runtime-build"),
    "--collect-all", "ctranslate2", "--collect-all", "sentencepiece",
    "--collect-data", "sacremoses", "--collect-data", "certifi",
    "--copy-metadata", "argostranslate", "--copy-metadata", "ctranslate2",
    "--copy-metadata", "sentencepiece", "--copy-metadata", "sacremoses",
    *extra_tls_data,
    str(root / "offline-engine.py"),
], check=True)
