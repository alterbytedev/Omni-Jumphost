# Pretends to be a Windows server: an RDP server with NLA that shows one window, and file shares over SMB as a Windows
# has them. It has no drive redirection.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN apt-get update && apt-get install -y --no-install-recommends freerdp3-shadow-x11 winpr3-utils xvfb xterm openssl samba && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home demo && mkdir /srv/c && chown demo:demo /srv/c
COPY entrypoint.sh desktop.sh /
CMD ["sh", "/entrypoint.sh"]
