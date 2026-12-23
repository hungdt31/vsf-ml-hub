from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

PnL = str
ProposalType = Literal["new_model", "retrain", "deploy_model", "retire_model", "dataset_request", "other"]


# --- Guardrail data contracts (used by app.guardrails) ---
class TenantContext(BaseModel):
    user_id: str
    pnl_id: str
    project_id: str = "vsf-ml-hub"
    role: str = "member"


class GuardrailFinding(BaseModel):
    layer: str
    category: str
    severity: str
    action: str
    detail: str


class InputGuardrailResult(BaseModel):
    allowed: bool
    sanitized_text: str
    raw_sha256: str
    pseudonym_map: dict[str, str] = Field(default_factory=dict)
    findings: list[GuardrailFinding] = Field(default_factory=list)
    block_reason: str | None = None
    injection_score: float = 0.0
    latency_ms: float = 0.0


class OutputGuardrailResult(BaseModel):
    safe: bool
    final_text: str
    grounded: bool
    citations: list[str] = Field(default_factory=list)
    findings: list[GuardrailFinding] = Field(default_factory=list)
    latency_ms: float = 0.0


# --- API request bodies ---
class PnlCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=400)
    private_markers: list[str] = Field(default_factory=list)


class PnlUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=32)
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=400)
    private_markers: list[str] | None = None


class WorkspaceCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=80)
    pnl: str = Field(..., min_length=2, max_length=32)
    description: str = Field(default="", max_length=400)


class WorkspaceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=80)
    pnl: str | None = Field(default=None, min_length=2, max_length=32)
    description: str | None = Field(default=None, max_length=400)


class MemberAssign(BaseModel):
    user_id: str
    role: Literal["lead", "member"] = "member"


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    title: str = Field(default="Data Scientist", max_length=80)
    password: str = Field(default="123456", min_length=4, max_length=128)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=4, max_length=128)
    title: str = Field(default="Data Scientist", max_length=80)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)


class ColumnSpec(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    type: str = Field(default="string", max_length=32)


class DatasetCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    description: str = Field(default="", max_length=400)
    source: str = Field(default="", max_length=160)
    row_count: int = Field(default=0, ge=0)
    size_mb: float = Field(default=0.0, ge=0)
    pii_level: Literal["none", "pseudonymized", "restricted"] = "none"
    columns: list[ColumnSpec] = Field(default_factory=list)


class Cell(BaseModel):
    type: Literal["markdown", "code"]
    source: str = Field(default="", max_length=20000)
    output: str | None = None
    execution_count: int | None = None


class CellExecuteRequest(BaseModel):
    source: str = Field(..., max_length=20000)
    execution_count: int = Field(default=1, ge=1)


class NotebookCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=400)
    cells: list[Cell] = Field(default_factory=list)


class NotebookUpdate(NotebookCreate):
    pass


class PredictRequest(BaseModel):
    inputs: dict[str, float] = Field(default_factory=dict)


class BatchPredictRequest(BaseModel):
    rows: list[dict[str, float]] = Field(..., min_length=1, max_length=200)


class TrafficSplitUpdate(BaseModel):
    canary_pct: int = Field(..., ge=10, le=100)


class TrainingJobCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    dataset_id: str | None = None
    notebook_id: str | None = None
    framework: str = Field(default="XGBoost 2.1", max_length=60)
    environment: str = Field(default="python-3.12 · sklearn-1.5 · xgboost-2.1", max_length=120)
    hyperparams: dict[str, float | int | str] = Field(default_factory=dict)
    auto_register_model: bool = False
    model_name: str | None = Field(default=None, max_length=80)


class ProposalCreate(BaseModel):
    title: str = Field(..., min_length=4, max_length=160)
    type: ProposalType
    description: str = Field(..., min_length=4, max_length=4000)
    model_id: str | None = None
    source: Literal["manual", "copilot"] = "manual"


class ProposalReview(BaseModel):
    decision: Literal["approved", "rejected"]
    comment: str = Field(default="", max_length=1000)


class CopilotRequest(BaseModel):
    workspace_id: str
    message: str = Field(..., min_length=1, max_length=4000)


class TraceReviewRequest(BaseModel):
    label: Literal["correct", "false_positive", "false_negative"]


class GuardrailPolicyUpdate(BaseModel):
    enable_openai_moderation: bool = False
    enable_context_spotlighting: bool = True
    block_competitors: bool = True
    block_off_topic: bool = True
    daily_budget_usd: float = Field(default=5.0, ge=0.0, le=1000.0)
    rate_limit_per_min: int = Field(default=60, ge=5, le=600)


class KnowledgeDocCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=180)
    category: Literal["platform_guide", "governance", "security", "team_sop", "faq"] = "platform_guide"
    workspace_id: str | None = None
    content: str = Field(..., min_length=4, max_length=12000)
    is_active: bool = True


class KnowledgeDocUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    category: Literal["platform_guide", "governance", "security", "team_sop", "faq"] | None = None
    workspace_id: str | None = None
    clear_workspace: bool = False
    content: str | None = Field(default=None, min_length=4, max_length=12000)
    is_active: bool | None = None
