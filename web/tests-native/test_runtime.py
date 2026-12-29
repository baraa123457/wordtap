import os
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import json
from unittest.mock import patch
from wordtap_native_runtime import make_handler, private_token, InputTooLong

TOKEN = "test-token-not-a-production-secret-1234"


class FakeModel:
    def translate(self, text):
        if text == "too long":
            raise InputTooLong()
        if text == "error":
            raise RuntimeError("sensitive content")
        return "مرحبا"


class TestNativeRuntime(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"WORDTAP_TRANSLATION_NATIVE_TOKEN": TOKEN})
        self.env.start()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler("en", "ar", FakeModel))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.env.stop()

    def post(self, payload=None, token=TOKEN, data=None, content_type="application/json"):
        payload = payload if payload is not None else {"text": "Hello", "source": "en", "target": "ar"}
        headers = {"Content-Type": content_type}
        if token:
            headers["Authorization"] = "Bearer " + token
        req = Request(self.url, data=json.dumps(payload).encode() if data is None else data,
                      headers=headers, method="POST")
        try:
            with urlopen(req, timeout=5) as res:
                return res.status, json.load(res)
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def test_inference(self):
        status, response = self.post()
        self.assertEqual(status, 200)
        self.assertEqual(response["translation"], "مرحبا")
        self.assertEqual(response["engine"], "opus-mt-int8")

    def test_auth(self):
        self.assertEqual(self.post(token=None)[0], 401)
        self.assertEqual(self.post(token="wrong")[0], 401)

    def test_language_and_size(self):
        self.assertEqual(self.post({"text":"test","source":"fr","target":"ar"})[0], 422)
        self.assertEqual(self.post({"text":"x"*2001,"source":"en","target":"ar"})[0], 422)
        self.assertEqual(self.post(data=b"x"*16385)[0], 413)
        self.assertEqual(self.post(content_type="text/plain")[0], 415)

    def test_opaque_errors(self):
        self.assertEqual(self.post({"text":"too long","source":"en","target":"ar"})[0], 422)
        status, response = self.post({"text":"error","source":"en","target":"ar"})
        self.assertEqual(status, 503)
        self.assertNotIn("sensitive content", str(response))
        self.assertEqual(self.post()[0], 200)

    def test_shared_auth(self):
        self.assertEqual(private_token({"WORDTAP_TRANSLATION_NATIVE_TOKEN": TOKEN}), TOKEN)
        self.assertEqual(private_token({"CRON_SECRET":"fixture-cron-secret"}),
                         "05ed395887dced34656413b1c68fcb7c8a06ebb979d45a1543808114f95dbe1a")
        self.assertIsNone(private_token({}))


if __name__ == "__main__":
    unittest.main()


