import json
import sys
from pathlib import Path

from notebook.main import create_app
from notebook.settings import Settings

path = Path(__file__).resolve().parents[1] / "docs" / "openapi.json"
schema = create_app(
    Settings("sqlite+pysqlite:///:memory:", "schema-export-is-not-an-authentication-key")
).openapi()
rendered = json.dumps(schema, ensure_ascii=False, indent=2) + "\n"
if "--check" in sys.argv:
    if not path.exists() or path.read_text(encoding="utf-8") != rendered:
        raise SystemExit("OpenAPI is stale; run: uv run python export_api.py")
    print("OpenAPI is current")
else:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(rendered, encoding="utf-8")
    print("Exported docs/openapi.json")
