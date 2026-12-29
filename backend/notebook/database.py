from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session


def session_for_request(request: Request) -> Iterator[Session]:
    with request.app.state.sessions() as session, session.begin():
        yield session


DbSession = Annotated[Session, Depends(session_for_request, scope="function")]
