# app/nosql/mongo.py
from __future__ import annotations

import os
from typing import Any, Optional

from app.core.config import settings

_DRIVER = os.getenv("MONGO_DRIVER", "motor").strip().lower() or "motor"

_client: Optional[Any] = None


async def _get_client() -> Any:
    global _client
    if _client is not None:
        return _client

    uri = settings.MONGO_URI

    if _DRIVER == "pymongo":

        from pymongo import AsyncMongoClient  # type: ignore
        _client = AsyncMongoClient(uri)
    else:

        from motor.motor_asyncio import AsyncIOMotorClient  # type: ignore
        _client = AsyncIOMotorClient(uri)

    return _client


async def get_db() -> Any:
    client = await _get_client()
    return client[settings.MONGO_DB]


async def get_collection(name: str) -> Any:
    db = await get_db()
    return db[name]


async def charts_collection() -> Any:
    return await get_collection("charts")

async def check_mongo() -> bool:

    try:
        client = await _get_client()
        await client.admin.command("ping")
        return True
    except Exception:
        return False
