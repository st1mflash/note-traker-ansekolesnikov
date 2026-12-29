"""Run checks without rewriting generated or application files."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--side", choices=["all", "backend", "frontend"], default="all")
parser.add_argument(
    "--e2e", action="store_true", help="Requires the Compose stack on port 8080"
)
args = parser.parse_args()
backend = ROOT / "backend"
python = backend / (
    ".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python"
)
npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
node = shutil.which("node")


def run(command: list[str], cwd: Path) -> None:
    print("\n> " + " ".join(str(part) for part in command), flush=True)
    subprocess.run([str(part) for part in command], cwd=cwd, check=True)


try:
    if args.side in {"all", "backend"}:
        if not python.exists():
            raise SystemExit("Install backend dependencies first: cd backend; uv sync")
        run([python, "-m", "ruff", "format", "--check", "."], backend)
        run([python, "-m", "ruff", "check", "."], backend)
        run([python, "-m", "pytest", "-q"], backend)
        run([python, "check_migrations.py"], backend)
        run([python, "export_api.py", "--check"], backend)
    if args.side in {"all", "frontend"}:
        if not npm or not node:
            raise SystemExit("Node.js and npm are required")
        frontend = ROOT / "frontend"
        run([node, "scripts/check-api-types.mjs"], frontend)
        for task in ["lint", "typecheck", "test", "build"]:
            run([npm, "run", task], frontend)
    if args.e2e:
        if not npm:
            raise SystemExit("npm is required")
        run([npm, "run", "test:e2e"], ROOT / "frontend")
except subprocess.CalledProcessError as error:
    raise SystemExit(error.returncode) from error
print("\nAll requested checks passed")
