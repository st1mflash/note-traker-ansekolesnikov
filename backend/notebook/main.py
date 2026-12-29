from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import create_engine, text
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.orm import sessionmaker

from notebook.database import DbSession
from notebook.dto import Health
from notebook.routes import router
from notebook.settings import Settings


def create_app(config: Settings | None = None) -> FastAPI:
    config = config or Settings.from_environment()
    engine = create_engine(config.database_url, pool_pre_ping=True)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        engine.dispose()

    app = FastAPI(title="Listok Notes API", version="1.0.0", lifespan=lifespan)
    app.state.config = config
    app.state.engine = engine
    app.state.sessions = sessionmaker(engine, expire_on_commit=False)
    app.include_router(router)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, error: RequestValidationError):
        # Never reflect passwords or other submitted values in a validation response.
        details = [
            {key: issue[key] for key in ("type", "loc", "msg") if key in issue}
            for issue in error.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": details})

    @app.exception_handler(OperationalError)
    @app.exception_handler(InterfaceError)
    async def unavailable(request: Request, error: Exception):
        return JSONResponse(status_code=503, content={"detail": "База данных временно недоступна"})

    @app.get("/api/health", response_model=Health, status_code=200, tags=["system"])
    def health(session: DbSession):
        session.execute(text("SELECT 1"))
        return Health(status="ok")

    @app.middleware("http")
    async def headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    return app
