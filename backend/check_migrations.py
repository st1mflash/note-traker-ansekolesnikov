import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from dotenv import load_dotenv
from sqlalchemy.engine import make_url

root = Path(__file__).resolve().parent
load_dotenv(root.parent / ".env")
url = os.environ.get("TEST_DATABASE_URL", "")
if not url or not make_url(url).database.endswith("_test"):
    raise SystemExit("TEST_DATABASE_URL must end in _test")
config = Config(str(root / "alembic.ini"))
config.attributes["database_url"] = url
command.check(config)
