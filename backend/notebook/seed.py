import json
import os
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from notebook.auth import hasher
from notebook.dto import CreateEntry, EntryView
from notebook.entities import DEMO_EMAIL, DEMO_ID, Account, Entry
from notebook.service import Notebook, timestamp


def seed(session: Session) -> int:
    account = session.get(Account, DEMO_ID)
    if account is None:
        account = Account(id=DEMO_ID, email=DEMO_EMAIL, password_hash="", created_at=timestamp())
        session.add(account)
        session.flush()
    password = os.environ.get("DEMO_PASSWORD", "")
    if not 8 <= len(password) <= 128:
        raise RuntimeError("DEMO_PASSWORD must contain 8–128 characters")
    if not account.password_hash or not hasher.verify(password, account.password_hash):
        account.password_hash = hasher.hash(password)
    if session.scalar(select(func.count()).select_from(Entry)):
        return 0
    rows = json.loads((Path(__file__).parent / "data" / "starter.json").read_text(encoding="utf-8"))
    board = Notebook(session, account)
    board.lock()
    for row in rows:
        data = CreateEntry.model_validate(row)
        wire = EntryView.model_validate(row)
        entry = Entry(
            id=wire.id,
            owner_id=account.id,
            title=data.title,
            body=data.body,
            position=wire.position,
            created_at=wire.created_at,
            updated_at=wire.updated_at,
        )
        session.add(entry)
        board.sync_labels(entry, data.tags)
    session.flush()
    return len(rows)
