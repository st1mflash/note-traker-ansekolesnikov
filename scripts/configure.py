"""Create local secrets once; never overwrite existing configuration."""

from pathlib import Path
from secrets import token_urlsafe

root = Path(__file__).resolve().parents[1]
target = root / ".env"
if target.exists():
    print(".env already exists; left unchanged")
else:
    password = token_urlsafe(24)
    target.write_text(
        f"POSTGRES_USER=notebook\nPOSTGRES_DB=notebook\nPOSTGRES_PASSWORD={password}\n"
        f"JWT_SECRET={token_urlsafe(48)}\nDEMO_PASSWORD={token_urlsafe(16)}\n"
        f"READER_PASSWORD={token_urlsafe(24)}\n"
        f"DATABASE_URL=postgresql+psycopg://notebook:{password}@localhost:55432/notebook\n"
        f"TEST_DATABASE_URL=postgresql+psycopg://notebook:{password}@localhost:55432/notebook_test\n"
        "WEB_PORT=8080\nAPI_PORT=8001\nDB_PORT=55432\n",
        encoding="utf-8",
    )
    print("Created .env with random local secrets; values are not printed")
