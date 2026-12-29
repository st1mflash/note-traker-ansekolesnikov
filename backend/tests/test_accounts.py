from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from conftest import TEST_KEY, account
from sqlalchemy import select

from notebook.entities import Account


def test_registration_normalizes_email_and_hides_password(client, session):
    response = client.post(
        "/api/auth/register", json={"email": " Alice@Example.COM ", "password": "secure-password"}
    )
    assert response.status_code == 201
    assert set(response.json()) == {"id", "email"}
    assert response.json()["email"] == "alice@example.com"
    stored = session.scalar(select(Account).where(Account.email == "alice@example.com"))
    assert stored.password_hash.startswith("$argon2id$")
    assert "secure-password" not in stored.password_hash


@pytest.mark.parametrize(
    "data",
    [
        {"email": "broken", "password": "12345678"},
        {"email": "valid@example.com", "password": "short"},
        {"email": "valid@example.com", "password": "x" * 129},
        {"email": "valid@example.com"},
    ],
)
def test_invalid_registration(client, data):
    response = client.post("/api/auth/register", json=data)
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], list)


def test_duplicate_email_is_case_insensitive(client):
    account(client, "alice@example.com")
    assert (
        client.post(
            "/api/auth/register", json={"email": "ALICE@example.com", "password": "secure-password"}
        ).status_code
        == 409
    )


def test_login_and_me(client, alice):
    response = client.get("/api/me", headers=alice)
    assert response.status_code == 200
    assert set(response.json()) == {"id", "email"}
    payload = jwt.decode(alice["Authorization"][7:], TEST_KEY, algorithms=["HS256"])
    assert set(payload) == {"sub", "iat", "exp"}
    assert payload["exp"] - payload["iat"] == 3600


def test_wrong_and_unknown_credentials_match(client, alice):
    email = client.get("/api/me", headers=alice).json()["email"]
    wrong = client.post("/api/auth/login", data={"username": email, "password": "wrong"})
    unknown = client.post(
        "/api/auth/login", data={"username": "unknown@example.com", "password": "wrong"}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "Неверный email или пароль"}


@pytest.mark.parametrize("variant", ["missing", "expired", "invalid", "deleted"])
def test_rejects_invalid_sessions(client, variant):
    headers = {}
    if variant in {"expired", "deleted"}:
        now = datetime.now(UTC)
        payload = {
            "sub": str(uuid4()),
            "iat": now,
            "exp": now + timedelta(minutes=-1 if variant == "expired" else 10),
        }
        headers = {"Authorization": "Bearer " + jwt.encode(payload, TEST_KEY, algorithm="HS256")}
    elif variant == "invalid":
        headers = {"Authorization": "Bearer not-a-token"}
    response = client.get("/api/me", headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "method,path,data",
    [
        ("GET", "/api/notes", None),
        ("GET", "/api/tags", None),
        ("POST", "/api/notes", {"title": "Новая"}),
        ("GET", f"/api/notes/{uuid4()}", None),
        ("PATCH", f"/api/notes/{uuid4()}", {"title": "Правка"}),
        ("DELETE", f"/api/notes/{uuid4()}", None),
        ("POST", f"/api/notes/{uuid4()}/move", {}),
    ],
)
def test_all_note_endpoints_require_login(client, method, path, data):
    assert client.request(method, path, json=data).status_code == 401


def test_invalid_password_is_not_reflected_in_validation_response(client):
    password = "sensitive-password-" + "x" * 150
    response = client.post(
        "/api/auth/register", json={"email": "safe@example.com", "password": password}
    )
    assert response.status_code == 422
    assert password not in response.text
    for issue in response.json()["detail"]:
        assert set(issue) <= {"type", "loc", "msg"}
