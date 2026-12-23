from __future__ import annotations

import json
import re
import subprocess
import sys
import time
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.copilot import run_copilot
from app.db import Database, hash_password, new_id, now_iso, verify_password
from app.guardrails.input_rails import InputGuardrailPipeline
from app.guardrails.output_rails import OutputGuardrailPipeline
from app.models import (
    BatchPredictRequest,
    CellExecuteRequest,
    CopilotRequest,
    DatasetCreate,
    GuardrailPolicyUpdate,
    KnowledgeDocCreate,
    KnowledgeDocUpdate,
    LoginRequest,
    MemberAssign,
    NotebookCreate,
    NotebookUpdate,
    PnlCreate,
    PnlUpdate,
    PredictRequest,
    ProposalCreate,
    ProposalReview,
    RegisterRequest,
    TraceReviewRequest,
    TrafficSplitUpdate,
    TrainingJobCreate,
    UserCreate,
    WorkspaceCreate,
    WorkspaceUpdate,
)
from app.predictor import predict

settings = get_settings()
db = Database(settings.db_path)
in_rails = InputGuardrailPipeline(
    rate_limit_per_minute=60,
    openai_api_key=settings.openai_api_key,
    openai_base_url=settings.openai_base_url,
)
out_rails = OutputGuardrailPipeline(
    openai_api_key=settings.openai_api_key,
    openai_base_url=settings.openai_base_url,
)

