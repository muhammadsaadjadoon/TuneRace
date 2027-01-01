FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY --from=web /web/dist frontend/dist
RUN useradd --system app && mkdir -p /data && chown app /data
USER app
ENV TUNERACE_STORAGE=/data
VOLUME /data
WORKDIR /app/backend
EXPOSE 8000
CMD ["uvicorn", "tunerace.api:app", "--host", "0.0.0.0", "--port", "8000"]
