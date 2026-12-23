from __future__ import annotations

import json
import random
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any

from app.predictor import predict

if TYPE_CHECKING:
    from app.db import Database


def _ago(days: float = 0, hours: float = 0) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days, hours=hours)).isoformat(timespec="seconds")


def insert(db: "Database", table: str, row: dict[str, Any]) -> None:
    data = {k: (json.dumps(v, ensure_ascii=False) if k.endswith("_json") else v) for k, v in row.items()}
    cols = ",".join(data)
    marks = ",".join("?" for _ in data)
    db.run(f"INSERT INTO {table} ({cols}) VALUES ({marks})", tuple(data.values()))


def _f(name: str, label: str, default: float, lo: float, hi: float, step: float = 1) -> dict[str, Any]:
    return {"name": name, "label": label, "default": default, "min": lo, "max": hi, "step": step}


USERS = [
    ("u-admin", "Admin VSF", "admin@vsf.vn", "Platform Administrator", 1),
    ("u-gsm-lead", "Trần Minh", "minh.tran@vsf.vn", "Trưởng nhóm ML · GSM", 0),
    ("u-gsm-an", "Nguyễn An", "an.nguyen@vsf.vn", "Data Scientist", 0),
    ("u-gsm-binh", "Lê Bình", "binh.le@vsf.vn", "ML Engineer", 0),
    ("u-vf-lead", "Phạm Hà", "ha.pham@vsf.vn", "Trưởng nhóm ML · VinFast", 0),
    ("u-vf-nam", "Hoàng Nam", "nam.hoang@vsf.vn", "Data Scientist", 0),
    ("u-vp-lead", "Đỗ Lan", "lan.do@vsf.vn", "Trưởng nhóm ML · Vinpearl", 0),
    ("u-vp-khoa", "Vũ Khoa", "khoa.vu@vsf.vn", "Data Scientist", 0),
    ("u-new-tuan", "Bùi Tuấn", "tuan.bui@vsf.vn", "Data Scientist (mới)", 0),
]

PNLS = [
    ("pnl-gsm", "gsm", "GSM · Xanh SM", "Dịch vụ gọi xe điện, dự báo nhu cầu & tối ưu ETA.", ["gsm-demand-forecast", "gsm-eta-predictor", "gsm_trip_demand", "gsm_driver_eta"]),
    ("pnl-vinfast", "vinfast", "VinFast", "Xe điện thông minh, quản trị pin (BMS/SOH) & trạm sạc.", ["vf-battery-soh", "vf-range-estimator", "vf_bms_telemetry", "vf_charging_sessions"]),
    ("pnl-vinpearl", "vinpearl", "Vinpearl", "Du lịch nghỉ dưỡng, dự báo hủy phòng & định giá động (ADR).", ["vp-cancel-risk", "vp-adr-pricing", "vp_hotel_bookings", "vp_room_inventory"]),
]

WORKSPACES = [
    ("ws-gsm", "GSM · Ride Demand", "gsm", "Dự báo nhu cầu đặt xe & thời gian đến (ETA) cho Xanh SM.", [("u-gsm-lead", "lead"), ("u-gsm-an", "member"), ("u-gsm-binh", "member")]),
    ("ws-vinfast", "VinFast · Battery Analytics", "vinfast", "Theo dõi sức khỏe pin (SOH) và ước tính quãng đường xe điện.", [("u-vf-lead", "lead"), ("u-vf-nam", "member")]),
    ("ws-vinpearl", "Vinpearl · Revenue", "vinpearl", "Dự báo hủy phòng và định giá phòng động (ADR).", [("u-vp-lead", "lead"), ("u-vp-khoa", "member")]),
]

