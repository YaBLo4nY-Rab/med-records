import asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.db.models import User, UserRole


async def main():
    async with SessionLocal() as session:  # type: AsyncSession
        res = await session.execute(select(User).where(User.email == settings.ADMIN_EMAIL))
        existing = res.scalar_one_or_none()
        if existing:
            print(f"[seed] admin уже существует: {existing.email}")
            return

        admin = User(
            email=settings.ADMIN_EMAIL,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role=UserRole.ADMIN,
        )
        session.add(admin)
        await session.commit()
        print(f"[seed] admin создан: {settings.ADMIN_EMAIL}")


if __name__ == "__main__":
    asyncio.run(main())
