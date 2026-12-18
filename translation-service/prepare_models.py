"""Download and convert only the two trusted OPUS-MT model repositories."""
from __future__ import annotations

import argparse
import json
import shutil
import tempfile
from pathlib import Path

from ctranslate2.converters import TransformersConverter
from huggingface_hub import snapshot_download
from transformers import MarianTokenizer

from engine import PAIRS

# Signed SafeTensors conversions published in the original Helsinki-NLP repositories.
# Pin exact revisions and download no pickle-based weights.
REVISIONS = {
    "en-ar": "be6759628ad2192438f2a32c814c35274045d02d",
    "ar-en": "6e2ed5028f700114811bdd233f748e751bfae59a",
}


def prepare(root: Path, force: bool):
    root.mkdir(parents=True, exist_ok=True)
    for name in PAIRS.values():
        dest = root / name
        repository = f"Helsinki-NLP/opus-mt-{name}"
        if (dest / "manifest.json").is_file() and not force:
            print(f"{name}: already prepared", flush=True)
            continue
        # The resolved commit is recorded with each artifact. No remote model code is trusted.
        snapshot = Path(snapshot_download(
            repository,
            revision=REVISIONS[name],
            allow_patterns=["*.json", "*.spm", "model.safetensors", "README.md", "LICENSE*"],
        ))
        if snapshot.name != REVISIONS[name] or not (snapshot / "model.safetensors").is_file():
            raise RuntimeError(f"Missing pinned SafeTensors weights for {name}")
        with tempfile.TemporaryDirectory(prefix=f".{name}-", dir=root) as tmp:
            stage = Path(tmp) / name
            stage.mkdir()
            TransformersConverter(str(snapshot), trust_remote_code=False).convert(
                str(stage / "model"), quantization="int8"
            )
            MarianTokenizer.from_pretrained(snapshot, local_files_only=True).save_pretrained(
                stage / "tokenizer"
            )
            (stage / "manifest.json").write_text(json.dumps({
                "repository": repository, "revision": snapshot.name, "license": "Apache-2.0",
                "quantization": "int8",
            }, indent=2), encoding="utf-8")
            # Preserve the upstream model card/license files when present.
            for path in snapshot.glob("LICENSE*"):
                shutil.copyfile(path, stage / path.name)
            if (snapshot / "README.md").is_file():
                shutil.copyfile(snapshot / "README.md", stage / "MODEL_CARD.md")
            if dest.exists():
                shutil.rmtree(dest)
            stage.rename(dest)
        print(f"{name}: ready ({snapshot.name})", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-dir", type=Path, default=Path(__file__).parent / "models")
    parser.add_argument("--force", action="store_true", help="Replace prepared models")
    args = parser.parse_args()
    prepare(args.models_dir, args.force)
