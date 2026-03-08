FROM python:3.12-slim

RUN pip install --no-cache-dir "Radicale==3.6.0"

COPY infra/radicale/radicale.conf /etc/radicale/config

VOLUME ["/var/lib/radicale/collections"]

CMD ["radicale", "--config", "/etc/radicale/config"]
