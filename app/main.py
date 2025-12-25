# app/main.py
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

# Routers (REST)
from app.api.auth import router as auth_router
from app.api.firebase_google import router as firebase_router
from app.api.patients import router as patients_router
from app.api.doctors import router as doctors_router
from app.api.appointments import router as appointments_router
from app.api.payments import router as payments_router
from app.api.charts import router as charts_router
from app.api.admin import router as admin_router
from app.api.medcards import router as medcards_router

# GraphQL
from app.graphql.router import graphql_app

# Health deps
from app.db.session import check_postgres
from app.services.cache import check_redis
from app.nosql.mongo import check_mongo

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="Medical Records")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Статика
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# REST роуты
app.include_router(auth_router)
app.include_router(firebase_router)
app.include_router(patients_router)
app.include_router(doctors_router)
app.include_router(appointments_router)
app.include_router(payments_router)
app.include_router(charts_router)
app.include_router(admin_router)
app.include_router(medcards_router)

app.include_router(graphql_app, prefix="/graphql")


@app.get("/")
async def root_auth():
    index = STATIC_DIR / "auth.html"
    return FileResponse(str(index)) if index.exists() else PlainTextResponse("Put auth.html into app/static")

@app.get("/app")
async def app_page():
    page = STATIC_DIR / "app.html"
    return FileResponse(str(page)) if page.exists() else PlainTextResponse("Put app.html into app/static")

@app.get("/ui")
async def ui_index():
    index_html = STATIC_DIR / "index.html"
    return FileResponse(str(index_html)) if index_html.exists() else PlainTextResponse("UI не найден. Помести app/static/index.html", status_code=200)

# Healthcheck
@app.get("/health")
async def health():
    results = {"postgres": "down", "redis": "down", "mongo": "down"}
    if await check_postgres():
        results["postgres"] = "ok"
    if await check_redis():
        results["redis"] = "ok"
    if await check_mongo():
        results["mongo"] = "ok"
    overall = "ok" if all(v == "ok" for v in results.values()) else "degraded"
    return {"status": overall, **results}
