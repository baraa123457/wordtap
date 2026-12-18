"""Private, authenticated HTTP service; expose only behind your trusted gateway."""
from __future__ import annotations

import hmac
import logging
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from engine import InputTooLong, MAX_CHARS, PAIRS, TranslationEngine

MAX_BODY_BYTES = 16_384
LOGGER = logging.getLogger("wordtap.translation")


class TranslateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    source: Literal["en", "ar"]
    target: Literal["en", "ar"]


def create_app(engine_factory=None, token: str | None = None, concurrency: int | None = None):
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        secret = token if token is not None else os.environ.get("WORDTAP_TRANSLATION_TOKEN", "")
        if len(secret) < 32 or not secret.isascii() or any(c.isspace() for c in secret):
            raise RuntimeError("Set WORDTAP_TRANSLATION_TOKEN to a random ASCII secret of 32+ characters")
        max_jobs = concurrency if concurrency is not None else int(os.environ.get("WORDTAP_MODEL_CONCURRENCY", "1"))
        if not 1 <= max_jobs <= 8:
            raise RuntimeError("WORDTAP_MODEL_CONCURRENCY must be 1–8")
        threads = int(os.environ.get("WORDTAP_MODEL_THREADS", "2"))
        if not 1 <= threads <= 16:
            raise RuntimeError("WORDTAP_MODEL_THREADS must be 1–16")
        factory = engine_factory or (lambda: TranslationEngine(
            Path(os.environ.get("WORDTAP_MODELS_DIR", str(Path(__file__).parent / "models"))),
            threads,
        ))
        app.state.engine = await run_in_threadpool(factory)
        app.state.token = secret
        app.state.slots = threading.BoundedSemaphore(max_jobs)
        yield

    app = FastAPI(title="WordTap Translation Engine", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/healthz")
    async def health():
        return {"ready": True, "languages": ["en", "ar"], "engine": "opus-mt-int8"}

    @app.post("/translate")
    async def translate(request: Request):
        authorization = request.headers.get("authorization", "")
        expected = "Bearer " + request.app.state.token
        if not hmac.compare_digest(authorization.encode("utf-8"), expected.encode("utf-8")):
            raise HTTPException(401, "Unauthorized")
        if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
            raise HTTPException(415, "Expected application/json")
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BODY_BYTES:
                raise HTTPException(413, "Request too large")
            body.extend(chunk)
        try:
            payload = TranslateRequest.model_validate_json(body)
        except ValidationError:
            raise HTTPException(422, "Invalid translation input") from None
        if (payload.source, payload.target) not in PAIRS:
            raise HTTPException(422, "Only en→ar and ar→en are supported")
        slots = request.app.state.slots
        if not slots.acquire(blocking=False):
            raise HTTPException(503, "Translator busy", headers={"Retry-After": "1"})
        try:
            result = await run_in_threadpool(
                request.app.state.engine.translate, payload.text, payload.source, payload.target
            )
            if not result or not result.strip():
                raise RuntimeError("Empty model result")
            return {"translation": result, "source": payload.source, "target": payload.target,
                    "engine": "opus-mt-int8"}
        except InputTooLong:
            raise HTTPException(422, "Input or output exceeds model limit; split the text") from None
        except Exception:
            # Do not log request text, model output, or user credentials.
            LOGGER.error("Model inference failed")
            raise HTTPException(503, "Translation engine unavailable") from None
        finally:
            slots.release()

    return app


app = create_app()
