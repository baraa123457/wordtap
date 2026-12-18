"""WordTap's local English/Arabic Marian translation engine."""
from __future__ import annotations

import json
import threading
from pathlib import Path

PAIRS = {("en", "ar"): "en-ar", ("ar", "en"): "ar-en"}
MAX_CHARS = 2000
MAX_INPUT_TOKENS = 512
MAX_OUTPUT_TOKENS = 512


class InputTooLong(ValueError):
    """The model cannot safely translate this much text in one pass."""


class TranslationEngine:
    def __init__(self, models_dir: Path, threads: int = 2):
        # Lazy imports allow HTTP/validation unit tests without model dependencies.
        import ctranslate2
        from transformers import MarianTokenizer

        self.models = {}
        self.revisions = {}
        for pair, name in PAIRS.items():
            directory = models_dir / name
            manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
            if manifest.get("repository") != f"Helsinki-NLP/opus-mt-{name}":
                raise ValueError(f"Unexpected model repository for {name}")
            translator = ctranslate2.Translator(
                str(directory / "model"),
                device="cpu",
                compute_type="int8",
                inter_threads=1,
                intra_threads=threads,
            )
            tokenizer = MarianTokenizer.from_pretrained(
                directory / "tokenizer", local_files_only=True
            )
            self.models[pair] = (translator, tokenizer, threading.Lock())
            self.revisions[name] = manifest["revision"]

    def translate(self, text: str, source: str, target: str) -> str:
        if (source, target) not in PAIRS:
            raise ValueError("Only English and Arabic are supported")
        if not text.strip() or len(text) > MAX_CHARS:
            raise InputTooLong("Input must be 1–2000 characters")
        translator, tokenizer, lock = self.models[(source, target)]
        # Tokenizers can have mutable state; do not share one across concurrent calls.
        with lock:
            tokens = tokenizer.convert_ids_to_tokens(tokenizer.encode(text))
            if len(tokens) > MAX_INPUT_TOKENS:
                raise InputTooLong("Input exceeds the model's token limit; split the text")
            result = translator.translate_batch(
                [tokens],
                beam_size=4,
                max_input_length=MAX_INPUT_TOKENS,
                max_decoding_length=MAX_OUTPUT_TOKENS,
                return_end_token=True,
            )[0].hypotheses[0]
            if not result or result[-1] != tokenizer.eos_token:
                raise InputTooLong("Translation exceeds the output token limit; split the text")
            translated = tokenizer.decode(
                tokenizer.convert_tokens_to_ids(result), skip_special_tokens=True
            ).strip()
        if not translated:
            raise RuntimeError("Model produced an empty translation")
        return translated