DATASETS = [
    ("ds-gsm-trips", "ws-gsm", "gsm_trip_demand_2026", "Số chuyến đặt xe theo giờ và khu vực, đã ẩn danh hóa.", "Kaggle · NYC Taxi Trip Data (mô phỏng)", 1_250_000, 486.2, "pseudonymized",
     [("pickup_datetime", "timestamp"), ("pickup_zone", "string"), ("pickup_hour", "int"), ("is_weekend", "int"), ("temperature_c", "float"), ("rain_mm", "float"), ("trips", "int")], "u-gsm-an", 40),
    ("ds-gsm-eta", "ws-gsm", "gsm_driver_eta_logs", "Log thời gian đón khách thực tế của tài xế.", "Nội bộ GSM (mô phỏng)", 820_000, 312.5, "pseudonymized",
     [("trip_id", "string"), ("distance_km", "float"), ("traffic_index", "int"), ("pickup_hour", "int"), ("eta_minutes", "float")], "u-gsm-binh", 30),
    ("ds-gsm-weather", "ws-gsm", "gsm_weather_hourly", "Thời tiết theo giờ tại Hà Nội & TP.HCM.", "Open-Meteo (công khai)", 26_280, 3.1, "none",
     [("ts", "timestamp"), ("city", "string"), ("temperature_c", "float"), ("rain_mm", "float")], "u-gsm-an", 25),
    ("ds-vf-bms", "ws-vinfast", "vf_bms_telemetry", "Telemetry BMS: chu kỳ sạc, nhiệt độ, điện áp. VIN đã băm.", "Kaggle · NASA Battery Dataset (mô phỏng)", 4_800_000, 1920.0, "restricted",
     [("vin_hash", "string"), ("cycle_count", "int"), ("avg_temp_c", "float"), ("fast_charge_ratio", "float"), ("voltage_v", "float"), ("soh_pct", "float")], "u-vf-nam", 50),
    ("ds-vf-charge", "ws-vinfast", "vf_charging_sessions", "Phiên sạc tại trạm V-Green.", "Nội bộ VinFast (mô phỏng)", 650_000, 142.0, "pseudonymized",
     [("session_id", "string"), ("soc_start", "float"), ("soc_end", "float"), ("kwh", "float"), ("station_type", "string")], "u-vf-nam", 20),
    ("ds-vp-bookings", "ws-vinpearl", "vp_hotel_bookings", "Lịch sử đặt phòng & hủy phòng các resort.", "Kaggle · Hotel Booking Demand", 119_390, 16.8, "pseudonymized",
     [("booking_id", "string"), ("lead_time_days", "int"), ("num_nights", "int"), ("deposit_paid", "int"), ("prev_cancellations", "int"), ("is_canceled", "int"), ("adr_usd", "float")], "u-vp-khoa", 35),
    ("ds-vp-inventory", "ws-vinpearl", "vp_room_inventory", "Tồn phòng theo ngày và hạng phòng.", "Nội bộ Vinpearl (mô phỏng)", 42_000, 4.2, "none",
     [("date", "date"), ("resort", "string"), ("room_type", "string"), ("available", "int")], "u-vp-lead", 15),
]

NOTEBOOKS = [
    ("nb-gsm-eda", "ws-gsm", "01 · EDA nhu cầu đặt xe", "Khám phá dữ liệu chuyến đi theo giờ, thời tiết.", "u-gsm-an", 12, [
        ("markdown", "# EDA nhu cầu đặt xe theo giờ\nDataset: `gsm_trip_demand_2026` (đã ẩn danh hóa)."),
        ("code", "import pandas as pd\n\ndf = pd.read_parquet('s3://vsf-gsm/curated/trip_demand_2026/')\ndf.describe()"),
        ("code", "hourly = df.groupby('pickup_hour')['trips'].mean()\nhourly.plot(kind='bar', title='Số chuyến trung bình theo giờ')"),
        ("markdown", "**Nhận xét:** cao điểm 7–9h và 17–19h; mưa làm nhu cầu tăng ~15%."),
    ]),
    ("nb-gsm-train", "ws-gsm", "02 · Train demand forecast", "Huấn luyện Ridge Regression và log lên MLflow.", "u-gsm-binh", 3, [
        ("markdown", "# Huấn luyện `gsm-demand-forecast`"),
        ("code", "from sklearn.linear_model import Ridge\nfrom sklearn.model_selection import train_test_split\n\nfeatures = ['pickup_hour', 'is_weekend', 'temperature_c', 'rain_mm']\nX_tr, X_te, y_tr, y_te = train_test_split(df[features], df['trips'], test_size=0.2, random_state=42)\nmodel = Ridge(alpha=1.0).fit(X_tr, y_tr)"),
        ("code", "import mlflow\n\nwith mlflow.start_run(run_name='gsm-demand-v4'):\n    mlflow.log_metric('rmse', 4.15)\n    mlflow.sklearn.log_model(model, 'model', registered_model_name='gsm-demand-forecast')"),
    ]),
    ("nb-vf-soh", "ws-vinfast", "01 · Battery SOH regression", "Mô hình suy giảm pin theo chu kỳ sạc & nhiệt độ.", "u-vf-nam", 6, [
        ("markdown", "# Dự đoán SOH pin\nFeature chính: `cycle_count`, `avg_temp_c`, `fast_charge_ratio`."),
        ("code", "import pandas as pd\nfrom sklearn.linear_model import LinearRegression\n\ndf = pd.read_parquet('s3://vsf-vinfast/curated/bms_telemetry/')\nX = df[['cycle_count', 'avg_temp_c', 'fast_charge_ratio']]\nmodel = LinearRegression().fit(X, df['soh_pct'])\nprint(dict(zip(X.columns, model.coef_)))"),
    ]),
    ("nb-vf-range", "ws-vinfast", "02 · Range estimator", "Ước tính quãng đường còn lại theo SoC, tốc độ, nhiệt độ.", "u-vf-nam", 2, [
        ("markdown", "# Ước tính quãng đường còn lại (km)"),
        ("code", "features = ['soc_pct', 'speed_kmh', 'outside_temp_c']\nmodel = LinearRegression().fit(train[features], train['range_km'])"),
    ]),
    ("nb-vp-cancel", "ws-vinpearl", "01 · Cancellation risk", "Logistic Regression dự báo khả năng hủy phòng.", "u-vp-khoa", 8, [
        ("markdown", "# Dự báo hủy phòng\nDataset: `vp_hotel_bookings` (Kaggle Hotel Booking Demand)."),
        ("code", "from sklearn.linear_model import LogisticRegression\n\nfeatures = ['lead_time_days', 'num_nights', 'deposit_paid', 'prev_cancellations']\nclf = LogisticRegression(max_iter=500).fit(df[features], df['is_canceled'])"),
        ("code", "from sklearn.metrics import roc_auc_score\nroc_auc_score(y_te, clf.predict_proba(X_te)[:, 1])  # 0.84"),
    ]),
    ("nb-vp-adr", "ws-vinpearl", "02 · ADR dynamic pricing (draft)", "Thử nghiệm mô hình định giá phòng.", "u-vp-lead", 1, [
        ("markdown", "# Định giá phòng động (bản nháp)"),
        ("code", "features = ['lead_time_days', 'num_nights', 'is_peak_season']\nreg = LinearRegression().fit(df[features], df['adr_usd'])"),
    ]),
]

