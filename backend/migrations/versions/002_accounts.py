"""Give existing notes a demo owner without deleting their contents."""

from uuid import UUID

import sqlalchemy as sa
from alembic import op

revision = "002_accounts"
down_revision = "001_board"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email"),
    )
    users = sa.table(
        "users",
        sa.column("id", sa.Uuid()),
        sa.column("email", sa.String()),
        sa.column("password_hash", sa.String()),
        sa.column("created_at", sa.DateTime()),
    )
    from datetime import UTC, datetime

    op.bulk_insert(
        users,
        [
            {
                "id": UUID("9b56b120-5bac-4dda-8bda-18e9d8bd6af0"),
                "email": "demo@listok.local",
                "password_hash": "",
                "created_at": datetime.now(UTC),
            }
        ],
    )
    op.add_column("notes", sa.Column("owner_id", sa.Uuid(), nullable=True))
    op.execute(sa.text("UPDATE notes SET owner_id = '9b56b120-5bac-4dda-8bda-18e9d8bd6af0'"))
    with op.batch_alter_table("notes") as batch:
        batch.alter_column("owner_id", existing_type=sa.Uuid(), nullable=False)
        batch.create_foreign_key(
            "fk_notes_owner", "users", ["owner_id"], ["id"], ondelete="CASCADE"
        )
    op.create_index("ix_notes_owner_position", "notes", ["owner_id", "position"])


def downgrade():
    op.drop_index("ix_notes_owner_position", table_name="notes")
    with op.batch_alter_table("notes") as batch:
        batch.drop_constraint("fk_notes_owner", type_="foreignkey")
        batch.drop_column("owner_id")
    op.drop_table("users")
