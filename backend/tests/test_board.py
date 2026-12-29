from uuid import UUID, uuid4

import pytest
from conftest import create
from sqlalchemy import select

from notebook.entities import Entry


def test_create_normalizes_and_ignores_server_fields(client, alice):
    first = create(client, alice)
    response = client.post(
        "/api/notes",
        headers=alice,
        json={
            "title": "  Новый заголовок  ",
            "body": "  Строка  ",
            "tags": [" Учёба ", "УЧЁБА", ""],
            "position": 99999,
            "ownerId": str(uuid4()),
        },
    )
    assert response.status_code == 201
    note = response.json()
    assert UUID(note["id"]).version == 4
    assert note["title"] == "Новый заголовок" and note["body"] == "Строка"
    assert note["tags"] == ["учёба"] and "ownerId" not in note
    assert note["position"] < first["position"]
    assert note["createdAt"].endswith("Z")
    assert note["updatedAt"] == note["createdAt"]
    assert client.get("/api/notes", headers=alice).json()[0]["id"] == note["id"]


@pytest.mark.parametrize(
    "payload",
    [
        {"title": "  "},
        {"title": "а" * 121},
        {"title": "Ок", "body": "x" * 5001},
        {"title": "Ок", "tags": [str(i) for i in range(11)]},
        {"title": "Ок", "tags": ["а" * 31]},
    ],
)
def test_create_validation(client, alice, payload):
    assert client.post("/api/notes", headers=alice, json=payload).status_code == 422


def test_filter_is_any_of_and_tags_are_current(client, alice):
    first = create(client, alice, "Учёба", ["учёба"])
    second = create(client, alice, "Дом", ["дом"])
    create(client, alice, "Без тегов")
    result = client.get("/api/notes?tags=учёба, ДОМ", headers=alice).json()
    assert {row["id"] for row in result} == {first["id"], second["id"]}
    assert client.get("/api/tags", headers=alice).json() == ["дом", "учёба"]
    client.delete(f"/api/notes/{first['id']}", headers=alice)
    assert client.get("/api/tags", headers=alice).json() == ["дом"]


def test_partial_edit_and_null_validation(client, alice):
    note = create(client, alice)
    response = client.patch(f"/api/notes/{note['id']}", headers=alice, json={"title": "Новое"})
    assert response.status_code == 200
    updated = response.json()
    assert updated["body"] == note["body"] and updated["createdAt"] == note["createdAt"]
    assert updated["updatedAt"] > note["updatedAt"]
    assert (
        client.patch(f"/api/notes/{note['id']}", headers=alice, json={"title": None}).status_code
        == 422
    )


def test_delete_is_empty_204_then_404(client, alice):
    note = create(client, alice)
    response = client.delete(f"/api/notes/{note['id']}", headers=alice)
    assert response.status_code == 204 and response.content == b""
    assert client.get(f"/api/notes/{note['id']}", headers=alice).status_code == 404


@pytest.mark.parametrize("operation", ["GET", "PATCH", "DELETE", "MOVE"])
def test_foreign_note_is_404(client, alice, bob, operation):
    note = create(client, alice, "Только для Алисы", ["секрет"])
    path = f"/api/notes/{note['id']}"
    response = (
        client.post(path + "/move", headers=bob, json={})
        if operation == "MOVE"
        else client.request(
            operation, path, headers=bob, json={"title": "Чужое"} if operation == "PATCH" else None
        )
    )
    assert response.status_code == 404 and response.json() == {"detail": "Note not found"}
    assert client.get("/api/notes", headers=bob).json() == []
    assert client.get("/api/tags", headers=bob).json() == []
    assert client.get("/api/notes?tags=секрет", headers=bob).json() == []


def test_owner_scoped_positions_and_invalid_neighbors(client, alice, bob):
    a = create(client, alice)
    b = create(client, bob)
    assert a["position"] == b["position"] == 1024
    for payload in [{"prevId": a["id"]}, {"prevId": b["id"]}, {"nextId": str(uuid4())}]:
        assert (
            client.post(f"/api/notes/{b['id']}/move", headers=bob, json=payload).status_code == 422
        )


def test_move_start_end_middle_and_timestamp(client, alice):
    created = [create(client, alice, str(i)) for i in range(3)]
    first, middle, last = list(reversed(created))
    moved = client.post(
        f"/api/notes/{last['id']}/move", headers=alice, json={"nextId": first["id"]}
    ).json()
    assert moved["position"] < first["position"] and moved["updatedAt"] > last["updatedAt"]
    assert (
        client.post(
            f"/api/notes/{last['id']}/move", headers=alice, json={"prevId": middle["id"]}
        ).status_code
        == 200
    )
    result = client.post(
        f"/api/notes/{last['id']}/move",
        headers=alice,
        json={"prevId": first["id"], "nextId": middle["id"]},
    )
    assert result.status_code == 200
    assert first["position"] < result.json()["position"] < middle["position"]


def test_move_renumbers_only_current_owner(client, alice, bob, session):
    old = [create(client, alice, str(i)) for i in range(3)]
    foreign = create(client, bob)
    rows = list(
        session.scalars(
            select(Entry)
            .where(Entry.id.in_([UUID(row["id"]) for row in old]))
            .order_by(Entry.position)
        )
    )
    rows[0].position = 0
    rows[1].position = 0.25
    rows[2].position = 2
    session.flush()
    response = client.post(
        f"/api/notes/{rows[2].id}/move",
        headers=alice,
        json={"prevId": str(rows[0].id), "nextId": str(rows[1].id)},
    )
    assert response.status_code == 200
    assert response.json()["position"] == 1536
    assert client.get(f"/api/notes/{foreign['id']}", headers=bob).json()["position"] == 1024


def test_rejects_nonadjacent_and_reversed_neighbors(client, alice):
    notes = [create(client, alice, str(i)) for i in range(4)][::-1]
    for prev, next in [(notes[0], notes[2]), (notes[2], notes[0])]:
        response = client.post(
            f"/api/notes/{notes[3]['id']}/move",
            headers=alice,
            json={"prevId": prev["id"], "nextId": next["id"]},
        )
        assert response.status_code == 422
