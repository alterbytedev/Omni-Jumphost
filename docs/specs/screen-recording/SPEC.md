---
title: "Screen Recording"
slug: "screen-recording"
status: ready
created: "2026-12-31"
updated: "2026-12-31"
owner: ""
---

# Screen Recording

Jumphost task 5.1 for RDP and browsers (FR-13 to FR-17). Builds on [session audit](../session-audit/SPEC.md).

## Problem / outcome

An admin sees afterwards what a person did in a remote desktop or a browser, in the same place as the terminals.

## Scope & non-goals

**In scope**

- Recording of the screen of RDP and browser sessions by guacd, played on the page of the audit log.
- A super admin turns recording on or off, each for itself: SSH and Telnet (on at first), RDP (off), browsers (off).
- **Audit log** as an entry of the main menu.
- The box before a connect says when the session will be recorded.

**Non-goals**

- Keys typed in a desktop or browser: they are not recorded, so no password ends up in a file.
- A list of the visited addresses, clipboard, sound, search, download, a limit of the disk space.
- Encryption of the screen files: they lie on the volume of the jump host. Terminals stay encrypted in the database.
- A public browser while nobody watches it.

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Super admin | Turns on the recording of RDP under Settings → Logs |
| Operator | Reads that the session is recorded, then connects |
| Tenant admin | Opens Audit log, chooses View session and plays it |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | The app decides for each session whether it is recorded, and tells the gateway with the ticket |
| FR-2 | guacd writes the screen of a recorded RDP or browser session to a volume it shares with the app |
| FR-3 | The entry of the log links to the recording; watching it is written in the log |
| FR-4 | A recording is read only with `tenant:activity`, and only of the own tenant |
| FR-5 | Recordings are kept as long as the log, and their files are deleted with them |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a new install, then terminals are recorded, RDP and browsers are not |
| AC-2 | Given someone who is not a super admin, then they cannot change what is recorded |
| AC-3 | Given RDP is recorded, then a connect has an entry with View session, and it plays |
| AC-4 | Given a recording of another tenant, then its page and file are not found |
| AC-5 | Given the time of a recording is over, then its row and file are gone |

## Technical approach (this repo)

- **Data:** `SessionRecording` gets `screen`. The three switches are rows of `AppSetting`.
- **Validation:** `src/lib/validation/session.ts`, `src/lib/validation/recording.ts`
- **Services:** `recording-settings.service.ts`, `screen-recordings.ts`, `session-log.service.ts`
- **API:** `src/app/api/activity/recordings/[id]` streams the file.
- **UI:** the audit log, the page of one session, a card in the site settings.
- **Start:** by hand, because it extends what exists.

## Security & access

- **Auth / roles:** the switches are for super admins; watching is for `tenant:activity`.
- **Ownership / IDOR:** `where: { id, tenantId }` before a file is opened; the name of the file is the checked id.
- **Secrets / PII:** a screen can show anything. Off until a super admin turns it on, and people are told.

## Observability / errors

- **User-visible errors:** a recording without a file says so on its page.
- **Logging:** never the content of a recording.

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).
