"""Migrate, seed, then grant table access. No grants run against an empty schema."""

import os

import psycopg
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from notebook.seed import seed
from notebook.settings import Settings


def grant_reader(database_url: str) -> None:
    password = os.environ.get("READER_PASSWORD", "")
    if len(password) < 16:
        raise RuntimeError("READER_PASSWORD must contain at least 16 characters")
    with psycopg.connect(
        database_url.replace("postgresql+psycopg://", "postgresql://")
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", ("notebook_reader",))
            exists = cursor.fetchone()
            statement = (
                "ALTER ROLE {} LOGIN PASSWORD {}" if exists else "CREATE ROLE {} LOGIN PASSWORD {}"
            )
            cursor.execute(
                sql.SQL(statement).format(sql.Identifier("notebook_reader"), sql.Literal(password))
            )
            cursor.execute("SELECT current_database()")
            database = cursor.fetchone()[0]
            cursor.execute(
                sql.SQL("GRANT CONNECT ON DATABASE {} TO notebook_reader").format(
                    sql.Identifier(database)
                )
            )
            cursor.execute("GRANT USAGE ON SCHEMA public TO notebook_reader")
            cursor.execute("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM notebook_reader")
            cursor.execute("GRANT SELECT ON notes, tags, note_tags TO notebook_reader")


def main():
    config = Settings.from_environment()
    alembic = Config("alembic.ini")
    alembic.attributes["database_url"] = config.database_url
    command.upgrade(alembic, "head")
    engine = create_engine(config.database_url)
    with Session(engine) as session, session.begin():
        count = seed(session)
    engine.dispose()
    grant_reader(config.database_url)
    print(f"Database ready; added {count} starter notes")


if __name__ == "__main__":
    main()
