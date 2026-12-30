# The browser runner, and the gate of each browser. The only image whose container gets the Docker socket.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
WORKDIR /app
COPY package.json gate.mjs seccomp.json ./
COPY src ./src
CMD ["node", "src/server.ts"]
