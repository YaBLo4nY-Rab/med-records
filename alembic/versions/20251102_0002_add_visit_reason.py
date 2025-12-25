# alembic/versions/20251102_0002_add_visit_reason.py
from alembic import op
import sqlalchemy as sa

revision = "20251102_0002_add_visit_reason"
down_revision = "20251019_0001_initial"
branch_labels = None
depends_on = None

def upgrade() -> None:
    
    op.execute("""
    DO $$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_name = 'appointments' AND column_name = 'visit_reason'
        ) THEN
            ALTER TABLE appointments ADD COLUMN visit_reason TEXT NULL;
        END IF;
    END
    $$;
    """)

def downgrade() -> None:

    op.execute("""
    DO $$
    BEGIN
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_name = 'appointments' AND column_name = 'visit_reason'
        ) THEN
            ALTER TABLE appointments DROP COLUMN visit_reason;
        END IF;
    END
    $$;
    """)
