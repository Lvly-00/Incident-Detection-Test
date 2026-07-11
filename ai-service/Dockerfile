FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    libgl1 \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    ffmpeg \
    wget \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

ENV YOLO_CONFIG_DIR=/app/.config/Ultralytics

RUN wget -q "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.pt" -O yolov11n.pt

COPY . .

EXPOSE 8005

CMD ["uvicorn", "app.api:app", "--host", "0.0.0.0", "--port", "8005"]
