---
title: "Running sessions and session limits"
slug: "live-sessions"
status: draft
created: "2026-12-31"
updated: "2026-12-31"
owner: ""
---

# Running sessions and session limits

Jumphost tasks 2.4 and 2.8 (FR-9, FR-22, FR-23). Builds on [session audit](../session-audit/SPEC.md) and [host grants](../host-grants/SPEC.md).

## Problem / outcome

An admin sees only afterwards who was on a host, and cannot stop a session that is open. A session that someone leaves behind stays open for as long as the tab does. After this an admin sees what runs now, ends it, and sessions end by themselves.

## Scope & non-goals

**In scope**

- **Running now** on the Audit log page: SSH, Telnet, RDP and browser sessions, also always-on ones that nobody looks at.
- An admin ends a session, with an optional reason.
- A session ends by itself when its person loses access to the host, or their account is removed.
- An idle limit and a longest duration, set by a tenant admin, enforced by the gateway.

**Non-goals**

- Watching or taking over the session of someone else.
- Disabling a public browser from this list: ending a session disconnects only that person.
- Limits per host, folder or group, and a warning before a limit ends a session.
- Keeping sessions over a restart of the gateway.

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Tenant admin | Opens Audit log, sees that someone is on the database, ends it with "Maintenance starts" |
| Tenant admin | Takes someone out of a group, and their open sessions on those hosts end |
| Operator | Leaves a session alone for too long, and reads why it ended |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | The list shows person, host, type, notes, since when, and how long it is idle. Empty, it says "No session is running" |
| FR-2 | Ending closes the connection to the host, also of an always-on session. The person reads "An administrator ended this session." |
| FR-3 | The activity log has who ended which session, with the reason |
| FR-4 | After access to a host is taken away, the sessions that lost it end within a few seconds |
| FR-5 | Idle is time without a key, click or mouse move of the person. What the host prints does not count |
| FR-6 | A tenant admin sets the idle limit and the longest duration in minutes, 0 to 10080. 0 is no limit |
| FR-7 | A new limit counts for sessions that start after it |
| FR-8 | Only the app can ask the gateway for the list or to end a session: the request is signed and not reachable from outside |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a running session, then an admin of its tenant sees it, and another tenant does not |
| AC-2 | Given an admin ends it, then the connection closes, the person reads why, and the log names the admin |
| AC-3 | Given no input for the idle limit, then the session ends and the log says why |
| AC-4 | Given the longest duration is reached, then the session ends, also when busy |
| AC-5 | Given an always-on session with nobody looking, then the idle limit does not end it |
| AC-6 | Given a grant is removed, then the session on that host ends |
| AC-7 | Given an unsigned request to the gateway, then it lists and ends nothing |
| AC-8 | Given the gateway does not answer, then the page says so, and the audit log below still works |

## Technical approach (this repo)

- **Data:** no new table. Columns `Tenant.idleMinutes` and `Tenant.maxSessionMinutes`.
- **Validation:** `src/lib/validation/` for the reason and the two limits.
- **Services:** a new `live-session.service.ts` (list, end, end those without access), signed calls as in `recording-storage.service.ts`; the limits go along in the ticket.
- **API:** none in the app; actions on the Audit log page. In the gateway `/sessions`, not passed on by Caddy.
- **Gateway:** a list of running sessions, and the two timers.
- **UI:** a card above the table of `/dashboard/tenant/activity`, looking like that table; the two fields next to the log retention on Settings, Logs.
- **Start:** by hand, because it changes screens and services that exist, and is no list of its own.

## Security & access

- **Auth / roles:** seeing needs `tenant:activity`; ending needs a new action `sessions:end`, from admin. The limits need what the log retention needs.
- **Ownership / IDOR:** the gateway lists and ends only within the tenant the app names, and the app takes it from the signed-in person.
- **Secrets / PII:** the list holds no login of a host and nothing that was typed.

## Observability / errors

- **User-visible errors:** "The jump host does not answer" on the card; a session that is gone says "This session has already ended".
- **Logging:** never the signature or the ticket.

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).

## Open questions

- What are the limits at the start? Proposal: idle 30 minutes, longest 480 (8 hours).
- Do the limits count for always-on sessions? Proposal: no, neither one; an admin ends them by hand.
- Where are the limits set? Proposal: Settings, Logs, next to the log retention.
