---
title: "Audit of sessions, recordings, notes before connect, SSH keys"
slug: "session-audit"
status: done
created: "2026-12-30"
updated: "2026-12-30"
owner: ""
---

# Audit of sessions, notes before connect, SSH keys

Jumphost tasks 1.7, 2.3, 2.5 and, for terminals, 5.1 (FR-4, FR-24, FR-25, FR-13). Builds on the [activity log](../activity-log/SPEC.md) and
[hosts](../hosts/SPEC.md).

## Problem / outcome

An admin has to see afterwards who connected to which host, why, and who was refused, and hand that to an auditor.
Many servers only take a key, not a password.

## Scope & non-goals

**In scope**

- One optional field **Notes** before every connect: a ticket number or what the person will do.
- Connections, failures, ends and refusals in the activity log, with the notes, and an export as CSV.
- SSH sign-in with a private key, with or without passphrase.
- A recording of every SSH and Telnet session: what was printed and what was typed, read on a page of its own.
- A tenant admin sets how long the log and the recordings are kept.

**Non-goals**

- Notes that are required, a check of ticket numbers, a link to a ticket system.
- File transfers in the log (task 4.3), a log that cannot be changed.
- Recording of RDP and browsers ([screen-recording](../screen-recording/SPEC.md) does that), replay with timing, search in recordings, download.
- PuTTY key files, keys of a person instead of a host.
- A second step for who may connect: decided against (task 2.2).

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Operator | Clicks a host, types "Database migration", presses Enter |
| Tenant admin | Opens Activity, sees who was on the database and why, downloads the CSV |
| Tenant admin | Pastes the key of a server into the form of the host |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | The page asks for notes (200 characters at most) before it connects; empty is allowed |
| FR-2 | The gateway tells the app when a session is connected, resumed, failed and ended, in a signed message only it can send |
| FR-3 | The app writes a refusal when it gives no ticket |
| FR-4 | The activity page shows the notes, and exports the newest 10 000 entries of the own tenant as CSV |
| FR-5 | A private key and its passphrase are saved encrypted with `VAULT_KEY`, and never sent to a browser |
| FR-6 | A saved key goes to another address only when it is pasted again |
| FR-7 | A refused key is not followed by the password |
| FR-8 | The gateway sends the recording of a terminal in parts, saved encrypted with `VAULT_KEY`, at most 5 MB of one session |
| FR-9 | What is typed after a question for a password is left out. This is a guess from the screen, not a promise |
| FR-10 | An entry of a session links to its recording. Opening one is itself written in the log |
| FR-11 | Log and recordings are kept 90 days, or what the tenant admin sets: 1 to 3650. A shorter time deletes at once |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a connect with notes, then the log has who, which host and the notes |
| AC-2 | Given a host that does not answer, then the log has the failure and its reason |
| AC-3 | Given a message without the signature of the gateway, then nothing is written |
| AC-4 | Given a host with a key, then SSH signs in with it, also with a passphrase |
| AC-5 | Given the address of a host with a key changes, then saving asks for the key again |
| AC-6 | Given a command in a recorded session, then an admin reads it and what it printed |
| AC-7 | Given a recording of another tenant, then the page is not found |

## Technical approach (this repo)

- **Data:** new tables `SessionRecording` and `RecordingPart`; columns `Host.privateKey` (since replaced by [SSH keys](../ssh-keys/SPEC.md)), `ActivityLog.notes`, `ActivityLog.recordingId` and `Tenant.logRetentionDays`.
- **Services:** `session-log.service.ts` writes through `logActivity`.
- **API:** `/api/sessions/events` and `/api/sessions/record` for the gateway only (Caddy answers 404 from outside), `/api/activity/export`.
- **Gateway:** `audit.ts`, `record.ts`, and the key in `ssh.ts`.
- **UI:** the form in `HostSession`, a column and a button on the activity page, two fields in the form of a host.
- **Start:** by hand, because it changes screens and services that exist, and is no list of its own.

## Security & access

- **Auth / roles:** reading and exporting needs `tenant:activity`; a key needs `hosts:manage`.
- **Ownership / IDOR:** the tenant comes from the session or the signed message; host names are read with it.
- **Secrets / PII:** notes are free text and end up in the log. Never log keys or passwords. A recording can hold anything that was on the screen: only `tenant:activity` reads it.

## Observability / errors

- **User-visible errors:** a key that cannot be read, a key that the host refuses.
- **Logging:** the gateway prints when the app did not take an event. The session goes on.

## Definition of done

- [x] Spec `status` updated.
- [x] Typecheck and unit tests of the app and the gateway pass.
- [ ] Tried in a browser.
