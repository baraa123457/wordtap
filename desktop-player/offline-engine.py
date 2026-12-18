"""WordTap's local Argos-model runner. No network access during inference."""
import json
import os
from pathlib import Path
import socket
import ssl
import sys
import tempfile
import traceback
import urllib.request
import zipfile

LANGUAGES = {
    "en": "Hello world.", "ar": "مرحبا بالعالم.", "fr": "Bonjour le monde.",
    "es": "Hola mundo.", "de": "Hallo Welt.", "it": "Ciao mondo.",
    "pt": "Olá mundo.", "tr": "Merhaba dünya.", "ru": "Привет мир.",
    "zh": "你好世界。", "ja": "こんにちは世界。",
}
INDEX = "https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json"
MAX_DOWNLOAD = 1024 * 1024 * 1024
MAX_EXTRACTED = 4 * MAX_DOWNLOAD


class EngineError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def block_network(*args, **kwargs):
    raise RuntimeError("Network access is disabled during offline translation.")


def language_pairs(source, target):
    if source not in LANGUAGES or target not in LANGUAGES:
        raise EngineError("invalid_language", "Choose a specific supported subtitle and translation language.")
    if source == target:
        return []
    return [(source, target)] if "en" in (source, target) else [(source, "en"), ("en", target)]


def metadata(folder):
    with (folder / "metadata.json").open(encoding="utf-8") as file:
        return json.load(file)


def candidates(root, source, target):
    preferred = root / f"wordtap-{source}-{target}"
    folders = [preferred] + sorted(p for p in root.iterdir() if p != preferred)
    for folder in folders:
        if not folder.is_dir() or folder.is_symlink():
            continue
        try:
            info = metadata(folder)
        except (OSError, ValueError):
            continue
        if info.get("from_code") == source and info.get("to_code") == target and info.get("type", "translate") == "translate":
            yield folder, info


def native_path(path):
    """Prefer a Windows ASCII short path for native libraries when available."""
    value = str(path)
    if os.name != "nt" or value.isascii():
        return value
    import ctypes
    from ctypes import wintypes

    get_short = ctypes.windll.kernel32.GetShortPathNameW
    get_short.argtypes = [wintypes.LPCWSTR, wintypes.LPWSTR, wintypes.DWORD]
    get_short.restype = wintypes.DWORD
    size = get_short(value, None, 0)
    if size:
        buffer = ctypes.create_unicode_buffer(size)
        written = get_short(value, buffer, size)
        if 0 < written < size and buffer.value.isascii():
            return buffer.value
    return value


def translate_model(folder, info, text):
    # Argos 1.11's ChunkType.NONE raises NotImplementedError. Subtitle words
    # and short phrases need no external sentence-boundary model. Use the
    # same local tokenizer/CTranslate2 inference as Argos instead.
    import ctranslate2
    from argostranslate.tokenizer import BPETokenizer, SentencePieceTokenizer

    sp = folder / "sentencepiece.model"
    bpe = folder / "bpe.model"
    if sp.is_file():
        tokenizer = SentencePieceTokenizer(Path(native_path(sp)))
    elif bpe.is_file():
        tokenizer = BPETokenizer(Path(native_path(bpe)), info["from_code"], info["to_code"])
    else:
        raise ValueError("Missing model tokenizer")
    engine = ctranslate2.Translator(native_path(folder / "model"), device="cpu",
                                    compute_type="auto", inter_threads=1, intra_threads=2)
    prefix = info.get("target_prefix") or ""
    # Treat individual lines as short segments, never invoke Stanza/Spacy.
    segments = [line for line in text.splitlines() if line.strip()]
    tokens = [tokenizer.encode(segment) for segment in segments]
    if not tokens or any(not token for token in tokens):
        raise ValueError("Input produced no tokens")
    results = engine.translate_batch(tokens, target_prefix=[[prefix]] * len(tokens) if prefix else None,
                                     replace_unknowns=True, beam_size=4, max_batch_size=32,
                                     batch_type="examples", length_penalty=0.2)
    decoded = []
    for result in results:
        value = tokenizer.decode(result.hypotheses[0])
        if prefix and value.startswith(prefix):
            value = value[len(prefix):]
        if not value.strip():
            raise ValueError("Model returned an empty translation")
        decoded.append(value.strip())
    return "\n".join(decoded)


def translate_pair(root, source, target, text):
    error = None
    for folder, info in candidates(root, source, target):
        try:
            return translate_model(folder, info, text)
        except Exception as exc:
            error = exc
    if error is not None:
        raise EngineError("model_failed", f"{source} → {target} model failed verification. Repair it while online.") from error
    raise EngineError("pack_missing", f"Download the {source} → {target} offline language pack in Options.")


def translate_chain(root, pairs, text):
    for source, target in pairs:
        text = translate_pair(root, source, target, text)
    return text


