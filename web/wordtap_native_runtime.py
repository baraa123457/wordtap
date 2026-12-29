"""Private Vercel CPU inference function, one isolated model per direction."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import threading
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Callable

MAX_BODY_BYTES = 16_384
MAX_CHARS = 2000
MAX_INPUT_TOKENS = 512
MAX_OUTPUT_TOKENS = 512
ENGINE_NAME = "opus-mt-int8"
NATIVE_TOKEN_CONTEXT = b"wordtap-native-translation-v1"


class InputTooLong(ValueError):
    pass


def private_token(env=None):
    """Dedicated token preferred; otherwise a domain-separated MAC of the cron secret.

    The existing server-only CRON_SECRET is never transmitted or exposed.
    """
    env = os.environ if env is None else env
    native = env.get("WORDTAP_TRANSLATION_NATIVE_TOKEN", "").strip()
    if len(native) >= 32 and native.isascii() and not any(c.isspace() for c in native):
        return native
    cron = env.get("CRON_SECRET", "").strip()
    if not cron:
        return None
    return hmac.new(cron.encode("utf-8"), NATIVE_TOKEN_CONTEXT, hashlib.sha256).hexdigest()


def model_directory(source: str, target: str) -> Path:
    return Path(__file__).resolve().parent / "wordtap-models" / f"{source}-{target}"


class DirectionModel:
    def __init__(self, source: str, target: str, directory: Path | None = None):
        import ctranslate2
        from transformers import MarianTokenizer

        self.directory = directory or model_directory(source, target)
        manifest = json.loads((self.directory / "manifest.json").read_text(encoding="utf-8"))
        if manifest.get("repository") != f"Helsinki-NLP/opus-mt-{source}-{target}" or manifest.get("quantization") != "int8":
            raise ValueError("Unexpected model manifest")
        self.translator = ctranslate2.Translator(
            str(self.directory / "model"), device="cpu", compute_type="int8",
            inter_threads=1, intra_threads=1,
        )
        self.tokenizer = MarianTokenizer.from_pretrained(
            self.directory / "tokenizer", local_files_only=True
        )

    def translate(self, text: str) -> str:
        # Keep identical tokenization and beam-search behavior to the tested pilot.
        tokens = self.tokenizer.convert_ids_to_tokens(self.tokenizer.encode(text))
        if len(tokens) > MAX_INPUT_TOKENS:
            raise InputTooLong("Input exceeds the model limit")
        result = self.translator.translate_batch(
            [tokens], beam_size=4, max_input_length=MAX_INPUT_TOKENS,
            max_decoding_length=MAX_OUTPUT_TOKENS, return_end_token=True,
        )[0].hypotheses[0]
        if not result or result[-1] != self.tokenizer.eos_token:
            raise InputTooLong("Output exceeds the model limit")
        text = self.tokenizer.decode(
            self.tokenizer.convert_tokens_to_ids(result), skip_special_tokens=True
        ).strip()
        if not text:
            raise RuntimeError("Empty model result")
        return text


def make_handler(source: str, target: str, factory: Callable | None = None):
    # This closure is per function/process; loading the model on the first authorized
    # inference keeps health checks and rejected requests cheap.
    model = None
    slots = threading.BoundedSemaphore(1)

    class TranslationHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            # Do not log request content or credentials.
            return

        def respond(self, status: int, data: dict):
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            # Health only: no unauthorized model loading, no secret values.
            ready = bool(private_token()) and (model_directory(source, target) / "manifest.json").is_file()
            self.respond(200 if ready else 503, {"ready": ready, "engine": ENGINE_NAME,
                                                  "source": source, "target": target})

        def do_POST(self):
            nonlocal model
            token = private_token()
            if token is None:
                self.respond(503, {"error": "Native translation is not configured"})
                return
            auth = self.headers.get("Authorization", "")
            if not hmac.compare_digest(auth.encode("utf-8"), ("Bearer " + token).encode("utf-8")):
                self.respond(401, {"error": "Unauthorized"})
                return
            if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
                self.respond(415, {"error": "Expected application/json"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self.respond(400, {"error": "Invalid request length"})
                return
            if size > MAX_BODY_BYTES:
                self.respond(413, {"error": "Request too large"})
                return
            if size <= 0:
                self.respond(400, {"error": "Missing request body"})
                return
            try:
                payload = json.loads(self.rfile.read(size))
                if not isinstance(payload, dict) or set(payload) != {"text", "source", "target"}:
                    raise ValueError()
                text = payload.get("text")
                if not isinstance(text, str) or not text.strip() or len(text.strip()) > MAX_CHARS:
                    raise ValueError()
                if payload["source"] != source or payload["target"] != target:
                    raise ValueError()
                text = text.strip()
            except (ValueError, UnicodeError):
                self.respond(422, {"error": "Invalid translation input or language pair"})
                return
            if not slots.acquire(blocking=False):
                self.respond(503, {"error": "Translator busy"})
                return
            try:
                if model is None:
                    model = factory() if factory else DirectionModel(source, target)
                translated = model.translate(text)
                self.respond(200, {"translation": translated, "source": source, "target": target,
                                   "engine": ENGINE_NAME})
            except InputTooLong:
                self.respond(422, {"error": "Text exceeds model limits; split the text"})
            except Exception:
                # Keep the error opaque rather than leaking data or environment values.
                self.respond(503, {"error": "Translation engine unavailable"})
            finally:
                slots.release()

    return TranslationHandler


