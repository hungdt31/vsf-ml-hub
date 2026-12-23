from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL DEFAULT '', is_admin INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS pnls (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    private_markers_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, pnl TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS workspace_members (
    workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, user_id));

CREATE TABLE IF NOT EXISTS datasets (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '', row_count INTEGER NOT NULL DEFAULT 0, size_mb REAL NOT NULL DEFAULT 0,
    pii_level TEXT NOT NULL DEFAULT 'none', columns_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS notebooks (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    cells_json TEXT NOT NULL DEFAULT '[]', created_by TEXT NOT NULL, updated_by TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS models (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL,
    framework TEXT NOT NULL, task TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    dataset_id TEXT, notebook_id TEXT, stage TEXT NOT NULL,
    metrics_json TEXT NOT NULL, input_schema_json TEXT NOT NULL, weights_json TEXT NOT NULL,
    created_by TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (workspace_id, name, version));

CREATE TABLE IF NOT EXISTS endpoints (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, model_id TEXT NOT NULL, name TEXT NOT NULL,
    status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS inference_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint_id TEXT NOT NULL, workspace_id TEXT NOT NULL,
    model_id TEXT NOT NULL, user_id TEXT NOT NULL, input_json TEXT NOT NULL, output_json TEXT NOT NULL,
    latency_ms REAL NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL,
    description TEXT NOT NULL, model_id TEXT, source TEXT NOT NULL DEFAULT 'manual',
    status TEXT NOT NULL DEFAULT 'pending', created_by TEXT NOT NULL,
    reviewed_by TEXT, review_comment TEXT, created_at TEXT NOT NULL, reviewed_at TEXT);

CREATE TABLE IF NOT EXISTS copilot_traces (
    trace_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, user_id TEXT NOT NULL,
    prompt_sanitized TEXT NOT NULL, response_text TEXT NOT NULL,
    outcome TEXT NOT NULL, input_rail_status TEXT NOT NULL,
    context_rail_status TEXT NOT NULL DEFAULT 'SKIPPED',
    output_rail_status TEXT NOT NULL,
    blocked_stage TEXT, blocked_category TEXT, model_used TEXT NOT NULL,
    latency_ms REAL NOT NULL DEFAULT 0,
    guardrail_latency_ms REAL NOT NULL DEFAULT 0,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    input_findings_json TEXT NOT NULL DEFAULT '[]',
    context_findings_json TEXT NOT NULL DEFAULT '[]',
    output_findings_json TEXT NOT NULL DEFAULT '[]',
    spans_json TEXT NOT NULL DEFAULT '[]',
    review_label TEXT, reviewed_by TEXT, reviewed_at TEXT,
    created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS guardrail_policies (
    workspace_id TEXT PRIMARY KEY,
    enable_openai_moderation INTEGER NOT NULL DEFAULT 0,
    enable_context_spotlighting INTEGER NOT NULL DEFAULT 1,
    block_competitors INTEGER NOT NULL DEFAULT 1,
    block_off_topic INTEGER NOT NULL DEFAULT 1,
    daily_budget_usd REAL NOT NULL DEFAULT 5.0,
    rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
    updated_by TEXT, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS knowledge_docs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'platform_guide',
    content TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS training_jobs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    dataset_id TEXT,
    notebook_id TEXT,
    framework TEXT NOT NULL,
    environment TEXT NOT NULL DEFAULT 'python-3.12 · sklearn-1.5 · xgboost-2.1',
    hyperparams_json TEXT NOT NULL DEFAULT '{}',
    metrics_json TEXT NOT NULL DEFAULT '{}',
    rai_scorecard_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'succeeded',
    duration_s REAL NOT NULL DEFAULT 12.4,
    registered_model_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS audit_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, workspace_id TEXT, actor_id TEXT NOT NULL, action TEXT NOT NULL,
    detail_json TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def hash_password(password: str, salt: str | None = None) -> str:
    s = salt or secrets.token_hex(12)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), s.encode("utf-8"), 120_000).hex()
    return f"{s}${dk}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    salt, dk = stored_hash.split("$", 1)
    check = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(check, dk)


def _decode(row: sqlite3.Row) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k in row.keys():
        v = row[k]
        if k.endswith("_json"):
            out[k[:-5]] = json.loads(v) if v else None
        else:
            out[k] = v
    return out


class Database:
    """Thin SQLite helper. Columns ending with `_json` are decoded automatically."""

    def __init__(self, path: str, seed: bool = True):
        self.path = path
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        with self._conn() as c:
            c.executescript(SCHEMA)
            cols = {r["name"] for r in c.execute("PRAGMA table_info(users)").fetchall()}
            if "password_hash" not in cols:
                c.execute("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''")
            # Ensure any legacy seeded users without password_hash get default demo password "123456"
            empty_pw = c.execute("SELECT id FROM users WHERE password_hash = ''").fetchall()
            if empty_pw:
                default_h = hash_password("123456")
                for row in empty_pw:
                    c.execute("UPDATE users SET password_hash = ? WHERE id = ?", (default_h, row["id"]))
            # Auto-migrate existing copilot_traces tables with new telemetry/review columns
            t_cols = {r["name"] for r in c.execute("PRAGMA table_info(copilot_traces)").fetchall()}
            migrations = [
                ("context_rail_status", "TEXT NOT NULL DEFAULT 'SKIPPED'"),
                ("guardrail_latency_ms", "REAL NOT NULL DEFAULT 0"),
                ("prompt_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("completion_tokens", "INTEGER NOT NULL DEFAULT 0"),
                ("cost_usd", "REAL NOT NULL DEFAULT 0"),
                ("context_findings_json", "TEXT NOT NULL DEFAULT '[]'"),
                ("review_label", "TEXT"),
                ("reviewed_by", "TEXT"),
                ("reviewed_at", "TEXT"),
            ]
            for col_name, col_def in migrations:
                if col_name not in t_cols:
                    c.execute(f"ALTER TABLE copilot_traces ADD COLUMN {col_name} {col_def}")

            # Auto-migrate ML Lifecycle columns (Datasets, Notebooks, Models, Endpoints)
            ds_cols = {r["name"] for r in c.execute("PRAGMA table_info(datasets)").fetchall()}
            for col_name, col_def in [
                ("version", "TEXT NOT NULL DEFAULT 'v1.0'"),
                ("null_rate_pct", "REAL NOT NULL DEFAULT 0.4"),
                ("freshness", "TEXT NOT NULL DEFAULT 'fresh'"),
            ]:
                if col_name not in ds_cols:
                    c.execute(f"ALTER TABLE datasets ADD COLUMN {col_name} {col_def}")

            nb_cols = {r["name"] for r in c.execute("PRAGMA table_info(notebooks)").fetchall()}
            for col_name, col_def in [
                ("environment", "TEXT NOT NULL DEFAULT 'python-3.12 · sklearn-1.5 · xgboost-2.1'"),
                ("code_version", "INTEGER NOT NULL DEFAULT 1"),
            ]:
                if col_name not in nb_cols:
                    c.execute(f"ALTER TABLE notebooks ADD COLUMN {col_name} {col_def}")

            m_cols = {r["name"] for r in c.execute("PRAGMA table_info(models)").fetchall()}
            for col_name, col_def in [
                ("training_job_id", "TEXT"),
                ("rai_scorecard_json", "TEXT NOT NULL DEFAULT '{}'"),
            ]:
                if col_name not in m_cols:
                    c.execute(f"ALTER TABLE models ADD COLUMN {col_name} {col_def}")

            ep_cols = {r["name"] for r in c.execute("PRAGMA table_info(endpoints)").fetchall()}
            for col_name, col_def in [
                ("previous_model_id", "TEXT"),
                ("canary_pct", "INTEGER NOT NULL DEFAULT 100"),
                ("data_drift_psi", "REAL NOT NULL DEFAULT 0.08"),
                ("error_rate_pct", "REAL NOT NULL DEFAULT 0.12"),
            ]:
                if col_name not in ep_cols:
                    c.execute(f"ALTER TABLE endpoints ADD COLUMN {col_name} {col_def}")
        if seed:
            from app.seed import seed_if_empty, seed_knowledge_if_empty, seed_lifecycle_if_missing, seed_pnls_if_empty

            seed_if_empty(self)
            seed_pnls_if_empty(self)
            seed_knowledge_if_empty(self)
            seed_lifecycle_if_missing(self)

    def create_session(self, user_id: str, ttl_hours: int = 72) -> str:
        token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        exp = now + timedelta(hours=ttl_hours)
        self.run(
            "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)",
            (token, user_id, now.isoformat(timespec="seconds"), exp.isoformat(timespec="seconds")),
        )
        return token

    def get_user_by_token(self, token: str) -> dict[str, Any] | None:
        now = now_iso()
        return self.one(
            "SELECT u.id, u.name, u.email, u.title, u.is_admin, u.created_at "
            "FROM sessions s JOIN users u ON u.id = s.user_id "
            "WHERE s.token = ? AND s.expires_at > ?",
            (token, now),
        )

    def delete_session(self, token: str) -> None:
        self.run("DELETE FROM sessions WHERE token = ?", (token,))

    def get_guardrail_policy(self, workspace_id: str) -> dict[str, Any]:
        row = self.one("SELECT * FROM guardrail_policies WHERE workspace_id = ?", (workspace_id,))
        if not row:
            return {
                "workspace_id": workspace_id,
                "enable_openai_moderation": False,
                "enable_context_spotlighting": True,
                "block_competitors": True,
                "block_off_topic": True,
                "daily_budget_usd": 5.0,
                "rate_limit_per_min": 60,
                "updated_by": None,
                "updated_at": None,
            }
        return {
            "workspace_id": row["workspace_id"],
            "enable_openai_moderation": bool(row["enable_openai_moderation"]),
            "enable_context_spotlighting": bool(row["enable_context_spotlighting"]),
            "block_competitors": bool(row["block_competitors"]),
            "block_off_topic": bool(row["block_off_topic"]),
            "daily_budget_usd": float(row["daily_budget_usd"]),
            "rate_limit_per_min": int(row["rate_limit_per_min"]),
            "updated_by": row["updated_by"],
            "updated_at": row["updated_at"],
        }

    def get_workspace_today_cost(self, workspace_id: str) -> float:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        row = self.one(
            "SELECT COALESCE(SUM(cost_usd), 0.0) AS total FROM copilot_traces WHERE workspace_id = ? AND created_at LIKE ?",
            (workspace_id, f"{today}%"),
        )
        return round(float(row["total"] if row else 0.0), 6)

    def _conn(self) -> sqlite3.Connection:
        c = sqlite3.connect(self.path, timeout=30, check_same_thread=False)
        c.row_factory = sqlite3.Row
        return c

    def all(self, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
        with self._lock, self._conn() as c:
            return [_decode(r) for r in c.execute(sql, params).fetchall()]

    def one(self, sql: str, params: tuple = ()) -> dict[str, Any] | None:
        with self._lock, self._conn() as c:
            r = c.execute(sql, params).fetchone()
            return _decode(r) if r else None

    def run(self, sql: str, params: tuple = ()) -> int:
        with self._lock, self._conn() as c:
            return c.execute(sql, params).rowcount

    # --- Append-only audit log with SHA-256 hash chain (non-repudiation) ---
    def audit(self, actor_id: str, action: str, detail: dict[str, Any], workspace_id: str | None = None) -> None:
        with self._lock, self._conn() as c:
            row = c.execute("SELECT hash FROM audit_log ORDER BY seq DESC LIMIT 1").fetchone()
            prev = row["hash"] if row else "0" * 64
            ts = now_iso()
            detail_s = json.dumps(detail, sort_keys=True, ensure_ascii=False)
            h = hashlib.sha256(f"{prev}|{workspace_id}|{actor_id}|{action}|{detail_s}|{ts}".encode()).hexdigest()
            c.execute(
                "INSERT INTO audit_log (workspace_id, actor_id, action, detail_json, prev_hash, hash, created_at) "
                "VALUES (?,?,?,?,?,?,?)",
                (workspace_id, actor_id, action, detail_s, prev, h, ts),
            )

    def verify_audit_chain(self) -> dict[str, Any]:
        with self._lock, self._conn() as c:
            rows = c.execute("SELECT * FROM audit_log ORDER BY seq").fetchall()
        prev = "0" * 64
        for r in rows:
            expect = hashlib.sha256(
                f"{prev}|{r['workspace_id']}|{r['actor_id']}|{r['action']}|{r['detail_json']}|{r['created_at']}".encode()
            ).hexdigest()
            if r["prev_hash"] != prev or r["hash"] != expect:
                return {"valid": False, "checked": len(rows), "broken_at": r["seq"]}
            prev = r["hash"]
        return {"valid": True, "checked": len(rows), "head": prev}
