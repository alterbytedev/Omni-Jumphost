# OpenSSH 9.2: the last Debian with DSA. Version 10 removed it.
FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c
# A pinned package fails loudly when Debian replaces it. Then update the version here.
ARG OPENSSH_VERSION
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssh-server=${OPENSSH_VERSION} \
 && rm -rf /var/lib/apt/lists/* && mkdir -p /run/sshd && : > /etc/motd
COPY entrypoint.sh /entrypoint.sh
CMD ["sh", "/entrypoint.sh"]
