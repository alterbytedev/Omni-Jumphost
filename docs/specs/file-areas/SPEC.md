---
title: "Files on the jump host"
slug: "file-areas"
status: done
created: "2026-12-30"
updated: "2026-12-30"
owner: "Rama"
---

# Files on the jump host

## Problem / outcome

Someone in a session needs a file on the host, such as firmware or a script, or needs one from it, such as a
config backup. Today only RDP has one **Upload** button, and its files are gone when the session ends. Each person
gets two places for files on the jump host, **Temporary files** and **Persistent files**, and moves files by drag
and drop: over SCP for SSH, over the RDP drive for a desktop.

## Scope & non-goals

**In scope**

- A button **File Explorer** on each session, **Back to Console** while it is open, opens a file manager over the screen, as in WinSCP: the jump host on the left,
  with **Temporary files** and **Persistent files**, and the folders of the host on the right.
- Jump host side: upload from the computer, download to the computer, keep, delete, several files at once.
- SSH: files go both ways between the two sides, by button or drag and drop. A file of the computer dropped on the
  host side or on the terminal is copied to the host.
- RDP: the drive **Jumphost** has the folders `Temporary` and `Persistent`, the same files as on the left. A file
  dropped on the desktop goes into `Temporary`. The folder `Download` stays.

**Non-goals (explicit)**

- Copying over SFTP (it only lists folders), delete or rename on the host, FTP, TFTP, and the temporary file *server* that a device connects to (FR-51 of the PRD).
- Making or renaming folders, sharing files between people, and transfer rights for each host folder.
- Dropping a file straight into a window of the Windows desktop: in Windows one copies it from the drive.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Operator, SSH | Drags a firmware file into Persistent files once, then drops it on the terminal of each switch |
| Operator, SSH | Opens `/flash` on the host side, moves `config.cfg` to Temporary files, downloads it to the laptop |
| Operator, RDP | Drops an installer in Temporary files, and copies it in Windows from the drive Jumphost |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | A session has the button **File Explorer**. The jump host side lists name, size and date of the files of this person |
| FR-2 | A temporary file is removed 24 hours after it arrived. A persistent file stays until its owner deletes it |
| FR-3 | One file is at most 2 GB. One person keeps at most 5 GB persistent and 5 GB temporary. A file over the limit is refused before it is sent |
| FR-4 | SSH: a file is copied over SCP into the folder that the host side shows, at first the home folder |
| FR-5 | SSH: a file of the host is copied over SCP into the place that the jump host side shows |
| FR-6 | RDP: the drive Jumphost shows the two folders of the person who is signed in, and of nobody else |
| FR-7 | Progress, success and failure of each transfer are shown, with the reason of the host |
| FR-9 | SSH: the host side lists folders over SFTP. A host without SFTP says so, and takes a typed path |
| FR-10 | Files and whole folders are copied, both ways and from the computer. A folder reaches the computer as a zip. At most 2000 files and 20 folders deep at once |
| FR-11 | RDP: the host side shows the shares of Windows over SMB (port 445), with the login of the desktop. Files go both ways as for SSH |
| FR-8 | The gateway logs each transfer with person, host, name, size and direction |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | A file dropped in Persistent files is there in a session with another host, and after a new sign-in |
| AC-2 | A temporary file older than 24 hours is gone |
| AC-3 | A file dropped on an SSH terminal is on the test host with the same checksum, also on an old one |
| AC-4 | A file fetched by its path is in Temporary files with the same checksum |
| AC-5 | On the RDP test server the drive has both folders, and a file written there appears in the panel |
| AC-6 | Another person, also of the same tenant, cannot list, read or delete the files |
| AC-7 | A name with `../` or `/` cannot reach outside the folder, also from an SCP server that sends such a name |
| AC-8 | A file over a limit is refused with a clear reason |

## Technical approach (this repo)

- **Data:** none. The files and their dates are on a disk of the gateway, a folder for each tenant and person
- **Validation:** `src/lib/validation/` for the request of a file ticket; the gateway tests each name and path itself
- **Services:** `src/lib/server/services/session-ticket.service.ts` also says whose files a ticket opens
- **API:** the app gives a one-time ticket, the gateway serves list, upload, download, delete and transfer over HTTPS
- **UI:** `src/components/dashboard/hosts/`: the two buttons and a file panel in `HostSession.tsx`, instead of **Upload**
- **Gateway:** `services/gateway/src/`: file store and SCP. SCP runs on the login of the open session; a host that
  refuses a second channel gets a second connection
- **Start:** by hand, because it is no list of a table

## Security & access

- **Auth / roles:** `hosts:connect`, from operator. A super admin who looks as someone else gets no files (SEC-8)
- **Ownership / IDOR:** the ticket names tenant and person; the browser never names a folder
- **Secrets / PII:** persistent files are on the disk of the jump host, not encrypted by the app
- A file that the desktop writes to the drive is not stopped at the limit; after it, uploads are refused
- RDP also opens port 445 of the same address. SMB has no certificate that is checked; the certificate of RDP was,
  just before. A refused password is not tried again. `;` and quotes in names are refused: `smbclient` would run them
- guacd gets the disk of the files. It talks to the hosts, so a flaw in it could reach the files of others
- A desktop can read and delete both folders of the person who is signed in to it, as long as the session is open

## Observability / errors

- **User-visible errors:** a toast or a line in the panel, with what to do
- **Logging:** names and sizes, never the content, a ticket or a password

## Definition of done

- [x] Spec `status` updated (`implementing` → `done` when merged).
- [x] `npm run check` passes.
- [x] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [x] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).