GSM_DEMAND_SCHEMA = [
    _f("pickup_hour", "Giờ đón (0–23)", 18, 0, 23),
    _f("is_weekend", "Cuối tuần (0/1)", 0, 0, 1),
    _f("temperature_c", "Nhiệt độ (°C)", 30, 5, 45, 0.5),
    _f("rain_mm", "Lượng mưa (mm)", 0, 0, 100, 0.5),
]

MODELS = [
    # id, ws, name, version, framework, task, description, dataset, notebook, stage, metrics, schema, weights, author, days_ago
    ("m-gsm-demand-3", "ws-gsm", "gsm-demand-forecast", 3, "scikit-learn · Ridge", "Regression", "Dự báo số chuyến/giờ theo khu vực.", "ds-gsm-trips", "nb-gsm-train", "production",
     {"rmse": 4.82, "mape": 0.068, "r2": 0.87}, GSM_DEMAND_SCHEMA,
     {"kind": "linear", "intercept": 40.0, "coef": {"pickup_hour": 1.5, "is_weekend": 11.0, "temperature_c": -0.3, "rain_mm": 4.2}, "output": "predicted_trips_per_hour", "unit": "chuyến/giờ", "clip": [0, 500]}, "u-gsm-binh", 20),
    ("m-gsm-demand-4", "ws-gsm", "gsm-demand-forecast", 4, "scikit-learn · Ridge", "Regression", "Bổ sung feature thời tiết, giảm RMSE.", "ds-gsm-trips", "nb-gsm-train", "staging",
     {"rmse": 4.15, "mape": 0.054, "r2": 0.91}, GSM_DEMAND_SCHEMA,
     {"kind": "linear", "intercept": 38.5, "coef": {"pickup_hour": 1.7, "is_weekend": 12.5, "temperature_c": -0.25, "rain_mm": 4.8}, "output": "predicted_trips_per_hour", "unit": "chuyến/giờ", "clip": [0, 500]}, "u-gsm-binh", 3),
    ("m-gsm-eta-1", "ws-gsm", "gsm-eta-predictor", 1, "scikit-learn · LinearRegression", "Regression", "Dự đoán thời gian tài xế đến điểm đón.", "ds-gsm-eta", None, "production",
     {"mae_min": 1.9, "r2": 0.82},
     [_f("distance_km", "Khoảng cách (km)", 3.5, 0.1, 30, 0.1), _f("traffic_index", "Mức kẹt xe (1–10)", 5, 1, 10), _f("pickup_hour", "Giờ đón (0–23)", 8, 0, 23)],
     {"kind": "linear", "intercept": 2.5, "coef": {"distance_km": 2.1, "traffic_index": 1.4, "pickup_hour": 0.05}, "output": "eta_minutes", "unit": "phút", "clip": [1, 120]}, "u-gsm-an", 45),
    ("m-vf-soh-2", "ws-vinfast", "vf-battery-soh", 2, "scikit-learn · LinearRegression", "Regression", "Ước tính State-of-Health của pin.", "ds-vf-bms", "nb-vf-soh", "production",
     {"rmse": 1.32, "r2": 0.93},
     [_f("cycle_count", "Số chu kỳ sạc", 400, 0, 3000, 10), _f("avg_temp_c", "Nhiệt độ TB pin (°C)", 32, 10, 60, 0.5), _f("fast_charge_ratio", "Tỉ lệ sạc nhanh (0–1)", 0.3, 0, 1, 0.05)],
     {"kind": "linear", "intercept": 104.0, "coef": {"cycle_count": -0.011, "avg_temp_c": -0.14, "fast_charge_ratio": -5.5}, "output": "soh_pct", "unit": "%", "clip": [50, 100]}, "u-vf-nam", 15),
    ("m-vf-range-1", "ws-vinfast", "vf-range-estimator", 1, "scikit-learn · LinearRegression", "Regression", "Ước tính quãng đường còn lại.", "ds-vf-charge", "nb-vf-range", "staging",
     {"mae_km": 9.4, "r2": 0.88},
     [_f("soc_pct", "Pin còn lại (%)", 70, 0, 100), _f("speed_kmh", "Tốc độ TB (km/h)", 60, 10, 140), _f("outside_temp_c", "Nhiệt độ ngoài trời (°C)", 30, -10, 45, 0.5)],
     {"kind": "linear", "intercept": 40.0, "coef": {"soc_pct": 4.2, "speed_kmh": -0.9, "outside_temp_c": 0.6}, "output": "range_km", "unit": "km", "clip": [0, 600]}, "u-vf-nam", 4),
    ("m-vp-cancel-2", "ws-vinpearl", "vp-cancel-risk", 2, "scikit-learn · LogisticRegression", "Classification", "Xác suất khách hủy đặt phòng.", "ds-vp-bookings", "nb-vp-cancel", "production",
     {"auc": 0.84, "f1_score": 0.71},
     [_f("lead_time_days", "Số ngày đặt trước", 45, 0, 365), _f("num_nights", "Số đêm", 3, 1, 21), _f("deposit_paid", "Đã đặt cọc (0/1)", 0, 0, 1), _f("prev_cancellations", "Số lần hủy trước đây", 0, 0, 10)],
     {"kind": "logistic", "intercept": -1.6, "coef": {"lead_time_days": 0.012, "num_nights": 0.05, "deposit_paid": -1.4, "prev_cancellations": 0.9}, "output": "cancel_probability"}, "u-vp-khoa", 25),
    ("m-vp-adr-1", "ws-vinpearl", "vp-adr-pricing", 1, "scikit-learn · LinearRegression", "Regression", "Bản nháp định giá phòng động.", "ds-vp-bookings", "nb-vp-adr", "draft",
     {"mae_usd": 14.2, "r2": 0.71},
     [_f("lead_time_days", "Số ngày đặt trước", 30, 0, 365), _f("num_nights", "Số đêm", 2, 1, 21), _f("is_peak_season", "Mùa cao điểm (0/1)", 1, 0, 1)],
     {"kind": "linear", "intercept": 150.0, "coef": {"lead_time_days": -0.2, "num_nights": 3.0, "is_peak_season": 45.0}, "output": "adr_usd", "unit": "USD/đêm", "clip": [50, 800]}, "u-vp-lead", 1),
]

