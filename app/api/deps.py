from typing import Annotated
from fastapi import Depends, HTTPException, status
from app.api.auth import get_current_user
from app.db.models import User, UserRole

def require_roles(*allowed: UserRole):
    async def _checker(user: Annotated[User, Depends(get_current_user)]):
        if user.role not in allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Недостаточно прав")
        return user
    return _checker
