export type PnL = string;
export type PageId =
  | "datasets"
  | "models"
  | "notebooks"
  | "inference"
  | "stats"
  | "traces"
  | "proposals"
  | "admin"
  | "knowledge";

export interface PnlItem {
  id: string;
  code: string;
  name: string;
  description: string;
  private_markers: string[];
  workspace_count?: number;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  title: string;
  is_admin: number;
}

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  title: string;
  role: "lead" | "member";
  added_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  pnl: PnL;
  description: string;
  my_role: "admin" | "lead" | "member";
  members: WorkspaceMember[];
  created_at: string;
}

export interface Dataset {
  id: string;
  workspace_id: string;
  name: string;
  version?: string;
  null_rate_pct?: number;
  freshness?: "fresh" | "stale";
  description: string;
  source: string;
  row_count: number;
  size_mb: number;
  pii_level: "none" | "pseudonymized" | "restricted";
  columns: { name: string; type: string }[];
  author_name?: string;
  created_at: string;
}

export interface RaiScorecard {
  overall_status?: "PASS" | "WARN" | "FAIL";
  fairness_disparity?: number;
  explainability_method?: string;
  feature_importance?: { feature: string; weight: number }[];
  checks?: { name: string; status: string; detail: string }[];
}

export interface TrainingJob {
  id: string;
  workspace_id: string;
  name: string;
  dataset_id?: string | null;
  notebook_id?: string | null;
  dataset_name?: string | null;
  dataset_version?: string | null;
  notebook_title?: string | null;
  framework: string;
  environment: string;
  hyperparams: Record<string, number | string>;
  metrics: Record<string, number>;
  rai_scorecard?: RaiScorecard;
  status: string;
  duration_s: number;
  registered_model_id?: string | null;
  registered_model_name?: string | null;
  registered_model_version?: number | null;
  author_name?: string;
  created_at: string;
}

