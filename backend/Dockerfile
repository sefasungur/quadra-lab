FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libegl1 libgles2 libgl1 curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN mkdir -p models && curl -sSL -o models/pose_landmarker_full.task \
    https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task
COPY app app
COPY tools tools
ENV QL_DATA_DIR=/data
VOLUME /data
EXPOSE 8000
# Demo verisi yalnız QL_SEED_DEMO=1 iken eklenir; gerçek kulüp için app.admin_cli kullanın.
CMD ["sh", "-c", "if [ \"$QL_SEED_DEMO\" = 1 ]; then python -m app.seed; fi && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=*"]
