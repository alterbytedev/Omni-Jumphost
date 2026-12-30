# Files on the jump host: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks). Gateway checks run in `services/gateway`.

Names used by all tasks: the two places are `temporary` and `persistent` in code and requests, and the folders
`Temporary` and `Persistent` on disk, below `FILES_DIR/<tenantId>/<userId>/`. Owner: `{ tenantId, userId }`.

## [x] 1. A ticket says whose files it opens (strong model)

- **Proves:** AC-6 (app side)
- **Do:** `GatewaySession` gets `owner`. New ticket for files only: `{ owner }`, no `target`, same lifetime and same one use. `POST /api/sessions/files` gives it, with the same guards as `POST /api/sessions`: `hosts:connect`, refused when `user.impersonated` with `You cannot open files while you look as someone else`, `wrongAddress`. The redeem route stays as it is.
- **Change:** `src/lib/server/services/session-ticket.service.ts`, `src/app/api/sessions/route.ts`, `src/app/api/sessions/files/route.ts`, `tests/unit/session-ticket.test.ts`
- **Copy from:** `src/app/api/sessions/route.ts`, the whole route
- **Read:** [backend.md](../../ai/backend.md)
- **Not in this task:** the gateway
- **Check:** `npx vitest run tests/unit/session-ticket.test.ts`

## [x] 2. The gateway has a file store on a disk

