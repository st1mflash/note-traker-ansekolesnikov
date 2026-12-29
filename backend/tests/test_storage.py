import json
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from conftest import BACKEND, create
from sqlalchemy import delete, event, func, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from notebook.database import session_for_request
from notebook.dto import CreateEntry, EntryView
from notebook.entities import Account, Entry, Label
from notebook.seed import seed
from notebook.service import Notebook, timestamp


def test_starter_data_and_idempotent_seed(session, monkeypatch):
    data = json.loads((BACKEND / "notebook/data/starter.json").read_text(encoding="utf-8"))
    assert len(data) == 20
    assert len({row["id"] for row in data}) == 20
    assert any(len(row["title"]) == 120 for row in data)
    assert any(not row["body"] for row in data)
    assert any(not row["tags"] for row in data)
    assert any(len(row["tags"]) == 8 for row in data)
    for row in data:
        CreateEntry.model_validate(row)
        assert EntryView.model_validate(row).id.version == 4
    monkeypatch.setenv("DEMO_PASSWORD", "test-demo-password")
    assert seed(session) == 20
    assert seed(session) == 0
    assert session.scalar(select(func.count()).select_from(Entry)) == 20


def test_query_count_is_constant(client, alice, engine):
    create(client, alice, "Одна", ["метка"])
    selects = []

    def count(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            selects.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        assert client.get("/api/notes", headers=alice).status_code == 200
        baseline = len(selects)
        for i in range(8):
            create(client, alice, str(i), ["метка"])
        selects.clear()
        assert client.get("/api/notes", headers=alice).status_code == 200
        assert len(selects) == baseline
    finally:
        event.remove(engine, "before_cursor_execute", count)


def test_service_failure_can_be_rolled_back(session, monkeypatch):
    account = Account(
        email=f"rollback-{uuid4().hex}@example.com", password_hash="", created_at=timestamp()
    )
    session.add(account)
    session.flush()
    board = Notebook(session, account)

    def broken(*args):
        raise RuntimeError("write interrupted")

    monkeypatch.setattr(board, "sync_labels", broken)
    with pytest.raises(RuntimeError), session.begin_nested():
        board.create(CreateEntry(title="Не сохранится"))
    assert session.scalar(select(func.count()).select_from(Entry)) == 0


def test_unavailable_database_is_sanitized(client, application):
    def unavailable():
        raise OperationalError("postgresql://secret", {}, Exception("private failure"))

    application.dependency_overrides[session_for_request] = unavailable
    response = client.get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"detail": "База данных временно недоступна"}
    assert "secret" not in response.text and "private" not in response.text


def test_concurrent_accounts_can_create_the_same_new_tag(engine):
    suffix = uuid4().hex[:12]
    tag = "общий-" + suffix
    ids = [uuid4(), uuid4()]
    with Session(engine) as db, db.begin():
        for index, id in enumerate(ids):
            db.add(
                Account(
                    id=id,
                    email=f"parallel-{index}-{suffix}@example.com",
                    password_hash="",
                    created_at=timestamp(),
                )
            )

    def write(id):
        with Session(engine) as db, db.begin():
            owner = db.get(Account, id)
            return Notebook(db, owner).create(CreateEntry(title="Параллельная", tags=[tag])).id

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            entries = list(pool.map(write, ids))
        assert len(set(entries)) == 2
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(Label).where(Label.name == tag)) == 1
    finally:
        with Session(engine) as db, db.begin():
            db.execute(delete(Account).where(Account.id.in_(ids)))
            db.execute(delete(Label).where(Label.name == tag))


def test_migration_preserves_legacy_data_and_round_trips(engine):
    # Isolated temporary schema in the dedicated test database, never public/production.
    schema = "migration_test_" + uuid4().hex[:12]
    with engine.begin() as conn:
        conn.execute(CreateSchema(schema))
    scoped = engine.url.update_query_dict({"options": f"-csearch_path={schema}"})
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    config.attributes["database_url"] = scoped.render_as_string(hide_password=False)
    from sqlalchemy import create_engine

    scoped_engine = create_engine(scoped)
    legacy = uuid4()
    try:
        command.upgrade(config, "001_board")
        with scoped_engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO notes(id,title,body,position,created_at,updated_at) "
                    "VALUES(:id,'Старая записка','Текст',1024,now(),now())"
                ),
                {"id": legacy},
            )
        command.upgrade(config, "head")
        with scoped_engine.connect() as conn:
            row = conn.execute(
                text("SELECT title,owner_id FROM notes WHERE id=:id"), {"id": legacy}
            ).one()
            assert row.title == "Старая записка" and row.owner_id is not None
        command.downgrade(config, "001_board")
        command.upgrade(config, "head")
        command.downgrade(config, "base")
        command.upgrade(config, "head")
        command.check(config)
    finally:
        scoped_engine.dispose()
        with engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))
