# Virtual Browser: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks). Ask before any test or check; commit a finished task, never push.

## [x] 1. A Chromium that goes anywhere but into the jump host (strong model)

- **Proves:** AC-6, SEC-6
- **Do:** An image with Chromium and TigerVNC (`Xvnc` on 5900, password from `VNC_PASSWORD`, size from `SCREEN`, start page
  from `START_URL`), as user 1000, without capabilities, with Chromium's sandbox on. `gate.mjs` (Node, no packages) is an
  HTTP and CONNECT proxy that allows **every address and port**, except what `services/gateway/src/address.ts` refuses
  (loopback, link-local, the Docker gateways) and the containers of this jump host, `runner` included, checked on the
  resolved address that it then connects to. It forwards a second port to `browser:5900`. The browser container stands
  only on an internal network with its gate, so nothing goes around it. Chromium starts with
  `--proxy-server=http://gate:3128` and `--proxy-bypass-list=<-loopback>`. No URL allowlist. Never `--no-sandbox` or
  `--privileged`: if the sandbox needs either, stop and ask. Look up flags in their documentation, not from memory
- **Change:** `services/browser-runner/browser/Dockerfile`, `browser/start.sh`, `gate.mjs`, `test/browser-net.sh`
- **Copy from:** `services/gateway/guacd/Dockerfile` (pinned base image)
- **Read:** the hardening of the services in `services/gateway/compose.yaml`; answer question 3 in `docs/guide/m0-results.md`
- **Not in this task:** the runner, the app
- **Check:** `sh services/browser-runner/test/browser-net.sh` (two different addresses answer, the jump host does not)

## [x] 2. The runner starts, lists and removes browsers (strong model)

- **Proves:** AC-2, AC-8, FR-7
- **Do:** A Node service on port 3000 that talks to `/var/run/docker.sock` over HTTP, without packages. Requests are signed
  with `RUNNER_SECRET`, as in `services/gateway/src/session.ts`. `POST /browsers` `{tenantId, hostId, mode, startedBy,
  startUrl, width, height}` (`mode` is `public` or `private`) makes network, gate and browser, joins the gate to the
  network `vnc`, and answers `{id, vncHost, vncPort, password}`. For `public`, one that runs for the same tenant and host
  is answered again. `GET /browsers?tenantId=` lists `{id, hostId, mode, startedBy}`. `DELETE /browsers/:id?tenantId=`
  removes all three; `DELETE /browsers?mode=private` removes all private ones. Everything about a browser is in labels
  `jumphost.browser.*`, so a restart of the runner loses nothing. `BROWSER_LIMIT` (6): one more answers 409
  `6 browsers run already. Close one first.` Public ones have restart `unless-stopped`; each has 1 GB of memory at most
- **Change:** `services/browser-runner/src/server.ts`, `src/docker.ts`, `package.json`, `Dockerfile`, `test/runner.test.ts`
- **Copy from:** `services/gateway/package.json` and `Dockerfile`
- **Read:** [connect-system](../../ai/other-systems.md)
- **Not in this task:** compose, the gateway
- **Check:** `cd services/browser-runner && npm test`

## [x] 3. Public and private browsers can be added

- **Proves:** FR-1
- **Do:** Protocols `browser-public` (`Public browser`, icon `Globe`) and `browser-private` (`Private browser`, icon
  `VenetianMask`). For them the form has `Start page` (stored in `address`; empty, or `http://` or `https://` with what
  follows, at most 253 characters, else `Start with http:// or https://`) and no port, username, password or old
  algorithms: stored as port 0, `""` and the sealed empty text. No migration. `issueTicket` answers
  `The virtual browser is not ready yet` for them
- **Change:** `src/lib/validation/host.ts`, `src/lib/server/services/host.service.ts`,
  `src/components/dashboard/hosts/HostForms.tsx`, `src/components/dashboard/hosts/protocol-icons.ts`; one line each in
  `src/lib/server/host-actions.ts` and `session-ticket.service.ts` if they need it
- **Copy from:** how `telnet` is done in the same files
- **Not in this task:** opening them
- **Check:** `npx vitest run tests/unit/host.test.ts`

## [x] 4. The gateway shows a browser (strong model)

- **Proves:** AC-1, AC-2, AC-4
- **Do:** guacd gets VNC (`libvncserver-dev` in its build, test that `libguac-client-vnc.so` is there). A grant for a
  browser has `target.type` `browser-public` or `browser-private`, and the start page in `target.host`; the gateway does
  not resolve it as a host. It asks the runner for the browser, then relays VNC with the relay of `rdp.ts` (make it take
  the protocol and parameters; no drive, no file transfer for VNC). A private browser is removed when its socket closes,
  and all private ones when the gateway starts. A public one stays. A refusal of the runner is the error on the screen.
  Compose gets the runner (only with the socket, `read_only`, `cap_drop`), the network `vnc` for guacd and the gates, and
  `RUNNER_SECRET` for app, gateway and runner
