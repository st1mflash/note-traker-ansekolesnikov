from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session, selectinload

from notebook.dto import CreateEntry, EditEntry, EntryView, MoveEntry
from notebook.entities import Account, Entry, Label, note_tags

STEP = 1024.0


def timestamp() -> datetime:
    return datetime.now(UTC)


def present(entry: Entry) -> EntryView:
    return EntryView(
        id=entry.id,
        title=entry.title,
        body=entry.body,
        tags=[label.name for label in entry.tags],
        position=entry.position,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


class Notebook:
    def __init__(self, session: Session, owner: Account):
        self.db = session
        self.owner = owner

    def query(self):
        return select(Entry).where(Entry.owner_id == self.owner.id)

    def lock(self) -> None:
        # Serialize mutations of one board; another account uses a different lock.
        self.db.execute(select(Account.id).where(Account.id == self.owner.id).with_for_update())

    def get(self, entry_id: UUID) -> Entry:
        entry = self.db.scalar(self.query().where(Entry.id == entry_id))
        if entry is None:
            raise HTTPException(404, "Note not found")
        return entry

    def list(self, tags: list[str] | None = None) -> list[Entry]:
        query = self.query().options(selectinload(Entry.tags)).order_by(Entry.position, Entry.id)
        if tags:
            query = query.where(Entry.tags.any(Label.name.in_(tags)))
        return list(self.db.scalars(query))

    def labels(self) -> list[str]:
        query = (
            select(Label.name)
            .join(note_tags, note_tags.c.tag_id == Label.id)
            .join(Entry, Entry.id == note_tags.c.note_id)
            .where(Entry.owner_id == self.owner.id)
            .distinct()
            .order_by(Label.name)
        )
        return list(self.db.scalars(query))

    def sync_labels(self, entry: Entry, names: list[str]) -> None:
        if not names:
            entry.tags = []
            return
        # A UNIQUE constraint and UPSERT handle the same new tag in concurrent accounts.
        insert = pg_insert if self.db.bind.dialect.name == "postgresql" else sqlite_insert
        for name in names:
            self.db.execute(
                insert(Label)
                .values(id=uuid4(), name=name)
                .on_conflict_do_nothing(
                    index_elements=[Label.name],
                )
            )
        entry.tags = list(
            self.db.scalars(select(Label).where(Label.name.in_(names)).order_by(Label.name))
        )

    def create(self, data: CreateEntry) -> Entry:
        self.lock()
        first = self.db.scalar(
            select(func.min(Entry.position)).where(Entry.owner_id == self.owner.id)
        )
        now = timestamp()
        entry = Entry(
            owner_id=self.owner.id,
            title=data.title,
            body=data.body,
            position=STEP if first is None else first - STEP,
            created_at=now,
            updated_at=now,
        )
        self.db.add(entry)
        self.sync_labels(entry, data.tags)
        self.db.flush()
        return entry

    def edit(self, entry_id: UUID, data: EditEntry) -> Entry:
        self.lock()
        entry = self.get(entry_id)
        values = data.model_dump(exclude_unset=True)
        for field in ("title", "body"):
            if field in values:
                setattr(entry, field, values[field])
        if "tags" in values:
            self.sync_labels(entry, values["tags"])
        if values:
            entry.updated_at = timestamp()
        self.db.flush()
        return entry

    def delete(self, entry_id: UUID) -> None:
        self.lock()
        self.db.delete(self.get(entry_id))
        self.db.flush()

    def move(self, entry_id: UUID, neighbors: MoveEntry) -> Entry:
        self.lock()
        entry = self.get(entry_id)
        others = [item for item in self.list() if item.id != entry_id]
        ids = [item.id for item in others]
        if neighbors.prev_id is None:
            target = 0
        elif neighbors.prev_id in ids:
            target = ids.index(neighbors.prev_id) + 1
        else:
            raise HTTPException(422, "Соседняя записка не найдена")
        expected_next = ids[target] if target < len(ids) else None
        if neighbors.next_id != expected_next:
            raise HTTPException(422, "Укажите соседние записки в правильном порядке")
        now = timestamp()
        if 0 < target < len(others) and others[target].position - others[target - 1].position < 1:
            for index, item in enumerate(others):
                item.position = (index + 1) * STEP
                item.updated_at = now
        before = others[target - 1].position if target else None
        after = others[target].position if target < len(others) else None
        if before is not None and after is not None:
            entry.position = before + (after - before) / 2
        elif before is not None:
            entry.position = before + STEP
        elif after is not None:
            entry.position = after - STEP
        else:
            entry.position = STEP
        entry.updated_at = now
        self.db.flush()
        return entry
