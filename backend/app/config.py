from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(_BACKEND_DIR.parent / ".env")


@dataclass(frozen=True)
class Settings:
    openai_api_key: str
    openai_model: str
    openai_base_url: str
    db_path: str

    @property
    def openai_configured(self) -> bool:
        k = self.openai_api_key
        return bool(k and not k.startswith("sk-your-") and len(k) > 15)


def get_settings() -> Settings:
    return Settings(
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
        # Never pass an empty base_url to the OpenAI SDK (see earlier UnsupportedProtocol bug)
        openai_base_url=os.getenv("OPENAI_BASE_URL", "").strip() or "https://api.openai.com/v1",
        db_path=os.getenv("HUB_DB_PATH", str(_BACKEND_DIR / "data" / "vsf_ml_hub.db")),
    )
