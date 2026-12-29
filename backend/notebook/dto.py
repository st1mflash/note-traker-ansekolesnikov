from __future__ import annotations

import re
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator
from pydantic.alias_generators import to_camel


class WireModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


def clean_tags(values: list[str]) -> list[str]:
    tags = sorted({value.strip().lower() for value in values if value.strip()})
    if len(tags) > 10:
        raise ValueError("Можно добавить не больше 10 тегов")
    if any(len(tag) > 30 for tag in tags):
        raise ValueError("Тег должен быть не длиннее 30 символов")
    return tags


class CreateEntry(WireModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(default="", max_length=5000)
    tags: list[str] = Field(default_factory=list)

    @field_validator("title", "body", mode="before")
    @classmethod
    def trim(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("tags")
    @classmethod
    def normalize(cls, value: list[str]) -> list[str]:
        return clean_tags(value)


class EditEntry(WireModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    body: str | None = Field(default=None, max_length=5000)
    tags: list[str] | None = None

    @field_validator("title", "body", "tags", mode="before")
    @classmethod
    def provided_value(cls, value: object) -> object:
        if value is None:
            raise ValueError("Поле нельзя обнулить")
        return value.strip() if isinstance(value, str) else value

    @field_validator("tags")
    @classmethod
    def normalize(cls, value: list[str]) -> list[str]:
        return clean_tags(value)


class MoveEntry(WireModel):
    prev_id: UUID | None = None
    next_id: UUID | None = None


class EntryView(WireModel):
    id: UUID
    title: str
    body: str
    tags: list[str]
    position: float
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def utc_string(self, value: datetime) -> str:
        from datetime import UTC

        return (
            (value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC))
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z")
        )


class Signup(WireModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def email_format(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        email = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise ValueError("Укажите email в формате name@example.ru")
        return email


class AccountView(WireModel):
    id: UUID
    email: str


class AccessToken(BaseModel):
    access_token: str
    token_type: str = "bearer"


class Health(BaseModel):
    status: str
