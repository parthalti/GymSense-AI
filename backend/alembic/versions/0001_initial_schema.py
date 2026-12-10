"""Create the initial GymSense schema, including existing local installs."""

from alembic import op
import sqlalchemy as sa


revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def _ensure_index(table_name: str, index_name: str, columns: list[str], unique: bool = False) -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {item["name"] for item in inspector.get_indexes(table_name)}
    if index_name not in existing:
        op.create_index(index_name, table_name, columns, unique=unique)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())

    # Earlier local builds used SQLAlchemy create_all at startup. Reuse those
    # tables rather than attempting to recreate them when Alembic is adopted.
    if "users" not in tables:
        op.create_table(
            "users",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("full_name", sa.String(length=120), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("password_hash", sa.String(length=255), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
    _ensure_index("users", "ix_users_id", ["id"])
    _ensure_index("users", "ix_users_email", ["email"], unique=True)

    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "workout_sessions" not in tables:
        op.create_table(
            "workout_sessions",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("duration_seconds", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
    _ensure_index("workout_sessions", "ix_workout_sessions_id", ["id"])
    _ensure_index("workout_sessions", "ix_workout_sessions_user_id", ["user_id"])

    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "exercise_records" not in tables:
        op.create_table(
            "exercise_records",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("session_id", sa.Integer(), nullable=False),
            sa.Column("exercise_name", sa.String(length=80), nullable=False),
            sa.Column("reps", sa.Integer(), nullable=False),
            sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["session_id"], ["workout_sessions.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
    _ensure_index("exercise_records", "ix_exercise_records_id", ["id"])
    _ensure_index("exercise_records", "ix_exercise_records_session_id", ["session_id"])


def downgrade() -> None:
    op.drop_index("ix_exercise_records_session_id", table_name="exercise_records")
    op.drop_index("ix_exercise_records_id", table_name="exercise_records")
    op.drop_table("exercise_records")
    op.drop_index("ix_workout_sessions_user_id", table_name="workout_sessions")
    op.drop_index("ix_workout_sessions_id", table_name="workout_sessions")
    op.drop_table("workout_sessions")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_index("ix_users_id", table_name="users")
    op.drop_table("users")
