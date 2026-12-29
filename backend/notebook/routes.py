from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from notebook.auth import DUMMY_HASH, SignedIn, authentication_error, hasher, issue_token
from notebook.database import DbSession
from notebook.dto import (
    AccessToken,
    AccountView,
    CreateEntry,
    EditEntry,
    EntryView,
    MoveEntry,
    Signup,
)
from notebook.entities import Account
from notebook.service import Notebook, present, timestamp

router = APIRouter(prefix="/api", responses={503: {"description": "Database unavailable"}})
SIGNED_IN_ERRORS = {401: {"description": "A valid Bearer token is required"}}
ENTRY_ERRORS = {**SIGNED_IN_ERRORS, 404: {"description": "Note not found or owned by another user"}}


@router.post(
    "/auth/register",
    response_model=AccountView,
    status_code=201,
    tags=["accounts"],
    responses={409: {"description": "Email already registered"}},
)
def signup(data: Signup, session: DbSession):
    if session.scalar(select(Account).where(Account.email == data.email)):
        raise HTTPException(409, "Этот email уже зарегистрирован")
    account = Account(
        email=data.email, password_hash=hasher.hash(data.password), created_at=timestamp()
    )
    try:
        with session.begin_nested():
            session.add(account)
            session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "Этот email уже зарегистрирован") from error
    return AccountView(id=account.id, email=account.email)


@router.post(
    "/auth/login",
    response_model=AccessToken,
    status_code=200,
    tags=["accounts"],
    responses=SIGNED_IN_ERRORS,
)
def signin(
    request: Request,
    session: DbSession,
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
):
    account = session.scalar(select(Account).where(Account.email == form.username.strip().lower()))
    stored_hash = account.password_hash if account and account.password_hash else DUMMY_HASH
    valid = len(form.password) <= 128 and hasher.verify(form.password, stored_hash)
    if account is None or not account.password_hash or not valid:
        raise authentication_error()
    return AccessToken(access_token=issue_token(account.id, request.app.state.config))


@router.get(
    "/me",
    response_model=AccountView,
    status_code=200,
    tags=["accounts"],
    responses=SIGNED_IN_ERRORS,
)
def who_am_i(user: SignedIn):
    return AccountView(id=user.id, email=user.email)


def notebook(session: DbSession, user: SignedIn) -> Notebook:
    return Notebook(session, user)


Board = Annotated[Notebook, Depends(notebook)]


@router.get(
    "/notes",
    response_model=list[EntryView],
    status_code=200,
    tags=["notes"],
    responses=SIGNED_IN_ERRORS,
)
def list_entries(board: Board, tags: str = Query(default="")):
    selected = [tag.strip().lower() for tag in tags.split(",") if tag.strip()]
    return [present(entry) for entry in board.list(selected)]


@router.get(
    "/tags", response_model=list[str], status_code=200, tags=["notes"], responses=SIGNED_IN_ERRORS
)
def list_tags(board: Board):
    return board.labels()


@router.get(
    "/notes/{entry_id}",
    response_model=EntryView,
    status_code=200,
    tags=["notes"],
    responses=ENTRY_ERRORS,
)
def read_entry(entry_id: UUID, board: Board):
    return present(board.get(entry_id))


@router.post(
    "/notes", response_model=EntryView, status_code=201, tags=["notes"], responses=SIGNED_IN_ERRORS
)
def create_entry(data: CreateEntry, board: Board):
    return present(board.create(data))


@router.patch(
    "/notes/{entry_id}",
    response_model=EntryView,
    status_code=200,
    tags=["notes"],
    responses=ENTRY_ERRORS,
)
def edit_entry(entry_id: UUID, data: EditEntry, board: Board):
    return present(board.edit(entry_id, data))


@router.delete("/notes/{entry_id}", status_code=204, tags=["notes"], responses=ENTRY_ERRORS)
def remove_entry(entry_id: UUID, board: Board):
    board.delete(entry_id)
    return Response(status_code=204)


@router.post(
    "/notes/{entry_id}/move",
    response_model=EntryView,
    status_code=200,
    tags=["notes"],
    responses=ENTRY_ERRORS,
)
def move_entry(entry_id: UUID, data: MoveEntry, board: Board):
    return present(board.move(entry_id, data))