export interface InputFieldSpec {
  name: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface MLModel {
  id: string;
  workspace_id: string;
  name: string;
  version: number;
  framework: string;
  task: string;
  description: string;
  stage: "production" | "staging" | "draft" | "archived";
  metrics: Record<string, number>;
  rai_scorecard?: RaiScorecard;
  input_schema: InputFieldSpec[];
  dataset_id?: string | null;
  dataset_name?: string;
  dataset_version?: string;
  notebook_id?: string | null;
  notebook_title?: string;
  notebook_env?: string;
  notebook_version?: number;
  training_job_id?: string | null;
  training_job_name?: string | null;
  endpoint_name?: string | null;
  author_name?: string;
  created_at: string;
}

export interface NotebookCell {
  type: "markdown" | "code";
  source: string;
  output?: string | null;
  stderr?: string | null;
  execution_count?: number | null;
  duration_ms?: number | null;
}

export interface Notebook {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  environment?: string;
  code_version?: number;
  cells: NotebookCell[];
  author_name?: string;
  updated_at: string;
}

export interface InferenceEndpoint {
  id: string;
  workspace_id: string;
  model_id: string;
  previous_model_id?: string | null;
  canary_pct?: number;
  data_drift_psi?: number;
  error_rate_pct?: number;
  name: string;
  status: "active" | "paused";
  model_name: string;
  model_version: number;
  framework: string;
  task: string;
  metrics: Record<string, number>;
  input_schema: InputFieldSpec[];
  total_calls: number;
  avg_latency_ms: number | null;
}

export interface AuditLogEntry {
  seq: number;
  workspace_id?: string | null;
  actor_id: string;
  actor_name?: string | null;
  actor_email?: string | null;
  action: string;
  detail: Record<string, unknown>;
  prev_hash?: string;
  hash: string;
  created_at: string;
}

export interface WorkspaceStats {
  counts: {
    datasets: number;
    models: number;
    notebooks: number;
    endpoints: number;
    pending_proposals: number;
    total_inferences: number;
  };
  daily_calls: { day: string; calls: number; avg_latency_ms: number }[];
  by_endpoint: {
    endpoint_id?: string;
    model_id?: string;
    name: string;
    model_name: string;
    model_version: number;
    canary_pct?: number;
    data_drift_psi?: number;
    error_rate_pct?: number;
    calls: number;
    avg_latency_ms: number | null;
  }[];
  recent_logs: {
    id: number;
    endpoint_name: string;
    caller_name: string;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
    latency_ms: number;
    created_at: string;
  }[];
  audit_chain: { valid: boolean; checked: number; head?: string; broken_at?: number };
  recent_audit: AuditLogEntry[];
}

export interface ProposalDraft {
  title: string;
  type: "new_model" | "retrain" | "deploy_model" | "retire_model" | "dataset_request" | "other";
  description: string;
  model_id: string | null;
}

export interface Proposal extends ProposalDraft {
  id: string;
  workspace_id: string;
  source: "manual" | "copilot";
  status: "pending" | "approved" | "rejected";
  author_name?: string;
  reviewer_name?: string;
  review_comment?: string | null;
  model_name?: string | null;
  model_version?: number | null;
  model_metrics?: Record<string, number> | null;
  model_rai_scorecard?: RaiScorecard | null;
  model_dataset_name?: string | null;
  model_notebook_title?: string | null;
  created_at: string;
  reviewed_at?: string | null;
}

export interface TraceFinding {
  layer: string;
  category: string;
  severity: string;
  action: string;
  detail: string;
}

export interface TraceSpan {
  step: string;
  status: string;
  latency_ms: number;
}

export interface CopilotTrace {
  trace_id: string;
  workspace_id: string;
  user_id: string;
  user_name?: string;
  prompt_sanitized: string;
  response_text: string;
  outcome: "PASSED" | "BLOCKED_INPUT" | "BLOCKED_OUTPUT";
  input_rail_status: "PASS" | "MASKED" | "BLOCKED";
  context_rail_status: "PASS" | "MASKED" | "SKIPPED";
  output_rail_status: "PASS" | "MASKED" | "BLOCKED" | "SKIPPED";
  blocked_stage: "input_rail" | "output_rail" | null;
  blocked_category: string | null;
  model_used: string;
  latency_ms: number;
  guardrail_latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
  input_findings: TraceFinding[];
  context_findings: TraceFinding[];
  output_findings: TraceFinding[];
  spans: TraceSpan[];
  review_label?: "correct" | "false_positive" | "false_negative" | null;
  reviewed_by?: string | null;
  created_at: string;
}

export interface CopilotTracesResponse {
  summary: {
    total: number;
    passed: number;
    blocked_input: number;
    blocked_output: number;
    masked_count: number;
    context_masked_count: number;
    block_rate_pct: number;
    fp_count: number;
    fn_count: number;
    reviewed_count: number;
    fp_rate_pct: number;
    guardrail_p95_ms: number;
    total_tokens: number;
    total_cost_usd: number;
    today_cost_usd: number;
    daily_budget_usd: number;
  };
  by_category: Record<string, number>;
  traces: CopilotTrace[];
}

export interface GuardrailPolicy {
  workspace_id: string;
  enable_openai_moderation: boolean;
  enable_context_spotlighting: boolean;
  block_competitors: boolean;
  block_off_topic: boolean;
  daily_budget_usd: number;
  rate_limit_per_min: number;
  updated_by?: string | null;
  updated_at?: string | null;
}

export type KnowledgeCategory = "platform_guide" | "governance" | "security" | "team_sop" | "faq";

export interface KnowledgeDoc {
  id: string;
  workspace_id: string | null;
  workspace_name?: string | null;
  workspace_pnl?: PnL | null;
  title: string;
  category: KnowledgeCategory;
  content: string;
  is_active: boolean;
  created_by: string;
  updated_by: string;
  updated_by_name?: string | null;
  created_at: string;
  updated_at: string;
  security_warnings: { type: string; detail: string }[];
}
