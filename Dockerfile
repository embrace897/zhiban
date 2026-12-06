FROM python:3.12-slim
WORKDIR /app
COPY server /app/server
COPY 3124004444/agent /app/3124004444/agent
COPY scripts/database_admin.py /app/scripts/database_admin.py
RUN useradd --system --uid 10001 zhiban && mkdir /data && chown zhiban /data
USER zhiban
ENV ZHIBAN_MODE=production ZHIBAN_HOST=0.0.0.0 ZHIBAN_DB=/data/zhiban.db PORT=8787 PYTHONUNBUFFERED=1
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8787/health',timeout=3)"
CMD ["python", "-m", "server.app"]
