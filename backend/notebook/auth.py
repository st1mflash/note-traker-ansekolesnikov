from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from pwdlib import PasswordHash

from notebook.database import DbSession
from notebook.entities import Account
from notebook.settings import Settings

hasher = PasswordHash.recommended()
DUMMY_HASH = hasher.hash("unassigned-account-dummy-value")
bearer = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def authentication_error() -> HTTPException:
    return HTTPException(401, "Неверный email или пароль", headers={"WWW-Authenticate": "Bearer"})


def issue_token(user_id: UUID, config: Settings) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {"sub": str(user_id), "iat": now, "exp": now + timedelta(minutes=config.token_minutes)},
        config.jwt_secret,
        algorithm="HS256",
    )


def current_account(
    request: Request,
    session: DbSession,
    token: Annotated[str, Depends(bearer)],
) -> Account:
    try:
        payload = jwt.decode(
            token,
            request.app.state.config.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["sub", "iat", "exp"]},
        )
        account_id = UUID(payload["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError) as error:
        raise HTTPException(
            401, "Сессия недействительна", headers={"WWW-Authenticate": "Bearer"}
        ) from error
    account = session.get(Account, account_id)
    if account is None:
        raise HTTPException(401, "Сессия недействительна", headers={"WWW-Authenticate": "Bearer"})
    return account


SignedIn = Annotated[Account, Depends(current_account)]
