---
title: "Recording Storage"
slug: "recording-storage"
status: implementing
created: "2026-12-31"
updated: "2026-12-31"
owner: ""
---

# Recording Storage

## Problem / outcome

Recordings pile up on the disk of the jump host. A super admin wants them copied to a place of their own, so the host stays a jump host and the recordings survive it.

## Scope & non-goals

**In scope**

- One remote storage for the whole site, set under Settings, Logs, of one kind: S3-compatible, SFTP, SMB or WebDAV.
- Screen recordings (RDP, browsers) and terminal recordings (SSH, Telnet) are copied there when a session ends.
- A choice to delete the local copy of a screen recording after a copy that was checked.
- A "?" next to each kind with a short how-to, also for a folder on this host or a mount of another computer.
- A "Test" button that writes and removes a small file.

**Non-goals (explicit)**

- Plain FTP: it sends the password and the recordings readable over the network. SFTP does the same job.
- Google Drive, OneDrive and Dropbox: they need an app registered with the provider.
- More than one storage at a time, and copying recordings made before the storage was set.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Super admin | Picks SFTP, reads the how-to, fills in the server, tests, saves |
| Admin | Plays a recording in the Audit log, wherever its file is |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Only a super admin sees and changes the storage; its password or key is stored encrypted and never sent back to the browser |
| FR-2 | A finished recording is copied in the background and tried again when the storage is off |
| FR-3 | The local file is deleted only after the copy has the same size, and only when that choice is on |
| FR-4 | The player and the retention time work the same for a recording that is only remote |
| FR-5 | The Audit log shows a copy that failed, with the reason |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | With a wrong password, Test says so in a clear sentence and nothing is saved as working |
| AC-2 | With the storage off, the session and its recording are unharmed, and the copy arrives later |
| AC-3 | Without a storage set, everything works as today |

## Technical approach (this repo)

- **Data:** columns on `SessionRecording` for where the copy is; the settings in `AppSetting`.
- **Validation:** `src/lib/validation/recording.ts`
- **Services:** one for the settings and one for the copying, with a background task.
- **API:** the existing recording route also reads from the storage.
- **UI:** a block under Session recording in Settings, Logs.
- **Start:** by hand, because this is no list of a tenant. The app has no way out of its network, so the gateway sends the files for all four kinds: S3 and WebDAV with `fetch` (S3 signed by hand, tested against the example of AWS), SFTP and SMB with what it had. No new package.

## Security & access

- **Auth / roles:** super admins only (`platform:site`).
- **Ownership / IDOR:** a recording is still read by its row, with the tenant in the `where`.
- **Secrets / PII:** the storage password is encrypted. Recordings hold what was on screen, so they leave this app for the chosen place.

## Observability / errors

- **User-visible errors:** a toast on Test and save, the reason of a failed copy in the Audit log.
- **Logging:** never the password or key.

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).

## Decided

- Kinds: S3, SFTP, SMB and WebDAV, without plain FTP.
- The local file is kept, with a switch to delete it after a checked copy.