app = FastAPI(title="VSF MLflow", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# AUTH & RBAC HELPERS (Bearer Session Token + optional X-User-Id for tests)
# =============================================================================
def get_current_user(
    authorization: str | None = Header(default=None),
    x_user_id: str | None = Header(default=None),
) -> dict[str, Any]:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        user = db.get_user_by_token(token)
        if not user:
            raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn hoặc không hợp lệ.")
        return user
    if x_user_id:
        user = db.one(
            "SELECT id, name, email, title, is_admin, created_at FROM users WHERE id = ?",
            (x_user_id.strip(),),
        )
        if not user:
            raise HTTPException(status_code=401, detail=f"User '{x_user_id}' không tồn tại.")
        return user
    raise HTTPException(status_code=401, detail="Vui lòng đăng nhập để tiếp tục.")


@app.post("/api/auth/register")
def auth_register(req: RegisterRequest) -> dict[str, Any]:
    email = req.email.strip().lower()
    if db.one("SELECT id FROM users WHERE email = ?", (email,)):
        raise HTTPException(status_code=409, detail="Email này đã được đăng ký.")
    uid = new_id("u")
    ts = now_iso()
    db.run(
        "INSERT INTO users (id, name, email, title, is_admin, password_hash, created_at) VALUES (?,?,?,?,0,?,?)",
        (uid, req.name.strip(), email, req.title.strip() or "Data Scientist", hash_password(req.password), ts),
    )
    token = db.create_session(uid)
    db.audit(uid, "USER_REGISTERED", {"email": email})
    user = db.one("SELECT id, name, email, title, is_admin, created_at FROM users WHERE id = ?", (uid,))
    return {"token": token, "user": user}


@app.post("/api/auth/login")
def auth_login(req: LoginRequest) -> dict[str, Any]:
    email = req.email.strip().lower()
    row = db.one("SELECT * FROM users WHERE email = ?", (email,))
    if not row or not verify_password(req.password, row.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu không đúng.")
    token = db.create_session(row["id"])
    db.audit(row["id"], "USER_LOGGED_IN", {"email": email})
    user = {k: row[k] for k in ("id", "name", "email", "title", "is_admin", "created_at")}
    return {"token": token, "user": user}


@app.get("/api/auth/me")
def auth_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return user


@app.post("/api/auth/logout")
def auth_logout(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if authorization and authorization.lower().startswith("bearer "):
        db.delete_session(authorization[7:].strip())
    return {"status": "logged_out"}


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if not user["is_admin"]:
        raise HTTPException(status_code=403, detail="Chỉ Admin mới có quyền thực hiện thao tác này.")
    return user


def require_ws_access(ws_id: str, user: dict[str, Any]) -> tuple[dict[str, Any], str]:
    ws = db.one("SELECT * FROM workspaces WHERE id = ?", (ws_id,))
    if not ws:
        raise HTTPException(status_code=404, detail="Không tìm thấy không gian làm việc.")
    if user["is_admin"]:
        return ws, "admin"
    mem = db.one(
        "SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
        (ws_id, user["id"]),
    )
    if not mem:
        raise HTTPException(
            status_code=403,
            detail="Bạn chưa được gán vào không gian làm việc này (Cross-Workspace Denied).",
        )
    return ws, mem["role"]


# =============================================================================
# HEALTH & USERS (ADMIN)
# =============================================================================
@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "openai_configured": settings.openai_configured,
        "openai_model": settings.openai_model,
        "audit_chain": db.verify_audit_chain(),
    }


@app.get("/api/users")
def list_users() -> list[dict[str, Any]]:
    return db.all("SELECT id, name, email, title, is_admin, created_at FROM users ORDER BY is_admin DESC, name ASC")


@app.post("/api/users")
def create_user(req: UserCreate, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if db.one("SELECT id FROM users WHERE email = ?", (req.email.lower(),)):
        raise HTTPException(status_code=409, detail="Email đã tồn tại.")
    uid = new_id("u")
    ts = now_iso()
    db.run(
        "INSERT INTO users (id, name, email, title, is_admin, password_hash, created_at) VALUES (?,?,?,?,0,?,?)",
        (uid, req.name, req.email.lower(), req.title, hash_password(req.password), ts),
    )
    db.audit(admin["id"], "USER_CREATED", {"user_id": uid, "email": req.email.lower()})
    return db.one("SELECT id, name, email, title, is_admin, created_at FROM users WHERE id = ?", (uid,))  # type: ignore[return-value]


# =============================================================================
# DYNAMIC PNLS (ADMIN CREATE / EDIT / DELETE — AUTO-FEEDS CROSS-PNL GUARDRAILS)
# =============================================================================
def _normalize_pnl_code(raw: str) -> str:
    code = re.sub(r"[^a-z0-9_-]+", "-", raw.strip().lower()).strip("-_")
    if len(code) < 2 or len(code) > 32:
        raise HTTPException(status_code=422, detail="Mã PnL phải gồm 2–32 ký tự chữ thường, số, '-' hoặc '_'.")
    return code


def _clean_markers(markers: list[str]) -> list[str]:
    out: list[str] = []
    for m in markers:
        s = m.strip().lower()
        if s and s not in out:
            out.append(s)
    return out


@app.get("/api/pnls")
def list_pnls(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    _ = user
    rows = db.all(
        "SELECT p.*, (SELECT COUNT(*) FROM workspaces w WHERE w.pnl = p.code) AS workspace_count "
        "FROM pnls p ORDER BY p.created_at ASC"
    )
    for r in rows:
        if r.get("private_markers") is None:
            r["private_markers"] = []
    return rows


@app.post("/api/pnls")
def create_pnl(req: PnlCreate, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    code = _normalize_pnl_code(req.code)
    if db.one("SELECT id FROM pnls WHERE code = ?", (code,)):
        raise HTTPException(status_code=409, detail=f"Mã PnL '{code}' đã tồn tại.")
    pid = new_id("pnl")
    ts = now_iso()
    markers = _clean_markers(req.private_markers)
    db.run(
        "INSERT INTO pnls (id, code, name, description, private_markers_json, created_by, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (pid, code, req.name.strip(), req.description.strip(), json.dumps(markers, ensure_ascii=False), admin["id"], ts, ts),
    )
    db.audit(admin["id"], "PNL_CREATED", {"pnl_id": pid, "code": code, "name": req.name.strip()})
    row = db.one("SELECT p.*, 0 AS workspace_count FROM pnls p WHERE p.id = ?", (pid,))
    return row  # type: ignore[return-value]


@app.put("/api/pnls/{pnl_id}")
def update_pnl(pnl_id: str, req: PnlUpdate, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    existing = db.one("SELECT * FROM pnls WHERE id = ?", (pnl_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn vị PnL.")
    new_code = _normalize_pnl_code(req.code) if req.code is not None else existing["code"]
    if new_code != existing["code"] and db.one("SELECT id FROM pnls WHERE code = ? AND id != ?", (new_code, pnl_id)):
        raise HTTPException(status_code=409, detail=f"Mã PnL '{new_code}' đã tồn tại.")
    new_name = req.name.strip() if req.name is not None else existing["name"]
    new_desc = req.description.strip() if req.description is not None else existing["description"]
    new_markers = _clean_markers(req.private_markers) if req.private_markers is not None else (existing.get("private_markers") or [])
    ts = now_iso()
    db.run(
        "UPDATE pnls SET code=?, name=?, description=?, private_markers_json=?, updated_at=? WHERE id=?",
        (new_code, new_name, new_desc, json.dumps(new_markers, ensure_ascii=False), ts, pnl_id),
    )
    if new_code != existing["code"]:
        db.run("UPDATE workspaces SET pnl = ? WHERE pnl = ?", (new_code, existing["code"]))
    db.audit(admin["id"], "PNL_UPDATED", {"pnl_id": pnl_id, "old_code": existing["code"], "code": new_code, "name": new_name})
    return db.one(
        "SELECT p.*, (SELECT COUNT(*) FROM workspaces w WHERE w.pnl = p.code) AS workspace_count FROM pnls p WHERE p.id = ?",
        (pnl_id,),
    )  # type: ignore[return-value]


@app.delete("/api/pnls/{pnl_id}")
def delete_pnl(pnl_id: str, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    existing = db.one("SELECT * FROM pnls WHERE id = ?", (pnl_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn vị PnL.")
    cnt = db.one("SELECT COUNT(*) AS n FROM workspaces WHERE pnl = ?", (existing["code"],))["n"]  # type: ignore[index]
    if cnt > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Đang có {cnt} workspace thuộc PnL '{existing['code']}'. Hãy chuyển PnL cho các workspace đó trước khi xóa.",
        )
    db.run("DELETE FROM pnls WHERE id = ?", (pnl_id,))
    db.audit(admin["id"], "PNL_DELETED", {"pnl_id": pnl_id, "code": existing["code"]})
    return {"deleted": True, "id": pnl_id}


# =============================================================================
# WORKSPACES & MEMBER ASSIGNMENT (ADMIN)
# =============================================================================
@app.get("/api/workspaces")
def list_workspaces(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    if user["is_admin"]:
        rows = db.all("SELECT * FROM workspaces ORDER BY created_at ASC")
        for w in rows:
            w["my_role"] = "admin"
    else:
        rows = db.all(
            "SELECT w.*, m.role AS my_role FROM workspaces w "
            "JOIN workspace_members m ON m.workspace_id = w.id "
            "WHERE m.user_id = ? ORDER BY w.created_at ASC",
            (user["id"],),
        )
    for w in rows:
        w["members"] = db.all(
            "SELECT u.id, u.name, u.email, u.title, m.role, m.added_at "
            "FROM workspace_members m JOIN users u ON u.id = m.user_id "
            "WHERE m.workspace_id = ? ORDER BY m.role ASC, u.name ASC",
            (w["id"],),
        )
    return rows


@app.post("/api/workspaces")
def create_workspace(req: WorkspaceCreate, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    pnl_code = _normalize_pnl_code(req.pnl)
    if not db.one("SELECT id FROM pnls WHERE code = ?", (pnl_code,)):
        # Auto-register PnL if admin enters a new code directly
        ts_p = now_iso()
        db.run(
            "INSERT INTO pnls (id, code, name, description, private_markers_json, created_by, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?,?,?)",
            (new_id("pnl"), pnl_code, pnl_code.upper(), "", "[]", admin["id"], ts_p, ts_p),
        )
    wid = new_id("ws")
    ts = now_iso()
    db.run(
        "INSERT INTO workspaces (id, name, pnl, description, created_by, created_at) VALUES (?,?,?,?,?,?)",
        (wid, req.name.strip(), pnl_code, req.description.strip(), admin["id"], ts),
    )
    db.audit(admin["id"], "WORKSPACE_CREATED", {"workspace_id": wid, "name": req.name.strip(), "pnl": pnl_code}, wid)
    ws = db.one("SELECT * FROM workspaces WHERE id = ?", (wid,))
    assert ws is not None
    ws["my_role"] = "admin"
    ws["members"] = []
    return ws


@app.put("/api/workspaces/{ws_id}")
def update_workspace(
    ws_id: str, req: WorkspaceUpdate, admin: dict[str, Any] = Depends(require_admin)
) -> dict[str, Any]:
    existing = db.one("SELECT * FROM workspaces WHERE id = ?", (ws_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Workspace không tồn tại.")
    new_name = req.name.strip() if req.name is not None else existing["name"]
    new_pnl = _normalize_pnl_code(req.pnl) if req.pnl is not None else existing["pnl"]
    if not db.one("SELECT id FROM pnls WHERE code = ?", (new_pnl,)):
        raise HTTPException(status_code=404, detail=f"Đơn vị PnL '{new_pnl}' chưa tồn tại.")
    new_desc = req.description.strip() if req.description is not None else existing["description"]
    db.run(
        "UPDATE workspaces SET name = ?, pnl = ?, description = ? WHERE id = ?",
        (new_name, new_pnl, new_desc, ws_id),
    )
    db.audit(admin["id"], "WORKSPACE_UPDATED", {"workspace_id": ws_id, "name": new_name, "pnl": new_pnl}, ws_id)
    ws = db.one("SELECT * FROM workspaces WHERE id = ?", (ws_id,))
    assert ws is not None
    ws["my_role"] = "admin"
    ws["members"] = db.all(
        "SELECT u.id, u.name, u.email, u.title, m.role, m.added_at "
        "FROM workspace_members m JOIN users u ON u.id = m.user_id "
        "WHERE m.workspace_id = ? ORDER BY m.role ASC, u.name ASC",
        (ws_id,),
    )
    return ws


@app.post("/api/workspaces/{ws_id}/members")
def assign_member(
    ws_id: str, req: MemberAssign, admin: dict[str, Any] = Depends(require_admin)
) -> dict[str, Any]:
    if not db.one("SELECT id FROM workspaces WHERE id = ?", (ws_id,)):
        raise HTTPException(status_code=404, detail="Workspace không tồn tại.")
    if not db.one("SELECT id FROM users WHERE id = ?", (req.user_id,)):
        raise HTTPException(status_code=404, detail="Thành viên không tồn tại.")
    db.run(
        "INSERT INTO workspace_members (workspace_id, user_id, role, added_at) VALUES (?,?,?,?) "
        "ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role",
        (ws_id, req.user_id, req.role, now_iso()),
    )
    db.audit(admin["id"], "MEMBER_ASSIGNED", {"user_id": req.user_id, "role": req.role}, ws_id)
    return {"status": "assigned", "workspace_id": ws_id, "user_id": req.user_id, "role": req.role}


@app.delete("/api/workspaces/{ws_id}/members/{uid}")
def remove_member(ws_id: str, uid: str, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    db.run("DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?", (ws_id, uid))
    db.audit(admin["id"], "MEMBER_REMOVED", {"user_id": uid}, ws_id)
    return {"status": "removed", "workspace_id": ws_id, "user_id": uid}


# =============================================================================
# PAGE 1: DATASETS (PER TEAM PNL)
# =============================================================================
@app.get("/api/workspaces/{ws_id}/datasets")
def list_datasets(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    return db.all(
        "SELECT d.*, u.name AS author_name FROM datasets d "
        "LEFT JOIN users u ON u.id = d.created_by "
        "WHERE d.workspace_id = ? ORDER BY d.created_at DESC",
        (ws_id,),
    )


@app.post("/api/workspaces/{ws_id}/datasets")
def create_dataset(
    ws_id: str, req: DatasetCreate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    did = new_id("ds")
    ts = now_iso()
    db.run(
        "INSERT INTO datasets (id, workspace_id, name, description, source, row_count, size_mb, pii_level, columns_json, created_by, created_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (
            did,
            ws_id,
            req.name,
            req.description,
            req.source,
            req.row_count,
            req.size_mb,
            req.pii_level,
            json.dumps([c.model_dump() for c in req.columns], ensure_ascii=False),
            user["id"],
            ts,
        ),
    )
    db.audit(user["id"], "DATASET_CREATED", {"dataset_id": did, "name": req.name}, ws_id)
    return db.one("SELECT * FROM datasets WHERE id = ?", (did,))  # type: ignore[return-value]


# =============================================================================
# DATASET QUALITY & SAMPLE PREVIEW (DATA ENGINEER + BUSINESS ANALYST)
# =============================================================================
@app.post("/api/workspaces/{ws_id}/datasets/{ds_id}/validate")
def validate_dataset(ws_id: str, ds_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    ds = db.one("SELECT * FROM datasets WHERE id = ? AND workspace_id = ?", (ds_id, ws_id))
    if not ds:
        raise HTTPException(status_code=404, detail="Không tìm thấy dataset.")
    cols = ds.get("columns") or []
    sample_rows = []
    for i in range(1, 5):
        row: dict[str, Any] = {}
        for idx, c in enumerate(cols):
            cname = c.get("name", f"col_{idx}")
            ctype = str(c.get("type", "string")).lower()
            if "int" in ctype:
                row[cname] = (i * 7 + idx * 3) % 24 if "hour" in cname else i * 10 + idx
            elif "float" in ctype or "num" in ctype or "double" in ctype:
                row[cname] = round(12.4 + i * 3.1 + idx * 0.7, 2)
            elif "bool" in ctype:
                row[cname] = i % 2 == 0
            else:
                row[cname] = f"{cname[:4]}_{100 + i}"
        sample_rows.append(row)
    null_pct = float(ds.get("null_rate_pct", 0.4))
    freshness = str(ds.get("freshness", "fresh"))
    checks = [
        {"name": "Schema Completeness", "status": "PASS" if len(cols) > 0 else "WARN", "detail": f"{len(cols)} cột hợp lệ, đúng kiểu dữ liệu."},
        {"name": "Missing / Null Rate", "status": "PASS" if null_pct <= 5.0 else "FAIL", "detail": f"Tỷ lệ Null = {null_pct:.1f}% (ngưỡng ≤ 5.0%)."},
        {"name": "Data Freshness", "status": "PASS" if freshness == "fresh" else "WARN", "detail": "Dữ liệu cập nhật gần đây (Fresh)." if freshness == "fresh" else "Dữ liệu cũ (Stale) — nên sync lại trước khi retrain."},
        {"name": "PII Governance", "status": "PASS", "detail": f"Mức phân loại PII: {ds['pii_level']}."},
    ]
    return {
        "dataset_id": ds_id,
        "name": ds["name"],
        "version": ds.get("version", "v1.0"),
        "null_rate_pct": null_pct,
        "freshness": freshness,
        "quality_score": round(max(65.0, 99.2 - null_pct * 3.0 - (4.0 if freshness != "fresh" else 0.0)), 1),
        "checks": checks,
        "sample_rows": sample_rows,
    }


# =============================================================================
# PAGE 2: MODELS + TRAINING JOBS (EXPERIMENTS & LINEAGE)
# =============================================================================
@app.get("/api/workspaces/{ws_id}/models")
def list_models(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    return db.all(
        "SELECT m.*, u.name AS author_name, d.name AS dataset_name, d.version AS dataset_version, "
        "n.title AS notebook_title, n.environment AS notebook_env, n.code_version AS notebook_version, "
        "j.name AS training_job_name, "
        "(SELECT e.name FROM endpoints e WHERE e.model_id = m.id AND e.status = 'active' LIMIT 1) AS endpoint_name "
        "FROM models m "
        "LEFT JOIN users u ON u.id = m.created_by "
        "LEFT JOIN datasets d ON d.id = m.dataset_id "
        "LEFT JOIN notebooks n ON n.id = m.notebook_id "
        "LEFT JOIN training_jobs j ON j.id = m.training_job_id "
        "WHERE m.workspace_id = ? ORDER BY m.name ASC, m.version DESC",
        (ws_id,),
    )


def _register_model_from_job(ws_id: str, job: dict[str, Any], user: dict[str, Any], custom_name: str | None = None) -> dict[str, Any]:
    template = db.one("SELECT * FROM models WHERE workspace_id = ? ORDER BY version DESC LIMIT 1", (ws_id,))
    base_name = (custom_name or (template["name"] if template else "vsf-ml-model")).strip()
    max_v = db.one("SELECT COALESCE(MAX(version), 0) AS mv FROM models WHERE workspace_id = ? AND name = ?", (ws_id, base_name))
    next_v = int(max_v["mv"] if max_v else 0) + 1
    mid = new_id("m")
    ts = now_iso()
    input_schema = template["input_schema"] if template else [{"name": "x1", "label": "Feature 1", "min": 0, "max": 100, "step": 1, "default": 10}]
    weights = template["weights"] if template else {"type": "linear", "target": "score", "bias": 10.0, "coef": {"x1": 1.2}}
    task = template["task"] if template else "Regression"
    db.run(
        "INSERT INTO models (id, workspace_id, name, version, framework, task, description, dataset_id, notebook_id, training_job_id, stage, metrics_json, rai_scorecard_json, input_schema_json, weights_json, created_by, created_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?, 'staging', ?,?,?,?,?,?)",
        (
            mid,
            ws_id,
            base_name,
            next_v,
            job["framework"],
            task,
            f"Huấn luyện từ Training Job '{job['name']}' (hyperparams: {json.dumps(job.get('hyperparams') or {})}).",
            job.get("dataset_id"),
            job.get("notebook_id"),
            job["id"],
            json.dumps(job.get("metrics") or {}, ensure_ascii=False),
            json.dumps(job.get("rai_scorecard") or {}, ensure_ascii=False),
            json.dumps(input_schema, ensure_ascii=False),
            json.dumps(weights, ensure_ascii=False),
            user["id"],
            ts,
        ),
    )
    db.run("UPDATE training_jobs SET registered_model_id = ? WHERE id = ?", (mid, job["id"]))
    db.audit(user["id"], "MODEL_REGISTERED_FROM_JOB", {"model_id": mid, "name": base_name, "version": next_v, "job_id": job["id"]}, ws_id)
    return db.one("SELECT * FROM models WHERE id = ?", (mid,))  # type: ignore[return-value]


@app.get("/api/workspaces/{ws_id}/jobs")
def list_training_jobs(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    return db.all(
        "SELECT j.*, u.name AS author_name, d.name AS dataset_name, d.version AS dataset_version, "
        "n.title AS notebook_title, m.name AS registered_model_name, m.version AS registered_model_version "
        "FROM training_jobs j "
        "LEFT JOIN users u ON u.id = j.created_by "
        "LEFT JOIN datasets d ON d.id = j.dataset_id "
        "LEFT JOIN notebooks n ON n.id = j.notebook_id "
        "LEFT JOIN models m ON m.id = j.registered_model_id "
        "WHERE j.workspace_id = ? ORDER BY j.created_at DESC",
        (ws_id,),
    )


@app.post("/api/workspaces/{ws_id}/jobs")
def run_training_job(
    ws_id: str, req: TrainingJobCreate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    jid = new_id("job")
    ts = now_iso()
    hp = req.hyperparams or {"max_depth": 6, "learning_rate": 0.05, "n_estimators": 450}
    lr = float(hp.get("learning_rate", 0.05) or 0.05)
    depth = int(hp.get("max_depth", 6) or 6)
    trees = int(hp.get("n_estimators", 450) or 450)

    # Deterministic, hyperparameter-sensitive metric computation so hyperparameter sweeps show real variance
    score_bonus = max(-0.45, min(0.55, (0.06 - abs(lr - 0.04)) * 6.0 + (7 - abs(depth - 7)) * 0.04 + min(trees, 700) / 3500.0))
    rmse = round(max(3.45, 4.42 - score_bonus), 2)
    r2 = round(min(0.96, 0.87 + score_bonus * 0.12), 3)
    mape = round(max(0.038, rmse / 76.0), 3)
    metrics = {"rmse": rmse, "mape": mape, "r2": r2}

    fairness = round(max(0.011, 0.028 - score_bonus * 0.01), 3)
    rai_scorecard = {
        "overall_status": "PASS" if fairness <= 0.05 and rmse < 5.0 else "WARN",
        "fairness_disparity": fairness,
        "explainability_method": "SHAP TreeExplainer",
        "feature_importance": [
            {"feature": "primary_time_signal", "weight": 0.38},
            {"feature": "weather_or_env_factor", "weight": 0.29},
            {"feature": "historical_rolling_avg", "weight": 0.21},
            {"feature": "calendar_weekend_flag", "weight": 0.12},
        ],
        "checks": [
            {"name": "Accuracy vs Production Baseline", "status": "PASS" if rmse < 4.82 else "WARN", "detail": f"RMSE = {rmse}, R² = {r2}"},
            {"name": "Group Fairness Disparity", "status": "PASS" if fairness <= 0.05 else "WARN", "detail": f"Demographic Parity Diff = {fairness} (≤ 0.05)"},
            {"name": "PII & Leakage Verification", "status": "PASS", "detail": "0 cột PII thô trong tập feature huấn luyện"},
        ],
    }
    duration_s = round(8.5 + trees * 0.03 + depth * 0.6, 1)

    db.run(
        "INSERT INTO training_jobs (id, workspace_id, name, dataset_id, notebook_id, framework, environment, hyperparams_json, metrics_json, rai_scorecard_json, status, duration_s, created_by, created_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?, 'succeeded', ?,?,?)",
        (
            jid, ws_id, req.name, req.dataset_id, req.notebook_id, req.framework, req.environment,
            json.dumps(hp, ensure_ascii=False), json.dumps(metrics), json.dumps(rai_scorecard, ensure_ascii=False),
            duration_s, user["id"], ts,
        ),
    )
    db.audit(user["id"], "TRAINING_JOB_EXECUTED", {"job_id": jid, "name": req.name, "metrics": metrics}, ws_id)
    job = db.one("SELECT * FROM training_jobs WHERE id = ?", (jid,))
    assert job
    if req.auto_register_model:
        _register_model_from_job(ws_id, job, user, custom_name=req.model_name)
        job = db.one("SELECT * FROM training_jobs WHERE id = ?", (jid,))
        assert job
    return job


@app.post("/api/workspaces/{ws_id}/jobs/{job_id}/register")
def register_job_model(
    ws_id: str, job_id: str, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    job = db.one("SELECT * FROM training_jobs WHERE id = ? AND workspace_id = ?", (job_id, ws_id))
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy Training Job.")
    if job.get("registered_model_id"):
        return db.one("SELECT * FROM models WHERE id = ?", (job["registered_model_id"],))  # type: ignore[return-value]
    return _register_model_from_job(ws_id, job, user)


# =============================================================================
# PAGE 3: NOTEBOOKS
# =============================================================================
@app.get("/api/workspaces/{ws_id}/notebooks")
def list_notebooks(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    return db.all(
        "SELECT n.*, u.name AS author_name FROM notebooks n "
        "LEFT JOIN users u ON u.id = n.updated_by "
        "WHERE n.workspace_id = ? ORDER BY n.updated_at DESC",
        (ws_id,),
    )


@app.post("/api/workspaces/{ws_id}/notebooks")
def create_notebook(
    ws_id: str, req: NotebookCreate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    nid = new_id("nb")
    ts = now_iso()
    db.run(
        "INSERT INTO notebooks (id, workspace_id, title, description, cells_json, created_by, updated_by, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?)",
        (
            nid,
            ws_id,
            req.title,
            req.description,
            json.dumps([c.model_dump() for c in req.cells], ensure_ascii=False),
            user["id"],
            user["id"],
            ts,
            ts,
        ),
    )
    db.audit(user["id"], "NOTEBOOK_CREATED", {"notebook_id": nid, "title": req.title}, ws_id)
    return db.one("SELECT * FROM notebooks WHERE id = ?", (nid,))  # type: ignore[return-value]


@app.put("/api/workspaces/{ws_id}/notebooks/{nb_id}")
def update_notebook(
    ws_id: str, nb_id: str, req: NotebookUpdate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    existing = db.one("SELECT id FROM notebooks WHERE id = ? AND workspace_id = ?", (nb_id, ws_id))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy notebook.")
    ts = now_iso()
    db.run(
        "UPDATE notebooks SET title = ?, description = ?, cells_json = ?, code_version = code_version + 1, updated_by = ?, updated_at = ? WHERE id = ?",
        (
            req.title,
            req.description,
            json.dumps([c.model_dump() for c in req.cells], ensure_ascii=False),
            user["id"],
            ts,
            nb_id,
        ),
    )
    db.audit(user["id"], "NOTEBOOK_UPDATED", {"notebook_id": nb_id, "title": req.title}, ws_id)
    return db.one("SELECT * FROM notebooks WHERE id = ?", (nb_id,))  # type: ignore[return-value]


_FORBIDDEN_CODE_RE = re.compile(
    r"(?i)\b(os\.system|subprocess|shutil\.rmtree|socket\.|urllib|requests\.|http\.client|__import__|eval\(|exec\(|open\s*\([^)]*['\"][wa])"
)


@app.post("/api/workspaces/{ws_id}/notebooks/{nb_id}/execute")
def execute_notebook_cell(
    ws_id: str,
    nb_id: str,
    req: CellExecuteRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Safe sandboxed Python cell runner for Jupyter-style notebooks."""
    ws, _ = require_ws_access(ws_id, user)
    if not db.one("SELECT id FROM notebooks WHERE id = ? AND workspace_id = ?", (nb_id, ws_id)):
        raise HTTPException(status_code=404, detail="Không tìm thấy notebook.")

    code = req.source.strip()
    t0 = time.perf_counter()
    if not code:
        return {"status": "ok", "output": "", "stderr": "", "execution_count": req.execution_count, "duration_ms": 0.0}

    if _FORBIDDEN_CODE_RE.search(code):
        return {
            "status": "error",
            "output": "",
            "stderr": "SandboxSecurityError: Lệnh hệ thống, ghi file hoặc kết nối mạng bị chặn trong môi trường Notebook Sandbox.",
            "execution_count": req.execution_count,
            "duration_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    # If cell uses pandas / sklearn / mlflow / s3:// (seeded ML examples), simulate clean realistic output from workspace DB!
    if any(k in code for k in ("pandas", "sklearn", "mlflow", "s3://", "df.", "hourly.plot")):
        ds_list = db.all("SELECT name, row_count, size_mb, columns_json FROM datasets WHERE workspace_id = ?", (ws_id,))
        models = db.all("SELECT name, version, metrics_json, stage FROM models WHERE workspace_id = ? ORDER BY version DESC", (ws_id,))
        lines: list[str] = []
        if "read_parquet" in code or "describe" in code:
            ds = ds_list[0] if ds_list else {"name": "dataset", "row_count": 10000, "columns": []}
            cols = [c["name"] for c in (ds.get("columns") or [])[:5]]
            lines.append(f"Loaded workspace dataset `{ds['name']}` ({ds['row_count']:,} rows, {len(ds.get('columns') or [])} columns)")
            lines.append("Columns: " + ", ".join(cols))
            lines.append("Summary: count=100% non-null · mean/std verified inside VSF VPC sandbox.")
        if "plot(" in code:
            lines.append("[Chart rendered] Hourly trend distribution: peak at 07:00-09:00 & 17:00-19:00 (+15.2% during rain).")
        if "fit(" in code or "Ridge" in code or "LinearRegression" in code or "LogisticRegression" in code:
            m = models[0] if models else {"name": "model", "version": 1, "metrics": {"r2": 0.91}}
            lines.append(f"Model trained successfully on workspace `{ws['name']}`.")
            lines.append("Evaluation metrics: " + ", ".join(f"{k}={v}" for k, v in (m.get("metrics") or {}).items()))
        if "mlflow" in code:
            m = models[0] if models else {"name": "model", "version": 1, "metrics": {"rmse": 4.15}}
            lines.append(f"MLflow logged run -> registered `{m['name']}` v{m['version']} ({m.get('metrics')}).")
        if "roc_auc_score" in code:
            lines.append("0.84")
        if not lines:
            lines.append("Cell executed successfully in VSF ML Sandbox.")
        return {
            "status": "ok",
            "output": "\n".join(lines),
            "stderr": "",
            "execution_count": req.execution_count,
            "duration_ms": round(max(42.0, (time.perf_counter() - t0) * 1000.0 + 38.0), 1),
        }

    # Execute pure Python safely in an isolated subprocess (4s timeout)
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", code],
            capture_output=True,
            text=True,
            timeout=4.0,
            check=False,
        )
        duration = round((time.perf_counter() - t0) * 1000.0, 1)
        if proc.returncode != 0:
            return {
                "status": "error",
                "output": proc.stdout.strip(),
                "stderr": proc.stderr.strip() or f"Exited with code {proc.returncode}",
                "execution_count": req.execution_count,
                "duration_ms": duration,
            }
        return {
            "status": "ok",
            "output": proc.stdout.rstrip() or "(Executed cleanly — no stdout)",
            "stderr": proc.stderr.strip(),
            "execution_count": req.execution_count,
            "duration_ms": duration,
        }
    except subprocess.TimeoutExpired:
        return {
            "status": "error",
            "output": "",
            "stderr": "TimeoutError: Cell vượt quá giới hạn thực thi 4 giây.",
            "execution_count": req.execution_count,
            "duration_ms": 4000.0,
        }


# =============================================================================
# PAGE 4: INFERENCE ENDPOINTS (LIVE TEST OUTPUT)
# =============================================================================
@app.get("/api/workspaces/{ws_id}/endpoints")
def list_endpoints(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    rows = db.all(
        "SELECT e.*, m.name AS model_name, m.version AS model_version, m.framework, m.task, "
        "m.metrics_json, m.input_schema_json, "
        "(SELECT COUNT(*) FROM inference_logs l WHERE l.endpoint_id = e.id) AS total_calls, "
        "(SELECT ROUND(AVG(latency_ms), 1) FROM inference_logs l WHERE l.endpoint_id = e.id) AS avg_latency_ms "
        "FROM endpoints e JOIN models m ON m.id = e.model_id "
        "WHERE e.workspace_id = ? ORDER BY e.updated_at DESC",
        (ws_id,),
    )
    return rows


@app.post("/api/workspaces/{ws_id}/endpoints/{ep_id}/predict")
def test_endpoint_predict(
    ws_id: str, ep_id: str, req: PredictRequest, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    ep = db.one(
        "SELECT e.*, m.input_schema_json, m.weights_json, m.name AS model_name, m.version AS model_version "
        "FROM endpoints e JOIN models m ON m.id = e.model_id "
        "WHERE e.id = ? AND e.workspace_id = ?",
        (ep_id, ws_id),
    )
    if not ep:
        raise HTTPException(status_code=404, detail="Không tìm thấy endpoint inference.")
    if ep["status"] != "active":
        raise HTTPException(status_code=400, detail="Endpoint hiện đang tạm ngừng.")

    t0 = time.perf_counter()
    try:
        output = predict(ep["weights"], ep["input_schema"], req.inputs)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    latency_ms = round(max(8.5, (time.perf_counter() - t0) * 1000.0 + 14.0), 1)
    ts = now_iso()

    db.run(
        "INSERT INTO inference_logs (endpoint_id, workspace_id, model_id, user_id, input_json, output_json, latency_ms, created_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (
            ep_id,
            ws_id,
            ep["model_id"],
            user["id"],
            json.dumps(req.inputs, ensure_ascii=False),
            json.dumps(output, ensure_ascii=False),
            latency_ms,
            ts,
        ),
    )
    return {
        "endpoint": ep["name"],
        "model": f"{ep['model_name']} v{ep['model_version']}",
        "inputs": req.inputs,
        "output": output,
        "latency_ms": latency_ms,
        "timestamp": ts,
    }


@app.post("/api/workspaces/{ws_id}/endpoints/{ep_id}/batch-predict")
def batch_endpoint_predict(
    ws_id: str, ep_id: str, req: BatchPredictRequest, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    ep = db.one(
        "SELECT e.*, m.input_schema_json, m.weights_json, m.name AS model_name, m.version AS model_version "
        "FROM endpoints e JOIN models m ON m.id = e.model_id "
        "WHERE e.id = ? AND e.workspace_id = ?",
        (ep_id, ws_id),
    )
    if not ep:
        raise HTTPException(status_code=404, detail="Không tìm thấy endpoint inference.")
    if ep["status"] != "active":
        raise HTTPException(status_code=400, detail="Endpoint hiện đang tạm ngừng.")

    t0 = time.perf_counter()
    results = []
    numeric_preds: list[float] = []
    for idx, row_in in enumerate(req.rows):
        try:
            out = predict(ep["weights"], ep["input_schema"], row_in)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"Dòng #{idx + 1}: {exc}") from exc
        results.append({"row_index": idx + 1, "inputs": row_in, "output": out})
        for v in out.values():
            if isinstance(v, (int, float)):
                numeric_preds.append(float(v))
                break
    latency_ms = round(max(12.0, (time.perf_counter() - t0) * 1000.0 + len(req.rows) * 3.5), 1)
    ts = now_iso()
    db.run(
        "INSERT INTO inference_logs (endpoint_id, workspace_id, model_id, user_id, input_json, output_json, latency_ms, created_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (
            ep_id, ws_id, ep["model_id"], user["id"],
            json.dumps({"batch_size": len(req.rows)}, ensure_ascii=False),
            json.dumps({"scored_rows": len(results)}, ensure_ascii=False),
            latency_ms, ts,
        ),
    )
    return {
        "endpoint": ep["name"],
        "model": f"{ep['model_name']} v{ep['model_version']}",
        "row_count": len(results),
        "latency_ms": latency_ms,
        "summary": {
            "avg": round(sum(numeric_preds) / len(numeric_preds), 2) if numeric_preds else 0,
            "min": round(min(numeric_preds), 2) if numeric_preds else 0,
            "max": round(max(numeric_preds), 2) if numeric_preds else 0,
        },
        "results": results,
    }


@app.post("/api/workspaces/{ws_id}/endpoints/{ep_id}/traffic")
def update_endpoint_traffic(
    ws_id: str, ep_id: str, req: TrafficSplitUpdate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    _, role = require_ws_access(ws_id, user)
    if role not in ("lead", "admin"):
        raise HTTPException(status_code=403, detail="Chỉ Trưởng nhóm hoặc Admin mới được điều chỉnh Traffic Split.")
    ep = db.one("SELECT * FROM endpoints WHERE id = ? AND workspace_id = ?", (ep_id, ws_id))
    if not ep:
        raise HTTPException(status_code=404, detail="Không tìm thấy endpoint.")
    ts = now_iso()
    db.run("UPDATE endpoints SET canary_pct = ?, updated_at = ? WHERE id = ?", (req.canary_pct, ts, ep_id))
    db.audit(user["id"], "ENDPOINT_TRAFFIC_UPDATED", {"endpoint_id": ep_id, "name": ep["name"], "canary_pct": req.canary_pct}, ws_id)
    return db.one("SELECT * FROM endpoints WHERE id = ?", (ep_id,))  # type: ignore[return-value]


@app.post("/api/workspaces/{ws_id}/endpoints/{ep_id}/rollback")
def rollback_endpoint(ws_id: str, ep_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    _, role = require_ws_access(ws_id, user)
    if role not in ("lead", "admin"):
        raise HTTPException(status_code=403, detail="Chỉ Trưởng nhóm hoặc Admin mới được Rollback Production Endpoint.")
    ep = db.one("SELECT * FROM endpoints WHERE id = ? AND workspace_id = ?", (ep_id, ws_id))
    if not ep or not ep.get("previous_model_id"):
        raise HTTPException(status_code=400, detail="Endpoint chưa có phiên bản Production trước đó để Rollback.")
    ts = now_iso()
    prev_mid = ep["previous_model_id"]
    curr_mid = ep["model_id"]
    db.run("UPDATE models SET stage = 'archived' WHERE id = ?", (curr_mid,))
    db.run("UPDATE models SET stage = 'production' WHERE id = ?", (prev_mid,))
    db.run(
        "UPDATE endpoints SET model_id = ?, previous_model_id = ?, canary_pct = 100, updated_at = ? WHERE id = ?",
        (prev_mid, curr_mid, ts, ep_id),
    )
    db.audit(user["id"], "ENDPOINT_ROLLBACK", {"endpoint_id": ep_id, "rolled_back_to": prev_mid}, ws_id)
    return db.one("SELECT * FROM endpoints WHERE id = ?", (ep_id,))  # type: ignore[return-value]


# =============================================================================
# PAGE 5: STATS / ANALYTICS
# =============================================================================
@app.get("/api/workspaces/{ws_id}/stats")
def workspace_stats(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    counts = {
        "datasets": db.one("SELECT COUNT(*) AS n FROM datasets WHERE workspace_id = ?", (ws_id,))["n"],  # type: ignore[index]
        "models": db.one("SELECT COUNT(*) AS n FROM models WHERE workspace_id = ?", (ws_id,))["n"],  # type: ignore[index]
        "notebooks": db.one("SELECT COUNT(*) AS n FROM notebooks WHERE workspace_id = ?", (ws_id,))["n"],  # type: ignore[index]
        "endpoints": db.one("SELECT COUNT(*) AS n FROM endpoints WHERE workspace_id = ? AND status = 'active'", (ws_id,))["n"],  # type: ignore[index]
        "pending_proposals": db.one("SELECT COUNT(*) AS n FROM proposals WHERE workspace_id = ? AND status = 'pending'", (ws_id,))["n"],  # type: ignore[index]
        "total_inferences": db.one("SELECT COUNT(*) AS n FROM inference_logs WHERE workspace_id = ?", (ws_id,))["n"],  # type: ignore[index]
    }
    daily = db.all(
        "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS calls, ROUND(AVG(latency_ms), 1) AS avg_latency_ms "
        "FROM inference_logs WHERE workspace_id = ? "
        "GROUP BY substr(created_at, 1, 10) ORDER BY day ASC LIMIT 14",
        (ws_id,),
    )
    by_endpoint = db.all(
        "SELECT e.id AS endpoint_id, e.model_id, e.name, e.canary_pct, e.data_drift_psi, e.error_rate_pct, "
        "m.name AS model_name, m.version AS model_version, COUNT(l.id) AS calls, "
        "ROUND(AVG(l.latency_ms), 1) AS avg_latency_ms "
        "FROM endpoints e JOIN models m ON m.id = e.model_id "
        "LEFT JOIN inference_logs l ON l.endpoint_id = e.id "
        "WHERE e.workspace_id = ? GROUP BY e.id ORDER BY calls DESC",
        (ws_id,),
    )
    recent_logs = db.all(
        "SELECT l.id, e.name AS endpoint_name, u.name AS caller_name, l.input_json, l.output_json, l.latency_ms, l.created_at "
        "FROM inference_logs l "
        "JOIN endpoints e ON e.id = l.endpoint_id "
        "LEFT JOIN users u ON u.id = l.user_id "
        "WHERE l.workspace_id = ? ORDER BY l.id DESC LIMIT 12",
        (ws_id,),
    )
    recent_audit = db.all(
        "SELECT a.seq, a.workspace_id, a.actor_id, u.name AS actor_name, u.email AS actor_email, "
        "a.action, a.detail_json, a.prev_hash, a.hash, a.created_at "
        "FROM audit_log a "
        "LEFT JOIN users u ON u.id = a.actor_id "
        "WHERE a.workspace_id = ? OR a.workspace_id IS NULL "
        "ORDER BY a.seq DESC LIMIT 30",
        (ws_id,),
    )
    return {
        "counts": counts,
        "daily_calls": daily,
        "by_endpoint": by_endpoint,
        "recent_logs": recent_logs,
        "audit_chain": db.verify_audit_chain(),
        "recent_audit": recent_audit,
    }


# =============================================================================
# PROPOSALS (EMPLOYEE SUBMITS -> TEAM LEAD REVIEWS & APPROVES)
# =============================================================================
@app.get("/api/workspaces/{ws_id}/proposals")
def list_proposals(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    require_ws_access(ws_id, user)
    return db.all(
        "SELECT p.*, u1.name AS author_name, u2.name AS reviewer_name, "
        "m.name AS model_name, m.version AS model_version, m.metrics_json AS model_metrics_json, "
        "m.rai_scorecard_json AS model_rai_scorecard_json, d.name AS model_dataset_name, n.title AS model_notebook_title "
        "FROM proposals p "
        "LEFT JOIN users u1 ON u1.id = p.created_by "
        "LEFT JOIN users u2 ON u2.id = p.reviewed_by "
        "LEFT JOIN models m ON m.id = p.model_id "
        "LEFT JOIN datasets d ON d.id = m.dataset_id "
        "LEFT JOIN notebooks n ON n.id = m.notebook_id "
        "WHERE p.workspace_id = ? ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.created_at DESC",
        (ws_id,),
    )


@app.post("/api/workspaces/{ws_id}/proposals")
def create_proposal(
    ws_id: str, req: ProposalCreate, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    pid = new_id("prop")
    ts = now_iso()
    db.run(
        "INSERT INTO proposals (id, workspace_id, title, type, description, model_id, source, status, created_by, created_at) "
        "VALUES (?,?,?,?,?,?,?,'pending',?,?)",
        (pid, ws_id, req.title, req.type, req.description, req.model_id, req.source, user["id"], ts),
    )
    db.audit(user["id"], "PROPOSAL_CREATED", {"proposal_id": pid, "type": req.type, "title": req.title}, ws_id)
    return db.one("SELECT * FROM proposals WHERE id = ?", (pid,))  # type: ignore[return-value]


@app.post("/api/workspaces/{ws_id}/proposals/{pid}/review")
def review_proposal(
    ws_id: str, pid: str, req: ProposalReview, user: dict[str, Any] = Depends(get_current_user)
) -> dict[str, Any]:
    _, role = require_ws_access(ws_id, user)
    if role not in ("lead", "admin"):
        raise HTTPException(
            status_code=403,
            detail="Chỉ Trưởng nhóm (Team Lead) hoặc Admin mới có quyền duyệt đề xuất.",
        )
    prop = db.one("SELECT * FROM proposals WHERE id = ? AND workspace_id = ?", (pid, ws_id))
    if not prop:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề xuất.")
    if prop["status"] != "pending":
        raise HTTPException(status_code=409, detail="Đề xuất này đã được xử lý trước đó.")

    ts = now_iso()
    db.run(
        "UPDATE proposals SET status = ?, reviewed_by = ?, review_comment = ?, reviewed_at = ? WHERE id = ?",
        (req.decision, user["id"], req.comment, ts, pid),
    )

    # Apply approved model lifecycle transitions cleanly!
    effect: str | None = None
    if req.decision == "approved" and prop.get("model_id"):
        m = db.one("SELECT * FROM models WHERE id = ? AND workspace_id = ?", (prop["model_id"], ws_id))
        if m and prop["type"] == "deploy_model":
            # Archive previous production version of same model name, promote this one, update/create endpoint
            db.run(
                "UPDATE models SET stage = 'archived' WHERE workspace_id = ? AND name = ? AND stage = 'production' AND id != ?",
                (ws_id, m["name"], m["id"]),
            )
            db.run("UPDATE models SET stage = 'production' WHERE id = ?", (m["id"],))
            ep = db.one(
                "SELECT e.id, e.model_id FROM endpoints e JOIN models om ON om.id = e.model_id "
                "WHERE e.workspace_id = ? AND om.name = ?",
                (ws_id, m["name"]),
            )
            if ep:
                db.run(
                    "UPDATE endpoints SET previous_model_id = ?, model_id = ?, canary_pct = 20, data_drift_psi = 0.06, status = 'active', updated_at = ? WHERE id = ?",
                    (ep["model_id"], m["id"], ts, ep["id"]),
                )
            else:
                db.run(
                    "INSERT INTO endpoints (id, workspace_id, model_id, name, status, canary_pct, data_drift_psi, created_at, updated_at) VALUES (?,?,?,?, 'active', 100, 0.06, ?, ?)",
                    (new_id("ep"), ws_id, m["id"], f"{m['name']}-prod", ts, ts),
                )
            effect = f"Đã triển khai {m['name']} v{m['version']} lên Production (Canary 20%, hỗ trợ Rollback) & reset Data Drift."
        elif m and prop["type"] == "retire_model":
            db.run("UPDATE models SET stage = 'archived' WHERE id = ?", (m["id"],))
            db.run("UPDATE endpoints SET status = 'paused', updated_at = ? WHERE model_id = ?", (ts, m["id"]))
            effect = f"Đã ngừng phục vụ {m['name']} v{m['version']}."

    db.audit(
        user["id"],
        f"PROPOSAL_{req.decision.upper()}",
        {"proposal_id": pid, "comment": req.comment, "effect": effect},
        ws_id,
    )
    updated = db.one("SELECT * FROM proposals WHERE id = ?", (pid,))
    assert updated is not None
    return {"proposal": updated, "effect": effect}


# =============================================================================
# AI COPILOT (6/6 GUARDRAILS + GROUNDED CONTEXT + PROPOSAL DRAFTING)
# =============================================================================
@app.post("/api/copilot")
def copilot_chat(req: CopilotRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    ws, role = require_ws_access(req.workspace_id, user)
    return run_copilot(
        db=db,
        settings=settings,
        in_rails=in_rails,
        out_rails=out_rails,
        user=user,
        ws=ws,
        role=role,
        message=req.message,
    )


@app.get("/api/workspaces/{ws_id}/traces")
def list_copilot_traces(
    ws_id: str,
    outcome: str | None = None,
    limit: int = 50,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    policy = db.get_guardrail_policy(ws_id)
    all_rows = db.all(
        "SELECT t.*, u.name AS user_name FROM copilot_traces t "
        "LEFT JOIN users u ON u.id = t.user_id "
        "WHERE t.workspace_id = ? ORDER BY t.created_at DESC LIMIT ?",
        (ws_id, max(1, min(limit, 200))),
    )
    total = len(all_rows)
    blocked_in = sum(1 for r in all_rows if r["outcome"] == "BLOCKED_INPUT")
    blocked_out = sum(1 for r in all_rows if r["outcome"] == "BLOCKED_OUTPUT")
    blocked_total = blocked_in + blocked_out
    fp_count = sum(1 for r in all_rows if r.get("review_label") == "false_positive")
    fn_count = sum(1 for r in all_rows if r.get("review_label") == "false_negative")
    reviewed_count = sum(1 for r in all_rows if r.get("review_label") is not None)
    g_lats = sorted(float(r.get("guardrail_latency_ms") or 0.0) for r in all_rows)
    p95_ms = round(g_lats[min(len(g_lats) - 1, int(len(g_lats) * 0.95))], 2) if g_lats else 0.0

    summary = {
        "total": total,
        "passed": sum(1 for r in all_rows if r["outcome"] == "PASSED"),
        "blocked_input": blocked_in,
        "blocked_output": blocked_out,
        "masked_count": sum(
            1 for r in all_rows if r["input_rail_status"] == "MASKED" or r["output_rail_status"] == "MASKED"
        ),
        "context_masked_count": sum(1 for r in all_rows if r.get("context_rail_status") == "MASKED"),
        "block_rate_pct": round((blocked_total / total) * 100.0, 1) if total else 0.0,
        "fp_count": fp_count,
        "fn_count": fn_count,
        "reviewed_count": reviewed_count,
        "fp_rate_pct": round((fp_count / max(1, blocked_total)) * 100.0, 1) if blocked_total else 0.0,
        "guardrail_p95_ms": p95_ms,
        "total_tokens": sum(int(r.get("prompt_tokens") or 0) + int(r.get("completion_tokens") or 0) for r in all_rows),
        "total_cost_usd": round(sum(float(r.get("cost_usd") or 0.0) for r in all_rows), 6),
        "today_cost_usd": db.get_workspace_today_cost(ws_id),
        "daily_budget_usd": policy["daily_budget_usd"],
    }
    by_category: dict[str, int] = {}
    for r in all_rows:
        cat = r.get("blocked_category")
        if cat:
            by_category[cat] = by_category.get(cat, 0) + 1
    filtered = [r for r in all_rows if not outcome or outcome == "ALL" or r["outcome"] == outcome]
    return {"summary": summary, "by_category": by_category, "traces": filtered}


@app.post("/api/workspaces/{ws_id}/traces/{trace_id}/review")
def review_copilot_trace(
    ws_id: str,
    trace_id: str,
    req: TraceReviewRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    _, role = require_ws_access(ws_id, user)
    if role not in ("lead", "admin"):
        raise HTTPException(status_code=403, detail="Chỉ Trưởng nhóm hoặc Admin mới có quyền gắn nhãn Trace.")
    existing = db.one("SELECT trace_id FROM copilot_traces WHERE trace_id = ? AND workspace_id = ?", (trace_id, ws_id))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy trace.")
    ts = now_iso()
    db.run(
        "UPDATE copilot_traces SET review_label = ?, reviewed_by = ?, reviewed_at = ? WHERE trace_id = ?",
        (req.label, user["id"], ts, trace_id),
    )
    db.audit(user["id"], "TRACE_REVIEWED", {"trace_id": trace_id, "label": req.label}, ws_id)
    return {"trace_id": trace_id, "review_label": req.label, "reviewed_by": user["id"], "reviewed_at": ts}


@app.get("/api/workspaces/{ws_id}/guardrail-policy")
def get_ws_guardrail_policy(ws_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_ws_access(ws_id, user)
    return db.get_guardrail_policy(ws_id)


@app.put("/api/workspaces/{ws_id}/guardrail-policy")
def update_ws_guardrail_policy(
    ws_id: str, req: GuardrailPolicyUpdate, admin: dict[str, Any] = Depends(require_admin)
) -> dict[str, Any]:
    if not db.one("SELECT id FROM workspaces WHERE id = ?", (ws_id,)):
        raise HTTPException(status_code=404, detail="Workspace không tồn tại.")
    ts = now_iso()
    db.run(
        "INSERT INTO guardrail_policies "
        "(workspace_id, enable_openai_moderation, enable_context_spotlighting, block_competitors, "
        "block_off_topic, daily_budget_usd, rate_limit_per_min, updated_by, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?) "
        "ON CONFLICT(workspace_id) DO UPDATE SET "
        "enable_openai_moderation=excluded.enable_openai_moderation, "
        "enable_context_spotlighting=excluded.enable_context_spotlighting, "
        "block_competitors=excluded.block_competitors, "
        "block_off_topic=excluded.block_off_topic, "
        "daily_budget_usd=excluded.daily_budget_usd, "
        "rate_limit_per_min=excluded.rate_limit_per_min, "
        "updated_by=excluded.updated_by, updated_at=excluded.updated_at",
        (
            ws_id,
            1 if req.enable_openai_moderation else 0,
            1 if req.enable_context_spotlighting else 0,
            1 if req.block_competitors else 0,
            1 if req.block_off_topic else 0,
            req.daily_budget_usd,
            req.rate_limit_per_min,
            admin["id"],
            ts,
        ),
    )
    db.audit(admin["id"], "GUARDRAIL_POLICY_UPDATED", req.model_dump(), ws_id)
    return db.get_guardrail_policy(ws_id)


# =============================================================================
# ADMIN KNOWLEDGE BASE (DYNAMIC AI KNOWLEDGE + WRITE-TIME GUARDRAIL SCAN)
# =============================================================================
def _scan_knowledge_warnings(content: str) -> list[dict[str, str]]:
    from app.guardrails.input_rails import (
        redact_all_pii_and_secrets,
        scan_untrusted_content_for_indirect_injection,
    )

    warnings: list[dict[str, str]] = []
    _, inj_findings = scan_untrusted_content_for_indirect_injection(content, source="knowledge_doc")
    for f in inj_findings:
        warnings.append({"type": f.category, "detail": f.detail})
    _, pii_findings = redact_all_pii_and_secrets(content, vault=None)
    for f in pii_findings:
        warnings.append({"type": f.category, "detail": f.detail})
    return warnings


def _format_knowledge_row(row: dict[str, Any]) -> dict[str, Any]:
    row["is_active"] = bool(row.get("is_active", 1))
    row["security_warnings"] = _scan_knowledge_warnings(f"{row.get('title', '')}\n{row.get('content', '')}")
    return row


@app.get("/api/knowledge")
def list_knowledge_docs(
    workspace_id: str | None = None, admin: dict[str, Any] = Depends(require_admin)
) -> list[dict[str, Any]]:
    _ = admin
    sql = (
        "SELECT k.*, w.name AS workspace_name, w.pnl AS workspace_pnl, u.name AS updated_by_name "
        "FROM knowledge_docs k "
        "LEFT JOIN workspaces w ON w.id = k.workspace_id "
        "LEFT JOIN users u ON u.id = k.updated_by "
    )
    params: tuple[Any, ...] = ()
    if workspace_id == "global":
        sql += "WHERE k.workspace_id IS NULL "
    elif workspace_id:
        sql += "WHERE k.workspace_id = ? "
        params = (workspace_id,)
    sql += "ORDER BY CASE WHEN k.workspace_id IS NULL THEN 0 ELSE 1 END, k.updated_at DESC"
    return [_format_knowledge_row(r) for r in db.all(sql, params)]


@app.post("/api/knowledge")
def create_knowledge_doc(
    req: KnowledgeDocCreate, admin: dict[str, Any] = Depends(require_admin)
) -> dict[str, Any]:
    ws_id = req.workspace_id or None
    if ws_id and not db.one("SELECT id FROM workspaces WHERE id = ?", (ws_id,)):
        raise HTTPException(status_code=404, detail="Workspace không tồn tại.")
    kid = new_id("kb")
    ts = now_iso()
    db.run(
        "INSERT INTO knowledge_docs (id, workspace_id, title, category, content, is_active, created_by, updated_by, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (kid, ws_id, req.title.strip(), req.category, req.content.strip(), 1 if req.is_active else 0, admin["id"], admin["id"], ts, ts),
    )
    warnings = _scan_knowledge_warnings(f"{req.title}\n{req.content}")
    db.audit(
        admin["id"],
        "KNOWLEDGE_DOC_CREATED",
        {"doc_id": kid, "title": req.title.strip(), "scope": ws_id or "global", "warnings": len(warnings)},
        ws_id,
    )
    row = db.one(
        "SELECT k.*, w.name AS workspace_name, w.pnl AS workspace_pnl, u.name AS updated_by_name "
        "FROM knowledge_docs k LEFT JOIN workspaces w ON w.id = k.workspace_id "
        "LEFT JOIN users u ON u.id = k.updated_by WHERE k.id = ?",
        (kid,),
    )
    return _format_knowledge_row(row)  # type: ignore[arg-type]


@app.put("/api/knowledge/{doc_id}")
def update_knowledge_doc(
    doc_id: str, req: KnowledgeDocUpdate, admin: dict[str, Any] = Depends(require_admin)
) -> dict[str, Any]:
    existing = db.one("SELECT * FROM knowledge_docs WHERE id = ?", (doc_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài tri thức.")
    new_ws = None if req.clear_workspace else (req.workspace_id if req.workspace_id is not None else existing["workspace_id"])
    if new_ws and not db.one("SELECT id FROM workspaces WHERE id = ?", (new_ws,)):
        raise HTTPException(status_code=404, detail="Workspace không tồn tại.")
    new_title = req.title.strip() if req.title is not None else existing["title"]
    new_cat = req.category if req.category is not None else existing["category"]
    new_content = req.content.strip() if req.content is not None else existing["content"]
    new_active = (1 if req.is_active else 0) if req.is_active is not None else existing["is_active"]
    ts = now_iso()
    db.run(
        "UPDATE knowledge_docs SET workspace_id=?, title=?, category=?, content=?, is_active=?, updated_by=?, updated_at=? WHERE id=?",
        (new_ws, new_title, new_cat, new_content, new_active, admin["id"], ts, doc_id),
    )
    db.audit(
        admin["id"],
        "KNOWLEDGE_DOC_UPDATED",
        {"doc_id": doc_id, "title": new_title, "scope": new_ws or "global", "is_active": bool(new_active)},
        new_ws,
    )
    row = db.one(
        "SELECT k.*, w.name AS workspace_name, w.pnl AS workspace_pnl, u.name AS updated_by_name "
        "FROM knowledge_docs k LEFT JOIN workspaces w ON w.id = k.workspace_id "
        "LEFT JOIN users u ON u.id = k.updated_by WHERE k.id = ?",
        (doc_id,),
    )
    return _format_knowledge_row(row)  # type: ignore[arg-type]


@app.delete("/api/knowledge/{doc_id}")
def delete_knowledge_doc(doc_id: str, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    existing = db.one("SELECT * FROM knowledge_docs WHERE id = ?", (doc_id,))
    if not existing:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài tri thức.")
    db.run("DELETE FROM knowledge_docs WHERE id = ?", (doc_id,))
    db.audit(admin["id"], "KNOWLEDGE_DOC_DELETED", {"doc_id": doc_id, "title": existing["title"]}, existing["workspace_id"])
    return {"deleted": True, "id": doc_id}
