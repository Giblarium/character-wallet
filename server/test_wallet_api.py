#!/usr/bin/env python3
"""Тесты API синхронизации на временной SQLite (stdlib, без внешних зависимостей)."""
import hashlib
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import wallet_api as api

TOKENS = {"elanor": "test-token-elanor", "merrick": "test-token-merrick", "argentos": "test-token-argentos"}


class WalletApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        api.DB_PATH = os.path.join(cls.tmp.name, "wallet.db")
        for profile, token in TOKENS.items():
            os.environ["WALLET_TOKEN_HASH_" + profile.upper()] = hashlib.sha256(token.encode()).hexdigest()
        api.init_db()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), api.WalletHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        cls.thread.start()
        cls.base = "http://127.0.0.1:%d/api/wallet/v1" % cls.port

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)
        cls.tmp.cleanup()

    def request(self, method, path, body=None, token=None, headers=None):
        data = None if body is None else json.dumps(body).encode("utf-8")
        hdrs = {"Content-Type": "application/json"}
        if token:
            hdrs["Authorization"] = "Bearer " + token
        if headers:
            hdrs.update(headers)
        req = urllib.request.Request(self.base + path, data=data, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw) if raw else {}

    def payload(self, profile, marker="v1"):
        return {
            "app": profile,
            "version": 2,
            "wallet": {"version": 2, "wallets": [], "items": [], "marker": marker},
            "sheets": {"3": {"hp": {"current": 10, "max": 10, "temp": 0}, "marker": marker}},
        }

    def test_01_health_and_public_read_404(self):
        status, data = self.request("GET", "/healthz")
        self.assertEqual(status, 200)
        self.assertTrue(data["ok"])
        status, data = self.request("GET", "/characters/elanor")
        self.assertEqual(status, 404)
        self.assertEqual(data["error"], "not_found")

    def test_02_write_requires_token(self):
        p = self.payload("elanor")
        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 0, "payload": p})
        self.assertEqual(status, 401)
        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 0, "payload": p}, token="wrong")
        self.assertEqual(status, 403)
        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 0, "payload": p}, token=TOKENS["merrick"])
        self.assertEqual(status, 403)

    def test_03_create_read_update_and_conflict(self):
        p1 = self.payload("elanor", "first")
        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 0, "payload": p1, "deviceId": "test"}, token=TOKENS["elanor"])
        self.assertEqual(status, 201)
        self.assertEqual(data["revision"], 1)

        status, data = self.request("GET", "/characters/elanor")
        self.assertEqual(status, 200)
        self.assertEqual(data["revision"], 1)
        self.assertEqual(data["payload"]["wallet"]["marker"], "first")
        self.assertEqual(data["payload"]["sheets"]["3"]["marker"], "first")

        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 0, "payload": self.payload("elanor", "stale")}, token=TOKENS["elanor"])
        self.assertEqual(status, 409)
        self.assertEqual(data["current"]["revision"], 1)
        self.assertEqual(data["current"]["payload"]["wallet"]["marker"], "first")

        p2 = self.payload("elanor", "second")
        status, data = self.request("PUT", "/characters/elanor", {"baseRevision": 1, "payload": p2}, token=TOKENS["elanor"])
        self.assertEqual(status, 200)
        self.assertEqual(data["revision"], 2)

        status, data = self.request("GET", "/characters/elanor")
        self.assertEqual(data["revision"], 2)
        self.assertEqual(data["payload"]["wallet"]["marker"], "second")

    def test_04_validation(self):
        bad_app = self.payload("merrick")
        bad_app["app"] = "elanor"
        status, data = self.request("PUT", "/characters/merrick", {"baseRevision": 0, "payload": bad_app}, token=TOKENS["merrick"])
        self.assertEqual(status, 400)
        status, data = self.request("PUT", "/characters/merrick", {"baseRevision": -1, "payload": self.payload("merrick")}, token=TOKENS["merrick"])
        self.assertEqual(status, 400)
        status, data = self.request("GET", "/characters/unknown")
        self.assertEqual(status, 404)
        status, data = self.request("POST", "/characters/merrick", {})
        self.assertEqual(status, 405)

    def test_05_public_read_without_token(self):
        p = self.payload("argentos", "seed")
        status, data = self.request("PUT", "/characters/argentos", {"baseRevision": 0, "payload": p}, token=TOKENS["argentos"])
        self.assertEqual(status, 201)
        status, data = self.request("GET", "/characters/argentos")
        self.assertEqual(status, 200)
        self.assertEqual(data["payload"]["wallet"]["marker"], "seed")


if __name__ == "__main__":
    unittest.main(verbosity=2)
