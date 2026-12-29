# Gateway, and the technical test M0

The page and the tickets are in the app. The service in `services/gateway` carries the session: it trades a ticket for the
settings of one host, and passes the screen, keys and mouse between the browser and guacd.
M0 is throwaway code that answers questions. The answers are in [the results of M0](./m0-results.md).

## Start

```bash
cd services/gateway
cp .env.example .env      # then fill it in; it says how to make each secret
docker compose up -d --build
```

From another computer, first open a tunnel: `ssh -L 10002:127.0.0.1:10002 <user>@<server>`.

Open <https://localhost:10002/dashboard/hosts>. The certificate is made by Caddy itself, so the browser
warns once. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` of `.env`.

## Check

```bash
node test/step1.mjs       # the browser checks of step 1, about two minutes
node test/measure.mjs     # time from click, CPU and memory
npm test                  # the protocol, without Docker
docker compose logs gateway
```

The first two need the packages of the app: `npm ci` in the root folder.

## Stop

```bash
docker compose down       # add -v to delete the database too
```

## Hosts

`JUMP_TARGETS` names them, and each one has `TARGET_<ID>_LABEL`, `_TYPE`, `_HOST`, `_PORT`, `_USERNAME` and
`_PASSWORD`. After a change: `docker compose up -d`. Real devices cannot be reached yet: the
network `targets` is internal until step 2 checks the host key.
