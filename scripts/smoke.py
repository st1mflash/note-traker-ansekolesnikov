"""Check real HTTP, reader privileges and optional stop/start persistence."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

import psycopg
from psycopg.errors import InsufficientPrivilege
from sqlalchemy.engine import make_url
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
parser = argparse.ArgumentParser()
parser.add_argument("--restart", action="store_true")
args = parser.parse_args()
base = "http://127.0.0.1:" + os.environ.get("WEB_PORT", "8080") + "/api"


def call(path, body=None, token=None, form=False):
    from urllib.parse import urlencode

    data = (
        (urlencode(body) if form else json.dumps(body)).encode()
        if body is not None
        else None
    )
    headers = {
        "Content-Type": "application/x-www-form-urlencoded"
        if form
        else "application/json"
    }
    if token:
        headers["Authorization"] = "Bearer " + token
    with urlopen(
        Request(base + path, data=data, headers=headers), timeout=10
    ) as response:
        return json.load(response)


email = "smoke-" + uuid4().hex + "@example.com"
password = uuid4().hex
call("/auth/register", {"email": email, "password": password})
token = call("/auth/login", {"username": email, "password": password}, form=True)[
    "access_token"
]
note = call("/notes", {"title": "Проверка сохранности", "tags": ["проверка"]}, token)
if args.restart:
    subprocess.run(["docker", "compose", "stop", "db"], cwd=ROOT, check=True)
    try:
        call("/health")
    except HTTPError as error:
        assert error.code == 503
        assert json.load(error) == {"detail": "База данных временно недоступна"}
    else:
        raise AssertionError("Health must return 503 when PostgreSQL is stopped")
    print("Stopped database returns sanitized 503: OK")
    subprocess.run(
        ["docker", "compose", "stop", "web", "api", "db"], cwd=ROOT, check=True
    )
    subprocess.run(["docker", "compose", "up", "-d", "--wait"], cwd=ROOT, check=True)
    for _ in range(50):
        try:
            call("/health")
            break
        except URLError:
            time.sleep(0.2)
assert call("/notes/" + note["id"], token=token)["title"] == note["title"]
print("HTTP and persisted note: OK")

url = make_url(os.environ["DATABASE_URL"]).set(
    drivername="postgresql",
    username="notebook_reader",
    password=os.environ["READER_PASSWORD"],
)
with psycopg.connect(url.render_as_string(hide_password=False)) as connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT count(*) FROM notes")
        assert cursor.fetchone()[0] >= 20
        for statement in [
            "SELECT 1 FROM users LIMIT 1",
            "DELETE FROM notes WHERE false",
        ]:
            try:
                cursor.execute(statement)
            except InsufficientPrivilege:
                connection.rollback()
            else:
                raise AssertionError("Reader unexpectedly has forbidden privileges")
print("Reader SELECT notes / denied users / denied writes: OK")
# Remove only the account created by this invocation, identified by its exact random email.
with psycopg.connect(
    os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")
) as connection:
    connection.execute("DELETE FROM users WHERE email = %s", (email,))
