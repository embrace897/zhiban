FROM python:3.12-slim
WORKDIR /app
COPY server/requirements-cloudbase.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10001 zhiban && mkdir -p /app/server/data && chown -R zhiban:zhiban /app/server/data
COPY server /app/server
COPY 3124004444/agent /app/3124004444/agent
USER zhiban
ENV ZHIBAN_MODE=production ZHIBAN_HOST=0.0.0.0 ZHIBAN_CLOUDBASE=1 PORT=8787 PYTHONUNBUFFERED=1
EXPOSE 8787
CMD ["python", "-m", "server.app"]
