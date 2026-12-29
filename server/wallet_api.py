#!/usr/bin/env python3
"""Синхронизация листов character-wallet с SQLite на VPS.

Чтение публичное: GET /api/wallet/v1/characters/<profile>.
Запись только с Bearer-токеном профиля: PUT /api/wallet/v1/characters/<profile>.
"""
import hashlib
import hmac
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

PROFILES = ("elanor", "merrick", "argentos")
DB_PATH = os.environ.get("WALLET_DB", "/var/lib/character-wallet/wallet.db")
HOST = os.environ.get("WALLET_HOST", "127.0.0.1")
PORT = int(os.environ.get("WALLET_PORT", "5081"))
MAX_BODY = int(os.environ.get("WALLET_MAX_BODY", str(512 * 1024)))
MAX_PAYLOAD = int(os.environ.get("WALLET_MAX_PAYLOAD", str(384 * 1024)))
PREVIEW_LIMIT = 60


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def token_hash(profile):
    return os.environ.get("WALLET_TOKEN_HASH_" + profile.upper(), "")


def token_ok(profile, token):
    expected = token_hash(profile)
    if not expected or not token:
        return False
    actual = hashlib.sha256(token.encode("utf-8")).hexdigest()
    return hmac.compare_digest(actual, expected)


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=5, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def init_db():
    parent = os.path.dirname(os.path.abspath(DB_PATH))
    os.makedirs(parent, exist_ok=True)
    conn = connect()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS character_state (
              profile TEXT PRIMARY KEY,
              payload TEXT NOT NULL,
              revision INTEGER NOT NULL,
              updated_at TEXT NOT NULL,
              updated_by TEXT
            );
            CREATE TABLE IF NOT EXISTS character_revision (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              profile TEXT NOT NULL,
              revision INTEGER NOT NULL,
              payload TEXT NOT NULL,
              created_at TEXT NOT NULL,
              device_id TEXT,
              note TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_character_revision_profile
              ON character_revision (profile, revision);
            """
        )
    finally:
        conn.close()


def validate_payload(profile, payload):
    if not isinstance(payload, dict):
        return "payload must be an object"
    if payload.get("app") != profile:
        return "payload.app must be " + profile
    if not isinstance(payload.get("sheets"), dict):
        return "payload.sheets must be an object"
    if not isinstance(payload.get("wallet"), dict):
        return "payload.wallet must be an object"
    size = len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if size > MAX_PAYLOAD:
        return "payload too large"
    return ""


class WalletHandler(BaseHTTPRequestHandler):
    server_version = "CharacterWalletSync/1.0"
    protocol_version = "HTTP/1.1"

    def _send_json(self, status, obj, extra_headers=None):
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length_raw = self.headers.get("Content-Length")
        if length_raw is None:
            return None, "missing Content-Length"
        try:
            length = int(length_raw)
        except ValueError:
            return None, "invalid Content-Length"
        if length < 0:
            return None, "invalid Content-Length"
        if length > MAX_BODY:
            return None, "request body too large"
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "invalid JSON"
        if not isinstance(data, dict):
            return None, "JSON body must be an object"
        return data, ""

    def _path_profile(self, path):
        prefix = "/api/wallet/v1/characters/"
        if not path.startswith(prefix):
            return None
        rest = path[len(prefix):]
        if "/" in rest or not rest:
            return None
        return rest

    def _bearer(self):
        value = self.headers.get("Authorization", "")
        if not value.startswith("Bearer "):
            return ""
        return value[7:].strip()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/wallet/v1/healthz":
            try:
                conn = connect()
                try:
                    conn.execute("SELECT 1").fetchone()
                finally:
                    conn.close()
            except sqlite3.Error:
                self._send_json(503, {"ok": False, "error": "db_unavailable"})
                return
            self._send_json(200, {"ok": True, "service": "character-wallet-sync"})
            return

        profile = self._path_profile(path)
        if not profile or profile not in PROFILES:
            self._send_json(404, {"error": "not_found"})
            return
        conn = connect()
        try:
            row = conn.execute(
                "SELECT profile, payload, revision, updated_at FROM character_state WHERE profile = ?",
                (profile,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            self._send_json(404, {"error": "not_found", "profile": profile})
            return
        try:
            payload = json.loads(row["payload"])
        except json.JSONDecodeError:
            self._send_json(500, {"error": "corrupt_state"})
            return
        self._send_json(
            200,
            {
                "profile": profile,
                "revision": row["revision"],
                "updatedAt": row["updated_at"],
                "payload": payload,
            },
        )

    def do_PUT(self):
        path = urlparse(self.path).path
        profile = self._path_profile(path)
        if not profile or profile not in PROFILES:
            self._send_json(404, {"error": "not_found"})
            return

        token = self._bearer()
        if not token:
            self._send_json(401, {"error": "unauthorized"}, {"WWW-Authenticate": "Bearer"})
            return
        if not token_hash(profile):
            self._send_json(500, {"error": "token_not_configured"})
            return
        if not token_ok(profile, token):
            self._send_json(403, {"error": "forbidden"})
            return

        body, err = self._read_json()
        if err:
            status = 413 if "too large" in err else 400
            self._send_json(status, {"error": err})
            return
        base = body.get("baseRevision")
        if not isinstance(base, int) or isinstance(base, bool) or base < 0:
            self._send_json(400, {"error": "baseRevision must be a non-negative integer"})
            return
        payload = body.get("payload")
        err = validate_payload(profile, payload)
        if err:
            self._send_json(400, {"error": err})
            return
        device_id = body.get("deviceId")
        if device_id is not None:
            if not isinstance(device_id, str) or len(device_id) > 128:
                self._send_json(400, {"error": "invalid deviceId"})
                return
        payload_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))

        conn = connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT profile, payload, revision, updated_at FROM character_state WHERE profile = ?",
                (profile,),
            ).fetchone()
            current = row["revision"] if row else 0
            if base != current:
                current_obj = None
                if row:
                    current_obj = {
                        "profile": profile,
                        "revision": row["revision"],
                        "updatedAt": row["updated_at"],
                        "payload": json.loads(row["payload"]),
                    }
                conn.execute("ROLLBACK")
                self._send_json(409, {"error": "conflict", "current": current_obj})
                return
            new_rev = current + 1
            ts = now_iso()
            if row:
                conn.execute(
                    "UPDATE character_state SET payload=?, revision=?, updated_at=?, updated_by=? WHERE profile=?",
                    (payload_text, new_rev, ts, device_id, profile),
                )
            else:
                conn.execute(
                    "INSERT INTO character_state(profile, payload, revision, updated_at, updated_by) VALUES(?,?,?,?,?)",
                    (profile, payload_text, new_rev, ts, device_id),
                )
            try:
                note = body.get("note")
                if not isinstance(note, str):
                    note = ""
                conn.execute(
                    "INSERT INTO character_revision(profile, revision, payload, created_at, device_id, note) VALUES(?,?,?,?,?,?)",
                    (profile, new_rev, payload_text, ts, device_id, note[:500]),
                )
            except sqlite3.Error:
                pass
            conn.execute("COMMIT")
            self._send_json(
                200 if row else 201,
                {"profile": profile, "revision": new_rev, "updatedAt": ts},
            )
        except sqlite3.Error as exc:
            try:
                conn.execute("ROLLBACK")
            except sqlite3.Error:
                pass
            self.log_error("sqlite error: %s", exc)
            self._send_json(500, {"error": "db_error"})
        finally:
            conn.close()

    def _method_not_allowed(self):
        self._send_json(405, {"error": "method_not_allowed"}, {"Allow": "GET, PUT"})

    def do_POST(self):
        self._method_not_allowed()

    def do_DELETE(self):
        self._method_not_allowed()

    def do_PATCH(self):
        self._method_not_allowed()

    def log_message(self, fmt, *args):
        # В journald попадает только короткая строка запроса, без тел и токенов.
        sys.stderr.write("%s - %s\n" % (now_iso(), fmt % args))
        sys.stderr.flush()


def main():
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), WalletHandler)
    sys.stderr.write("character-wallet-sync listening on %s:%s\n" % (HOST, PORT))
    sys.stderr.flush()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
