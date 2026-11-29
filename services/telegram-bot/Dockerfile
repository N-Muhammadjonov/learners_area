FROM python:3.12-slim
WORKDIR /app
COPY requirements-runtime.txt .
RUN pip install --no-cache-dir --require-hashes -r requirements-runtime.txt
COPY . .
ENV BOT_MODE=webhook PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
EXPOSE 8080
CMD ["python", "bot.py"]
