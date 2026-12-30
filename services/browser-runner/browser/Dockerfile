# One Chromium with a VNC server, for one browser of the page. The runner starts it, see ../src/server.ts.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium tigervnc-standalone-server tigervnc-tools fonts-dejavu-core fonts-liberation fonts-noto-cjk ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 1000 browser \
 && install -d -m 1777 /tmp/.X11-unix
COPY start.sh /start.sh
USER browser
CMD ["sh", "/start.sh"]