ENDPOINTS = [
    ("ep-gsm-demand", "ws-gsm", "m-gsm-demand-3", "gsm-demand-prod"),
    ("ep-gsm-eta", "ws-gsm", "m-gsm-eta-1", "gsm-eta-prod"),
    ("ep-vf-soh", "ws-vinfast", "m-vf-soh-2", "vf-battery-soh-prod"),
    ("ep-vp-cancel", "ws-vinpearl", "m-vp-cancel-2", "vp-cancel-risk-prod"),
]

PROPOSALS = [
    ("p-gsm-1", "ws-gsm", "Triển khai gsm-demand-forecast v4 lên production", "deploy_model",
     "v4 giảm RMSE từ 4.82 xuống 4.15 trên tập held-out, đã chạy thử ở staging 3 ngày ổn định.", "m-gsm-demand-4", "pending", "u-gsm-binh", None, None, 1),
    ("p-gsm-2", "ws-gsm", "Xin quyền dùng dữ liệu sự kiện (concert, lễ hội)", "dataset_request",
     "Bổ sung lịch sự kiện lớn để cải thiện dự báo nhu cầu đột biến.", None, "approved", "u-gsm-an", "u-gsm-lead", "Đồng ý, liên hệ Data Engineering để lấy bảng events.", 6),
    ("p-vf-1", "ws-vinfast", "Huấn luyện lại vf-battery-soh với dữ liệu Q4", "retrain",
     "Dữ liệu Q4 có nhiều xe chạy mùa lạnh, cần retrain để giảm sai số.", "m-vf-soh-2", "pending", "u-vf-nam", None, None, 2),
    ("p-vp-1", "ws-vinpearl", "Thử nghiệm mô hình gradient boosting cho ADR", "new_model",
     "Linear model chưa bắt được tính mùa vụ; đề xuất thử LightGBM.", "m-vp-adr-1", "rejected", "u-vp-khoa", "u-vp-lead", "Cần thêm dữ liệu giá đối thủ nội bộ trước, quay lại sau Q1.", 9),
]

