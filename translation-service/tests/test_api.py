import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import create_app
from engine import InputTooLong

TOKEN = "test-token-not-a-production-secret-1234"


class FakeEngine:
    def translate(self, text, source, target):
        if text == "too long":
            raise InputTooLong()
        if text == "error":
            raise RuntimeError("private payload")
        return "مرحبا" if target == "ar" else "Hello"


class TranslationApiTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(FakeEngine, token=TOKEN, concurrency=1)
        self.client = TestClient(self.app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.auth = {"Authorization": f"Bearer {TOKEN}"}

    def post(self, text="Hello", source="en", target="ar", headers=None):
        return self.client.post("/translate", json={"text": text, "source": source, "target": target},
                                headers=self.auth if headers is None else headers)

    def test_health(self):
        self.assertTrue(self.client.get("/healthz").json()["ready"])

    def test_both_directions(self):
        self.assertEqual(self.post().json()["translation"], "مرحبا")
        self.assertEqual(self.post("مرحبا", "ar", "en").json()["translation"], "Hello")

    def test_requires_token(self):
        self.assertEqual(self.post(headers={}).status_code, 401)
        self.assertEqual(self.post(headers={"Authorization": "Bearer wrong"}).status_code, 401)

    def test_invalid_inputs(self):
        for text, src, tgt in [("", "en", "ar"), ("x" * 2001, "en", "ar"),
                               ("hi", "en", "en"), ("bonjour", "fr", "ar"),
                               ("hi", "auto", "ar")]:
            with self.subTest(text=text[:12], src=src, tgt=tgt):
                self.assertEqual(self.post(text, src, tgt).status_code, 422)

    def test_body_limit(self):
        res = self.client.post("/translate", content=b"x" * 16385,
                               headers={**self.auth, "Content-Type": "application/json"})
        self.assertEqual(res.status_code, 413)

    def test_content_type(self):
        self.assertEqual(self.client.post("/translate", content="x", headers=self.auth).status_code, 415)

    def test_engine_errors_are_sanitized(self):
        self.assertEqual(self.post("too long").status_code, 422)
        res = self.post("error")
        self.assertEqual(res.status_code, 503)
        self.assertNotIn("private payload", res.text)
        self.assertEqual(self.post().status_code, 200)

    def test_busy_rejected(self):
        slot = self.app.state.slots
        slot.acquire()
        try:
            self.assertEqual(self.post().status_code, 503)
        finally:
            slot.release()

    def test_startup_fails_without_secret(self):
        with patch.dict(os.environ, {"WORDTAP_TRANSLATION_TOKEN": ""}):
            with self.assertRaises(RuntimeError):
                with TestClient(create_app(FakeEngine)):
                    pass


if __name__ == "__main__":
    unittest.main()