- **Change:** `services/gateway/src/web.ts`, `rdp.ts`, `server.ts`, `compose.yaml`, `guacd/Dockerfile`; `.env.example` and
  `session.ts` by one line
- **Copy from:** `services/gateway/src/rdp.ts`
- **Not in this task:** the app
- **Check:** `cd services/gateway && npm test`

## [x] 5. A click opens the browser

- **Proves:** AC-1, AC-3, AC-7
- **Do:** `issueTicket` makes the browser grant from the type of the host. `HostSession` treats both as a desktop
  (`openDesktop`), without File Explorer, Always-on and file drop. The fact line says `Private: all is removed when you
  close it`, or `Public: everyone who may connect sees this screen and uses its logins`
- **Change:** `src/lib/server/services/session-ticket.service.ts`, `src/components/dashboard/hosts/HostSession.tsx`, `OpenSessions.tsx`
- **Not in this task:** more than one tab of a host
- **Check:** `npx vitest run tests/unit/session-ticket.test.ts` (write it if it is not there)

## [x] 6. Several private browsers of one host

- **Proves:** AC-8, FR-2
- **Do:** A tab has a key: `<hostId>`, then `<hostId>~2` and so on. The address keeps `?host=<key>`. The menu of a private
  browser has **Open another**. Its tabs are named `<host> 2` and so on
- **Change:** `src/components/dashboard/hosts/session-store.ts`, `HostTree.tsx`, `HostsConsole.tsx`, `HostSession.tsx`, `SessionTabs.tsx`
- **Copy from:** the context menu that `HostTree.tsx` has
- **Check:** `npx vitest run tests/component` for the session store (write it)

## [x] 7. See and disable public browsers (strong model)

- **Proves:** AC-5, AC-7, FR-4, FR-5, FR-8
- **Do:** `src/lib/server/browser-runner.ts` (signed requests, `RUNNER_URL`, `RUNNER_SECRET` in `src/config/env.ts`). The
  Hosts page reads the running public ones of the tenant: a dot with `Public browser on` in the list and the tree. Menu
  and session line have **Disable public browser** for who started it and `hosts:manage`, confirmed with `Its logins are
  removed, and everyone in it is disconnected.` The action checks this on the server and logs `disabled the public browser
  “<host>”`. `deleteHost`, and `updateHost` to another type, disable it. The gateway says
  `The public browser was disabled.` when the browser is gone. Runner out of reach: no dots, and the action answers
  `The browser service does not answer.`
- **Change:** `src/lib/server/browser-runner.ts`, `src/lib/server/host-actions.ts`, `src/app/dashboard/hosts/page.tsx`,
  `HostSession.tsx`, `HostTree.tsx`; `env.ts`, the list and `web.ts` by a few lines
- **Read:** [Add a permission](../../ai/backend.md#add-a-permission)
- **Check:** `npx vitest run tests/unit/host.test.ts`

## [x] 8. Look at it and finish

- **Proves:** every `AC-*` row
- **Do:** `services/gateway/test/web.mjs` for the journeys AC-1 to AC-6 and AC-8, with a test web server in compose. Look at
  the screens. Update `docs/guide/gateway.md`, `docs/specs/jumphost/TASKS.md` (0.7, 6.1) and the status of the spec
- **Change:** `services/gateway/test/web.mjs`, `compose.yaml`, the two documents
- **Copy from:** `services/gateway/test/rdp.mjs`
- **Check:** `node services/gateway/test/web.mjs`

## Notes for the next task

- guacd is built with RDP only today, see task 4.
- The runner is `src/api.ts`, `src/browsers.ts`, `src/docker.ts`. It signs `<x-time>.<METHOD> <path>\n<body>` with the key
  of `RUNNER_SECRET` (`whsec_…`), in the headers `x-time` and `x-signature`. It needs `VNC_NETWORK`, `BROWSE_NETWORK`,
  `BROWSER_IMAGE`, `GATE_IMAGE`. The gate is the image of the runner with `node gate.mjs`.
- Unit tests of the runner and the gate are not written, and `npm run check` was not run: Rama asked for the important
  checks only. Proven by `services/browser-runner/test/browser-net.sh` and `services/gateway/test/web.mjs`.
- AC-7 (another tenant) has no test of its own: the host is read with the tenant, as for every host.
