FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /bin/uv
WORKDIR /service
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY notebook ./notebook
COPY migrations ./migrations
COPY alembic.ini ./
RUN useradd --create-home notebook && chown -R notebook:notebook /service
USER notebook
ENV PATH="/service/.venv/bin:$PATH"
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["sh", "-c", "python -m notebook.bootstrap && uvicorn notebook.main:create_app --factory --host 0.0.0.0 --port 8000"]