def https_open(url, timeout=30):
    import certifi
    if not url.startswith("https://"):
        raise ValueError("Only HTTPS model downloads are supported")
    context = ssl.create_default_context()
    # Frozen executables ship this file explicitly; avoid relying on
    # importlib.resources locating data inside PyInstaller's archive.
    ca_bundle = Path(certifi.__file__).with_name("cacert.pem")
    context.load_verify_locations(cafile=str(ca_bundle))
    response = urllib.request.urlopen(
        urllib.request.Request(url, headers={"User-Agent": "WordTap-Offline/1"}),
        timeout=timeout, context=context,
    )
    if not response.geturl().startswith("https://"):
        response.close()
        raise ValueError("Insecure model download redirect")
    return response


def fetch_index():
    with https_open(INDEX) as response:
        return json.loads(response.read(8 * 1024 * 1024))


def extract_model(archive, dest, source, target):
    with zipfile.ZipFile(archive) as model:
        members = model.infolist()
        if sum(item.file_size for item in members) > MAX_EXTRACTED:
            raise ValueError("Model archive too large")
        for item in members:
            # Reject absolute paths, traversal, Windows drives and symlinks.
            name = item.filename
            parts = name.split("/")
            if name.startswith("/") or "\\" in name or ":" in name or ".." in parts or (item.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError("Unsafe model archive")
        model.extractall(dest)
    for folder in [dest, *dest.iterdir()]:
        if not folder.is_dir():
            continue
        try:
            info = metadata(folder)
        except (OSError, ValueError):
            continue
        if info.get("from_code") == source and info.get("to_code") == target:
            # Verify real inference before replacing any existing working model.
            translate_model(folder, info, LANGUAGES[source])
            return folder
    raise ValueError("Downloaded archive does not contain the requested language model")


def install_pair(root, source, target, index):
    try:
        translate_pair(root, source, target, LANGUAGES[source])
        return
    except EngineError:
        pass
    entry = next((p for p in index if p.get("from_code") == source and p.get("to_code") == target and p.get("type", "translate") == "translate"), None)
    if entry is None:
        raise EngineError("unsupported_pair", f"No downloadable offline pack for {source} → {target}.")
    errors = []
    for url in entry.get("links", []):
        if not url.startswith("https://"):
            continue
        try:
            # A failed or interrupted download cannot create a fake installed pack.
            with tempfile.TemporaryDirectory(prefix="model-", dir=root.parent) as temp:
                temp = Path(temp)
                archive = temp / "pack.zip"
                with https_open(url) as response, archive.open("wb") as file:
                    size = 0
                    while chunk := response.read(1024 * 1024):
                        size += len(chunk)
                        if size > MAX_DOWNLOAD:
                            raise ValueError("Model download too large")
                        file.write(chunk)
                extracted = temp / "extracted"
                extracted.mkdir()
                folder = extract_model(archive, extracted, source, target)
                destination = root / f"wordtap-{source}-{target}"
                backup = temp / "previous"
                if destination.exists():
                    destination.rename(backup)
                try:
                    folder.rename(destination)
                except OSError:
                    if backup.exists():
                        backup.rename(destination)
                    raise
                return
        except Exception as exc:
            errors.append(exc)
    raise EngineError("download_failed", f"Cannot download or verify {source} → {target}. Check your internet connection and available disk space, then retry.") from (errors[-1] if errors else None)


def run(mode, target, source, root, text):
    pairs = language_pairs(source, target)
    root.mkdir(parents=True, exist_ok=True)
    if mode == "install":
        # Download only the missing/broken directions. Do not fetch the index
        # at all for a healthy pack.
        try:
            translate_chain(root, pairs, LANGUAGES[source])
        except EngineError:
            try:
                index = fetch_index()
            except Exception as exc:
                raise EngineError("download_failed", "Cannot reach the language pack server. Check your internet connection and retry.") from exc
            for a, b in pairs:
                install_pair(root, a, b, index)
    elif mode not in ("status", "translate"):
        raise EngineError("invalid_request", "Invalid offline translation request.")
    # All actual health checks and translations run without network access.
    socket.create_connection = block_network
    socket.socket.connect = block_network
    socket.socket.connect_ex = block_network
    result = translate_chain(root, pairs, text if mode == "translate" else LANGUAGES[source])
    return {"ok": True, "ready": True, "translation": result}


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8", errors="backslashreplace")
    try:
        mode, target, source = sys.argv[1:4]
        root = Path(os.environ["WORDTAP_OFFLINE_MODELS"])
        payload = json.load(sys.stdin)
        result = run(mode, target, source, root, payload.get("text", ""))
    except EngineError as exc:
        # Keep user messages actionable; details go to stderr (never subtitle text).
        print(f"{exc.code}: {exc.__cause__ or exc}", file=sys.stderr)
        if exc.__cause__ is not None:
            traceback.print_exception(type(exc.__cause__), exc.__cause__, exc.__cause__.__traceback__, file=sys.stderr)
        result = {"ok": False, "ready": False, "code": exc.code, "error": str(exc)}
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        result = {"ok": False, "ready": False, "code": "engine_failed",
                  "error": "Offline translation engine could not initialize. Test or repair it in Options; reinstall WordTap if it persists."}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
