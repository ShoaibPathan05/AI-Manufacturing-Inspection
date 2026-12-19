# Production Docker build for FastAPI backend + CPU ONNX ML pipeline
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OMP_NUM_THREADS=2 \
    OPENBLAS_NUM_THREADS=2 \
    MKL_NUM_THREADS=2

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.prod.txt /app/backend/requirements.prod.txt
RUN pip install --upgrade pip && pip install -r /app/backend/requirements.prod.txt

COPY backend/app /app/backend/app
COPY backend/migrations /app/backend/migrations
COPY backend/alembic.ini /app/backend/alembic.ini
COPY backend/start.sh /app/backend/start.sh

# Copy ai-model Python code & seed manifest templates (large weights reside on /var/data disk)
COPY ai-model/src /app/ai-model/src
COPY ai-model/manifests /app/ai-model/manifests.seed

RUN sed -i 's/\r$//' /app/backend/start.sh && chmod +x /app/backend/start.sh

WORKDIR /app/backend
EXPOSE 8000

CMD ["/app/backend/start.sh"]
