"""Add optional per-exercise duration for timed holds."""

from alembic import op
import sqlalchemy as sa


revision = "0003_exercise_duration"
down_revision = "0002_email_auth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "exercise_records",
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("exercise_records", "duration_seconds")
