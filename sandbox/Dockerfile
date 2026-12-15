FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash nodejs npm git ca-certificates && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 nexus
WORKDIR /workspace
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
COPY app.py /opt/nexus/app.py
RUN chown -R nexus:nexus /workspace /opt/nexus && chmod 0777 /workspace
USER 10001:10001
CMD ["uvicorn","app:app","--app-dir","/opt/nexus","--host","0.0.0.0","--port","8090"]