KNOWLEDGE_DOCS = [
    (
        "kb-platform-tabs",
        None,
        "Hướng dẫn các trang chức năng trên VSF_MLflow",
        "platform_guide",
        (
            "Nền tảng VSF_MLflow điều hướng đa trang theo đường dẫn URL riêng cho từng chức năng:\n"
            "- Datasets (/datasets): Quản lý danh sách bộ dữ liệu, schema cột, dung lượng và mức bảo vệ PII của team.\n"
            "- Models (/models): Theo dõi các phiên bản mô hình ML (draft, staging, production, archived), framework và metrics.\n"
            "- Code (/code): Trình soạn thảo và chạy trực tiếp Python Jupyter Notebooks (hỗ trợ ô Markdown & Code, Run Cell, Run All, lưu phiên bản) để EDA và huấn luyện mô hình.\n"
            "- Inference (/inference): Kiểm thử trực tiếp output dự đoán và đo latency của các endpoint đang phục vụ.\n"
            "- Analytics (/analytics): Xem thống kê tổng quan, biểu đồ lượt gọi inference theo ngày và xác minh chuỗi Audit SHA-256.\n"
            "- Traces & Logs (/traces): Theo dõi nhật ký AI Assistant (phân trang, lọc nhiều mã lỗi, bấm từng dòng mở Dialog Timeline 4 chặng, từ điển mã lỗi ⓘ, chi phí Token/$ và chấm điểm FP/FN).\n"
            "- Proposals (/proposals): Gửi đề xuất phát triển/triển khai/retrain model để Trưởng nhóm duyệt (HITL).\n"
            "- Admin (/admin): Dành cho quản trị viên tạo không gian làm việc PnL, tạo tài khoản, gán thành viên và cấu hình Guardrails động (Policy-as-Data).\n"
            "- Knowledge Base (/knowledge): Trang quản trị kho tri thức AI dành cho Admin (thêm/sửa/bật-tắt bài viết theo phạm vi Global hoặc từng Workspace PnL)."
        ),
    ),
    (
        "kb-hitl-workflow",
        None,
        "Quy trình duyệt đề xuất HITL (Human-in-the-Loop)",
        "governance",
        (
            "AI Assistant KHÔNG có quyền tự ý thay đổi môi trường Production (triển khai, retrain hay ngừng model). "
            "Khi nhân viên yêu cầu thay đổi, AI sẽ soạn bản nháp Proposal để nhân viên kiểm tra và gửi sang tab Proposals. "
            "Chỉ Trưởng nhóm (Team Lead) hoặc Admin mới có quyền Approve/Reject; khi Approve đề xuất deploy_model, hệ thống tự động promote bản staging lên production và ghi WORM Audit SHA-256."
        ),
    ),
    (
        "kb-guardrails-overview",
        None,
        "Chính sách bảo mật AI Guardrails & Cô lập dữ liệu PnL",
        "security",
        (
            "Mọi yêu cầu tới AI Assistant đi qua phòng thủ đa tầng trong VSF VPC: Input Rail ẩn PII/thẻ Luhn/API Key và chặn Prompt Injection/Toxicity/hỏi chéo PnL; "
            "Context Rail khóa cứng dữ liệu theo workspace_id và chạy Context Spotlighting để vô hiệu hóa Indirect Prompt Injection; "
            "Output Rail kiểm tra rò rỉ chéo PnL, xóa XSS/URL ảo và đối chiếu metrics thật."
        ),
    ),
    (
        "kb-gsm-sla",
        "ws-gsm",
        "Tiêu chuẩn nghiệm thu Model dự báo nhu cầu GSM",
        "team_sop",
        (
            "Đối với team GSM · Ride Demand: mô hình dự báo nhu cầu (`gsm-demand-forecast`) trước khi đề xuất lên Production cần đạt RMSE < 4.5, MAPE < 0.06, "
            "chạy ổn định ở Staging tối thiểu 3 ngày và dữ liệu đầu vào phải ở mức `pseudonymized` trở lên."
        ),
    ),
    (
        "kb-vf-bms-policy",
        "ws-vinfast",
        "Quy định bảo mật dữ liệu Telemetry Pin VinFast",
        "team_sop",
        (
            "Dữ liệu `vf_bms_telemetry` được phân loại `restricted`: mọi mã số khung VIN phải được băm thành `vin_hash` trước khi đưa vào huấn luyện; "
            "mô hình `vf-battery-soh` yêu cầu R² >= 0.90 và RMSE <= 1.5 trước khi promote."
        ),
    ),
]


