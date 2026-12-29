# A second RDP server for tests: it takes the screen size that the client asks for, and is quiet when nothing changes.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN apt-get update \
  && apt-get install -y --no-install-recommends xrdp tigervnc-standalone-server tigervnc-tools xterm openssl fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*
COPY entrypoint.sh /usr/local/bin/entrypoint
USER 1000:1000
ENTRYPOINT ["sh", "/usr/local/bin/entrypoint"]
