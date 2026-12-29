FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
# A pinned package fails loudly when Debian replaces it. Then update the version here.
ARG OPENSSH_VERSION
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssh-server=${OPENSSH_VERSION} \
 && rm -rf /var/lib/apt/lists/* && mkdir -p /run/sshd && : > /etc/motd
COPY entrypoint.sh /entrypoint.sh
CMD ["sh", "/entrypoint.sh"]