- **Proves:** AC-2, AC-7, AC-8
- **Do:** `files.ts`: `list`, `add` (a stream with its announced size), `open` for reading, `remove`, `keep` (temporary to persistent), `clean`. A name has no `/`, `\` or control character, is not `.` or `..`, and is at most 255 bytes: else `This name cannot be used.` Ids match `^[A-Za-z0-9_-]+$`. Only regular files (`lstat`). The same name replaces the old file. Write to a hidden `.part` file, rename when whole, remove when broken or longer than announced. Limits: 2 GB a file (`A file can be 2 GB at most.`), 5 GB for each place of a person (`Your temporary files are full (5 GB).`, the same for persistent). `clean` removes temporary files older than 24 hours by **ctime** (Windows keeps the mtime of a copy). Volume `files` at `/files` for `gateway` and `guacd`, both of user 1000, `FILES_DIR=/files`.
- **Change:** `services/gateway/src/files.ts`, `services/gateway/test/files.test.ts`, `services/gateway/compose.yaml`, `services/gateway/Dockerfile`, `services/gateway/guacd/Dockerfile`
- **Copy from:** `services/gateway/test/transfers.test.ts`, the style of a test
- **Read:** [maintainability.md](../../ai/maintainability.md)
- **Not in this task:** HTTP, RDP, SCP
- **Check:** `node --test test/files.test.ts`

## [x] 3. The store answers over HTTPS (strong model)

- **Proves:** AC-1, AC-6, AC-8
- **Do:** `file-api.ts`, under `/gateway/files`: `GET ?place=` list, `PUT ?place=&name=` with the file as body and `Content-Length`, `GET ?place=&name=&download` as attachment, `DELETE ?place=&name=`, `POST ?place=temporary&name=&keep`. Every request has `ticket`, redeemed as for a session; the owner comes only from it. A ticket with a `target` is refused here, and one without a `target` is refused for a session. `Origin`, when sent, is one of `PUBLIC_ORIGINS`. Errors are JSON `{ error }`. `clean` runs at start and each hour. Log each transfer as in FR-8, never the ticket. Caddy sends `/gateway/files*` to the gateway (its log already hides `ticket`).
- **Change:** `services/gateway/src/file-api.ts`, `services/gateway/src/server.ts`, `services/gateway/src/session.ts`, `services/gateway/Caddyfile`, `services/gateway/test/file-api.test.ts`
- **Copy from:** `services/gateway/src/server.ts`, origin and ticket checks
- **Read:** [backend.md](../../ai/backend.md)
- **Not in this task:** the page
- **Check:** `node --test test/file-api.test.ts`

## [x] 4. The two buttons and the panel

- **Proves:** AC-1
- **Do:** buttons **Temporary files** and **Persistent files** in `HostSession`, each toggles one panel beside the screen (below it on a phone). List with name, size, date; drop zone and **Add file**; per file **Save**, **Delete** (with `ConfirmDialog`), and in Temporary **Keep**. Empty: `No files yet. Drop one here.` Progress with `uploadFile` of `src/lib/upload.ts` if it can send a raw body, else extend it. A new ticket for each request.
- **Change:** `src/components/dashboard/hosts/FilePanel.tsx`, `src/components/dashboard/hosts/files-api.ts`, `src/components/dashboard/hosts/HostSession.tsx`, `src/lib/upload.ts`
- **Copy from:** `HostSession.tsx`, its toolbar buttons
- **Read:** [design-system.md](../../ai/design-system.md), [usability.md](../../ai/usability.md)
- **Not in this task:** sending to a host; the **Upload** button stays until task 5
- **Check:** `npm run check:changed`

## [x] 5. A desktop has the two folders (strong model)

- **Proves:** AC-5
- **Do:** `drive-path` of guacd is the folder of the owner, with `Temporary`, `Persistent` and `Download`; it is no longer removed at the end, only `Download` is emptied when the person's last desktop ends. The gateway drops `file` and `put` from the browser, which would pass the limits. A file dropped on the desktop is added to Temporary files by the files API, with the toast `<name> is in the folder Temporary of the drive Jumphost`. Remove **Upload**, `OpenSession.upload`, `DRIVE_DIR` and the volume `drive`.
- **Change:** `services/gateway/src/rdp.ts`, `services/gateway/compose.yaml`, `src/components/dashboard/hosts/open-desktop.ts`, `src/components/dashboard/hosts/HostSession.tsx`, `services/gateway/test/rdp.mjs`
- **Also:** drop `clearDrives` in `services/gateway/src/server.ts` and `DRIVE_DIR` in `services/gateway/Dockerfile`
- **Copy from:** `rdp.ts`, `parameters`
- **Read:** [gateway guide](../../guide/gateway.md#files)
- **Not in this task:** SSH
- **Check:** `node test/rdp.mjs` with the stack up

## [x] 6. The gateway speaks SCP (strong model)

- **Proves:** AC-3, AC-4, AC-7
- **Do:** `scp.ts`, over an `exec` channel of an `ssh2` `Client`: `send(client, path, stream, size)` with `scp -t`, `fetch(client, path)` with `scp -f`. Quote the path for a shell; refuse a path with a line break. Never use the name that the host sends for a file on our disk: take the last part of the asked path, tested by `files.ts`. Refuse folders and more than one file. The error text of the host is the reason shown.
- **Change:** `services/gateway/src/scp.ts`, `services/gateway/test/scp.test.ts`
- **Copy from:** `services/gateway/test/ssh.test.ts`, how a server is faked
- **Read:** [other-systems.md](../../ai/other-systems.md)
- **Not in this task:** requests and page
- **Check:** `node --test test/scp.test.ts`

## [x] 7. An SSH session sends and fetches files (strong model)

- **Proves:** AC-3, AC-4
- **Do:** `ready` of `ssh.ts` carries a random `session` id; the open sessions are kept with their owner. `POST /gateway/files?session=&send&place=&name=&path=` and `?session=&fetch&path=`; another owner gets `This session is not open.` Empty `path` on send is the home folder. A refused second channel opens a second connection with the same login and host key check, closed after the file. Page: a file of the panel dropped on the terminal is sent; a file of the computer dropped there is added to Temporary and then sent. The panel has `Folder on the host` and `Fetch from host` with a path field. Fetch obeys the limits, with the size that SCP announces.
- **Change:** `services/gateway/src/ssh.ts`, `services/gateway/src/file-api.ts`, `src/components/dashboard/hosts/open-session.ts`, `src/components/dashboard/hosts/HostSession.tsx`, `src/components/dashboard/hosts/FilePanel.tsx`
- **Copy from:** `file-api.ts` of task 3
- **Read:** [usability.md](../../ai/usability.md)
- **Not in this task:** SFTP
- **Check:** `node --test test/file-api.test.ts`

## [x] 8. Look at it and finish

- **Proves:** every `AC-*` row
- **Do:** with the stack up, do the three scenarios of the spec, also on `ssh-old`; add what is missing to `services/gateway/test/browser.mjs`. Rewrite "Files over RDP" in the gateway guide as files over SSH and RDP. Update items 4.2, 4.3 and 4.5 of the plan. Set the spec to `done`.
- **Change:** `services/gateway/test/browser.mjs`, `docs/guide/gateway.md`, `docs/specs/jumphost/TASKS.md`, `docs/specs/file-areas/SPEC.md`
- **Check:** `npm run check:changed`

## Notes for the next task

- The reason of a host is sent with status 422: Cloudflare replaces a 502 with its own page.
- A change of `services/gateway/Caddyfile` needs `docker compose restart caddy`.
- AC-2 is proven by `test/files.test.ts` with a clock moved forward. AC-5 by `test/rdp.mjs` on the files of guacd; a real Windows was not tried.
