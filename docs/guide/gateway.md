# Gateway, and the technical test M0

The page and the tickets are in the app. The service in `services/gateway` carries the session: it trades a ticket for the
settings of one host, signs in to that host over SSH, and passes the terminal to the browser.
M0 is throwaway code that answers questions. The answers are in [the results of M0](./m0-results.md).

## Start

```bash
cd services/gateway
cp .env.example .env      # then fill it in; it says how to make each secret
docker compose up -d --build
```

From another computer, first open a tunnel: `ssh -L 10002:127.0.0.1:10002 <user>@<server>`.

Open <https://localhost:10002/dashboard/hosts>. The certificate is made by Caddy itself, so the browser
warns once. Behind a proxy or tunnel with a name of its own? Set `PUBLIC_URL` and `SITE_ADDRESS`, and put a second
sign-in in front of it, because the whole internet can then reach the sign-in page. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` of `.env`.

## Check

```bash
node test/ssh.mjs         # the browser checks of SSH, about two minutes
node test/measure.mjs     # time from click, CPU and memory
npm test                  # the SSH engine, without Docker
docker compose logs gateway
```

The first two need the packages of the app: `npm ci` in the root folder. `npm test` needs Node.js 24 or newer, and
`npm ci` in `services/gateway`. `test/ssh.mjs` forgets all saved host keys, and gives the test server a new one.

## Stop

```bash
docker compose down       # add -v to delete the database too
```

## The screen

The **Hosts** page lists every host in a table. They also stand in the sidebar, in folders that open and close, with a filter above them. A click connects. A right-click has **Connect**, **Connect in a new
tab** and **Settings**. One browser tab shows one session, so use a new tab for a second host. Leaving the page ends the session.
All other pages are under **Settings** at the bottom of the sidebar.

## Hosts

`JUMP_TARGETS` names them, and each one has `TARGET_<ID>_LABEL`, `_FOLDER`, `_TYPE`, `_HOST`, `_PORT`, `_USERNAME` and
`_PASSWORD`. After a change: `docker compose up -d`.

To add a real switch, put `CORE` in `JUMP_TARGETS`, and:

```bash
TARGET_CORE_LABEL='Core switch'
TARGET_CORE_FOLDER='Jakarta/Switches'   # a slash makes a folder in a folder
TARGET_CORE_TYPE=ssh
TARGET_CORE_HOST=<its address>
TARGET_CORE_USERNAME=<username>
TARGET_CORE_PASSWORD='<password>'
```

Does the page say "No common …" and that an admin can allow old algorithms? Then add `TARGET_CORE_OLD_ALGORITHMS=true`.
The page keeps showing a warning with the old algorithms that the device uses.

## Host keys

The first connection saves the key of the host. Compare it with the device itself the first time. When the key changes later, the
gateway refuses the host before it sends the password. Is the new key right, for example after a new
installation? Then approve it:

```bash
docker compose exec gateway node src/host-keys.ts                        # shows the saved keys
docker compose exec gateway node src/host-keys.ts forget <host>:<port>   # the next connection saves the new key
```