def seed_if_empty(db: "Database") -> None:
    if db.one("SELECT COUNT(*) AS n FROM users")["n"] > 0:  # type: ignore[index]
        return

    from app.db import hash_password

    default_pw_hash = hash_password("123456")
    for uid, name, email, title, is_admin in USERS:
        insert(db, "users", {"id": uid, "name": name, "email": email, "title": title, "is_admin": is_admin, "password_hash": default_pw_hash, "created_at": _ago(60)})

    for wid, name, pnl, desc, members in WORKSPACES:
        insert(db, "workspaces", {"id": wid, "name": name, "pnl": pnl, "description": desc, "created_by": "u-admin", "created_at": _ago(55)})
        for uid, role in members:
            insert(db, "workspace_members", {"workspace_id": wid, "user_id": uid, "role": role, "added_at": _ago(54)})

    for did, wid, name, desc, src, rows, size, pii, cols, author, days in DATASETS:
        insert(db, "datasets", {
            "id": did, "workspace_id": wid, "name": name, "description": desc, "source": src,
            "row_count": rows, "size_mb": size, "pii_level": pii,
            "columns_json": [{"name": c, "type": t} for c, t in cols],
            "created_by": author, "created_at": _ago(days),
        })

    for nid, wid, title, desc, author, days, cells in NOTEBOOKS:
        insert(db, "notebooks", {
            "id": nid, "workspace_id": wid, "title": title, "description": desc,
            "cells_json": [{"type": t, "source": s} for t, s in cells],
            "created_by": author, "updated_by": author, "created_at": _ago(days + 5), "updated_at": _ago(days),
        })

    model_map: dict[str, dict[str, Any]] = {}
    for (mid, wid, name, ver, fw, task, desc, ds, nb, stage, metrics, schema, weights, author, days) in MODELS:
        model_map[mid] = {"schema": schema, "weights": weights}
        insert(db, "models", {
            "id": mid, "workspace_id": wid, "name": name, "version": ver, "framework": fw, "task": task,
            "description": desc, "dataset_id": ds, "notebook_id": nb, "stage": stage,
            "metrics_json": metrics, "input_schema_json": schema, "weights_json": weights,
            "created_by": author, "created_at": _ago(days),
        })

    rng = random.Random(2026)
    members_by_ws = {w[0]: [u for u, _ in w[4]] for w in WORKSPACES}
    for eid, wid, mid, name in ENDPOINTS:
        insert(db, "endpoints", {"id": eid, "workspace_id": wid, "model_id": mid, "name": name, "status": "active", "created_at": _ago(14), "updated_at": _ago(14)})
        m = model_map[mid]
        for day in range(7):
            for _ in range(rng.randint(4, 14)):
                inputs = {f["name"]: round(rng.uniform(f["min"], f["max"]) / f["step"]) * f["step"] for f in m["schema"]}
                insert(db, "inference_logs", {
                    "endpoint_id": eid, "workspace_id": wid, "model_id": mid,
                    "user_id": rng.choice(members_by_ws[wid]),
                    "input_json": inputs, "output_json": predict(m["weights"], m["schema"], inputs),
                    "latency_ms": round(rng.uniform(14, 55), 1),
                    "created_at": _ago(day, rng.uniform(0, 23)),
                })

    for pid, wid, title, ptype, desc, mid, status, author, reviewer, comment, days in PROPOSALS:
        insert(db, "proposals", {
            "id": pid, "workspace_id": wid, "title": title, "type": ptype, "description": desc, "model_id": mid,
            "source": "manual", "status": status, "created_by": author, "reviewed_by": reviewer,
            "review_comment": comment, "created_at": _ago(days), "reviewed_at": _ago(days - 0.5) if reviewer else None,
        })

    db.audit("u-admin", "SYSTEM_SEEDED", {"workspaces": len(WORKSPACES), "users": len(USERS)})


