import os
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from notebook.database import session_for_request
from notebook.main import create_app
from notebook.settings import Settings

BACKEND = Path(__file__).resolve().parents[1]
TEST_KEY = "a-test-only-key-with-more-than-thirty-two-bytes"


@pytest.fixture(scope="session")
def engine():
    load_dotenv(BACKEND.parent / ".env")
    url = os.environ.get("TEST_DATABASE_URL", "")
    if not url or not make_url(url).database.endswith("_test"):
        pytest.fail("TEST_DATABASE_URL must point to a dedicated database ending in _test")
    engine = create_engine(url, pool_pre_ping=True)
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    config.attributes["database_url"] = url
    command.upgrade(config, "head")
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine) -> Iterator[Session]:
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(
            bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
        ) as session:
            yield session
        transaction.rollback()


@pytest.fixture
def application(session):
    app = create_app(
        Settings(str(session.bind.engine.url.render_as_string(hide_password=False)), TEST_KEY)
    )
    app.dependency_overrides[session_for_request] = lambda: session
    yield app
    app.dependency_overrides.clear()
    app.state.engine.dispose()


@pytest.fixture
def client(application):
    with TestClient(application) as client:
        yield client


def account(client, email=None):
    email = email or f"test-{uuid4().hex}@example.com"
    password = "a-good-test-password"
    response = client.post("/api/auth/register", json={"email": email, "password": password})
    assert response.status_code == 201, response.text
    token = client.post("/api/auth/login", data={"username": email, "password": password}).json()[
        "access_token"
    ]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def alice(client):
    return account(client)


@pytest.fixture
def bob(client):
    return account(client)


def create(client, headers, title="Мысль", tags=None):
    response = client.post(
        "/api/notes",
        headers=headers,
        json={"title": title, "body": "Текст записки", "tags": tags or []},
    )
    assert response.status_code == 201, response.text
    return response.json()
