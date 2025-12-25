# app/services/cache.py
from __future__ import annotations

import json
import os
from typing import Any, Optional
from redis.asyncio import Redis

_redis: Optional[Redis] = None

async def get_redis() -> Redis:
    global _redis
    if _redis is None:
        url = os.getenv("REDIS_URL", "redis://redis:6379/0")
        _redis = Redis.from_url(url, encoding="utf-8", decode_responses=True)
    return _redis

def schedule_key(doctor_id: int, date_str: str) -> str:
    return f"sched:{doctor_id}:{date_str}"

async def get_json(key: str) -> Optional[Any]:
    r = await get_redis()
    raw = await r.get(key)
    return None if raw is None else json.loads(raw)

async def set_json(key: str, value: Any, ttl: int = 60) -> None:
    r = await get_redis()
    await r.set(key, json.dumps(value), ex=ttl)

async def delete_pattern(pattern: str) -> None:
    r = await get_redis()
    async for k in r.scan_iter(pattern):
        await r.delete(k)

async def check_redis() -> bool:
    try:
        r = await get_redis()
        pong = await r.ping()
        return bool(pong)
    except Exception:
        return False
