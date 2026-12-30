FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
WORKDIR /app
# Lists and copies the files of a Windows host over SMB, see src/smb.ts.
RUN apt-get update && apt-get install -y --no-install-recommends smbclient && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src ./src
COPY smb.conf ./
# A volume takes over the owner of this folder.
RUN mkdir /data /files && chown node:node /data /files
USER node
# Node.js runs TypeScript directly by leaving out the types. `npm run check` checks them.
CMD ["node", "src/server.ts"]
