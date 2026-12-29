"""Build a portable source archive without secrets, caches or installed packages."""

import os
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
output = root / "releases" / (root.name + ".zip")
output.parent.mkdir(exist_ok=True)
excluded = {
    ".git",
    ".idea",
    ".tools",
    ".cache",
    ".venv",
    "node_modules",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    "coverage",
    "test-results",
    "playwright-report",
    "releases",
}
count = 0
with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for directory, folders, filenames in os.walk(root):
        folders[:] = sorted(folder for folder in folders if folder not in excluded)
        for filename in sorted(filenames):
            if filename.startswith(".env") and filename != ".env.example":
                continue
            if filename.endswith((".pyc", ".pyo", ".db")):
                continue
            path = Path(directory) / filename
            archive.write(path, (Path(root.name) / path.relative_to(root)).as_posix())
            count += 1
with ZipFile(output) as archive:
    assert archive.testzip() is None
    assert not any(Path(name).name == ".env" for name in archive.namelist())
print(
    f"Created releases/{output.name}: {count} files, {output.stat().st_size // 1024} KiB"
)
