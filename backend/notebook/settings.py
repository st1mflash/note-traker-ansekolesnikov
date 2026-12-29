from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    database_url: str
    jwt_secret: str
    token_minutes: int = 60

    @classmethod
    def from_environment(cls) -> Settings:
        load_dotenv(ROOT / ".env", override=False)
        database_url = os.environ.get("DATABASE_URL", "")
        secret = os.environ.get("JWT_SECRET", "")
        if not database_url:
            raise RuntimeError("DATABASE_URL is required; run scripts/configure.py")
        if len(secret.encode()) < 32:
            raise RuntimeError("JWT_SECRET must contain at least 32 bytes")
        return cls(database_url=database_url, jwt_secret=secret)