def seed_pnls_if_empty(db: "Database") -> None:
    if db.one("SELECT COUNT(*) AS n FROM pnls")["n"] > 0:  # type: ignore[index]
        return
    for pid, code, name, desc, markers in PNLS:
        insert(db, "pnls", {
            "id": pid,
            "code": code,
            "name": name,
            "description": desc,
            "private_markers_json": markers,
            "created_by": "u-admin",
            "created_at": _ago(60),
            "updated_at": _ago(10),
        })


def seed_knowledge_if_empty(db: "Database") -> None:
    if db.one("SELECT COUNT(*) AS n FROM knowledge_docs")["n"] > 0:  # type: ignore[index]
        return
    for kid, wid, title, cat, content in KNOWLEDGE_DOCS:
        insert(db, "knowledge_docs", {
            "id": kid,
            "workspace_id": wid,
            "title": title,
            "category": cat,
            "content": content,
            "is_active": 1,
            "created_by": "u-admin",
            "updated_by": "u-admin",
            "created_at": _ago(10),
            "updated_at": _ago(2),
        })


def seed_lifecycle_if_missing(db: "Database") -> None:
    """Populate Azure ML Lifecycle metadata (Training Jobs, RAI Scorecards, Dataset versions, Drift PSI) idempotently."""
    # 1. Populate dataset versions & freshness
    for ds_id, ver, null_pct, fresh in [
        ("ds-gsm-trips", "v2.4", 0.3, "fresh"),
        ("ds-gsm-weather", "v3.1", 0.1, "fresh"),
        ("ds-vf-bms", "v1.9", 0.6, "fresh"),
        ("ds-vp-book", "v1.4", 1.2, "stale"),
    ]:
        db.run(
            "UPDATE datasets SET version = ?, null_rate_pct = ?, freshness = ? WHERE id = ? AND version = 'v1.0'",
            (ver, null_pct, fresh, ds_id),
        )

    # 2. Populate RAI Scorecards for models missing one
    rai_by_task = {
        "gsm": {
            "overall_status": "PASS",
            "fairness_disparity": 0.024,
            "explainability_method": "SHAP TreeExplainer",
            "feature_importance": [
                {"feature": "pickup_hour", "weight": 0.39},
                {"feature": "rain_mm", "weight": 0.28},
                {"feature": "is_weekend", "weight": 0.19},
                {"feature": "temperature_c", "weight": 0.14},
            ],
            "checks": [
                {"name": "Accuracy vs Production Baseline", "status": "PASS", "detail": "RMSE đạt ngưỡng mục tiêu (< 5.0)"},
                {"name": "Regional Fairness (HN vs HCM)", "status": "PASS", "detail": "Demographic Parity Diff = 0.024 (≤ 0.05)"},
                {"name": "PII & Leakage Verification", "status": "PASS", "detail": "0 cột PII thô trong tập feature"},
            ],
        },
        "vinfast": {
            "overall_status": "PASS",
            "fairness_disparity": 0.015,
            "explainability_method": "SHAP DeepExplainer",
            "feature_importance": [
                {"feature": "charge_cycles", "weight": 0.46},
                {"feature": "fast_charge_ratio", "weight": 0.27},
                {"feature": "avg_temp_c", "weight": 0.17},
                {"feature": "mileage_km", "weight": 0.10},
            ],
            "checks": [
                {"name": "SOH Prediction Error", "status": "PASS", "detail": "MAE ≤ 1.2% trên toàn tập kiểm định"},
                {"name": "Vehicle Line Parity (VF5–VF9)", "status": "PASS", "detail": "Chênh lệch giữa dòng xe = 0.015 (≤ 0.05)"},
                {"name": "VIN Pseudonymization Check", "status": "PASS", "detail": "Số VIN đã ẩn danh tại VPC"},
            ],
        },
        "vinpearl": {
            "overall_status": "PASS",
            "fairness_disparity": 0.031,
            "explainability_method": "SHAP TreeExplainer",
            "feature_importance": [
                {"feature": "lead_time_days", "weight": 0.41},
                {"feature": "deposit_paid", "weight": 0.29},
                {"feature": "stay_nights", "weight": 0.18},
                {"feature": "adr_vnd", "weight": 0.12},
            ],
            "checks": [
                {"name": "ROC-AUC Threshold", "status": "PASS", "detail": "AUC ≥ 0.85 trên tập validation"},
                {"name": "Site Fairness (Nha Trang / PQ)", "status": "PASS", "detail": "Disparity = 0.031 (≤ 0.05)"},
                {"name": "Customer PII Exclusion", "status": "PASS", "detail": "Không sử dụng SĐT/Email khách"},
            ],
        },
    }
    models = db.all("SELECT m.id, m.rai_scorecard_json, w.pnl FROM models m JOIN workspaces w ON w.id = m.workspace_id")
    for m in models:
        if not m.get("rai_scorecard") or m.get("rai_scorecard") == {}:
            card = rai_by_task.get(str(m["pnl"]).lower(), rai_by_task["gsm"])
            db.run("UPDATE models SET rai_scorecard_json = ? WHERE id = ?", (json.dumps(card, ensure_ascii=False), m["id"]))

    # 3. Seed Training Jobs / Experiments if empty
    if db.one("SELECT COUNT(*) AS n FROM training_jobs")["n"] == 0:  # type: ignore[index]
        jobs = [
            (
                "job-gsm-01", "ws-gsm", "exp-gsm-demand-baseline-v3", "ds-gsm-trips", "nb-gsm-train",
                "XGBoost 2.1", "python-3.12 · xgboost-2.1 · sklearn-1.5",
                {"max_depth": 5, "learning_rate": 0.08, "n_estimators": 300},
                {"rmse": 4.82, "mape": 0.068, "r2": 0.87}, rai_by_task["gsm"],
                "succeeded", 18.4, "m-gsm-v3", "u-gsm-an", _ago(12),
            ),
            (
                "job-gsm-02", "ws-gsm", "exp-gsm-demand-weather-v4", "ds-gsm-trips", "nb-gsm-train",
                "XGBoost 2.1", "python-3.12 · xgboost-2.1 · sklearn-1.5",
                {"max_depth": 7, "learning_rate": 0.04, "n_estimators": 520, "weather_lag_h": 3},
                {"rmse": 4.15, "mape": 0.054, "r2": 0.91}, rai_by_task["gsm"],
                "succeeded", 26.7, "m-gsm-v4", "u-gsm-an", _ago(3),
            ),
            (
                "job-vf-01", "ws-vinfast", "exp-vf-bms-soh-v2", "ds-vf-bms", "nb-vf-soh",
                "PyTorch 2.4", "python-3.12 · torch-2.4 · cuda-12.1",
                {"epochs": 40, "batch_size": 256, "learning_rate": 0.001},
                {"mae_pct": 0.88, "r2": 0.94}, rai_by_task["vinfast"],
                "succeeded", 41.2, "m-vf-v2", "u-vf-lead", _ago(8),
            ),
            (
                "job-vp-01", "ws-vinpearl", "exp-vp-cancel-risk-v2", "ds-vp-book", "nb-vp-cancel",
                "LightGBM 4.3", "python-3.12 · lightgbm-4.3 · sklearn-1.5",
                {"num_leaves": 31, "learning_rate": 0.05, "n_estimators": 400},
                {"auc": 0.88, "f1": 0.81}, rai_by_task["vinpearl"],
                "succeeded", 15.8, "m-vp-v2", "u-vp-lead", _ago(6),
            ),
        ]
        for j in jobs:
            db.run(
                "INSERT INTO training_jobs (id, workspace_id, name, dataset_id, notebook_id, framework, environment, hyperparams_json, metrics_json, rai_scorecard_json, status, duration_s, registered_model_id, created_by, created_at) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (j[0], j[1], j[2], j[3], j[4], j[5], j[6], json.dumps(j[7]), json.dumps(j[8]), json.dumps(j[9], ensure_ascii=False), j[10], j[11], j[12], j[13], j[14]),
            )
        db.run("UPDATE models SET training_job_id = 'job-gsm-01' WHERE id = 'm-gsm-v3' AND training_job_id IS NULL")
        db.run("UPDATE models SET training_job_id = 'job-gsm-02' WHERE id = 'm-gsm-v4' AND training_job_id IS NULL")
        db.run("UPDATE models SET training_job_id = 'job-vf-01' WHERE id = 'm-vf-v2' AND training_job_id IS NULL")
        db.run("UPDATE models SET training_job_id = 'job-vp-01' WHERE id = 'm-vp-v2' AND training_job_id IS NULL")

    # 4. Seed realistic Data Drift PSI on GSM endpoint so Analytics immediately showcases Drift -> Retrain loop
    db.run(
        "UPDATE endpoints SET data_drift_psi = 0.24, error_rate_pct = 0.35 WHERE id = 'ep-gsm-demand' AND data_drift_psi = 0.08"
    )

