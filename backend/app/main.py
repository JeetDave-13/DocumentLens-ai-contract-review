"""FastAPI application entry point."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api import auth, contracts, evals, qa, review
from app.core.config import settings

logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("doclens")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.check()  # refuse to start with unsafe settings
    if settings.auth_disabled:
        logger.warning("Authentication is DISABLED. Use this only on your own machine.")
    yield


app = FastAPI(
    title="DocLens",
    description="Evidence-grounded contract review. Decision support only, not legal advice.",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, error: Exception):
    # Log only the error type (messages could contain contract text), return a generic message
    logger.error("Unhandled error of type %s on %s", type(error).__name__, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


app.include_router(contracts.router)
app.include_router(qa.router)
app.include_router(review.router)
app.include_router(auth.router)
app.include_router(evals.router)
