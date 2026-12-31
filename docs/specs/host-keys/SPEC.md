---
title: "Host Keys"
slug: "host-keys"
status: done
created: "2026-12-31"
updated: "2026-12-31"
owner: ""
---

# Host Keys

## Problem / outcome

A host whose SSH key or RDP certificate changed (a new install, or someone in between) is refused. Approving the
new one needed the command line on the jump host. An admin now does it under **Edit host**.

## Scope & non-goals

**In scope**

- See the saved fingerprint of a host, and the one that was refused
- Trust the new one, with a confirmation and a line in the audit log

**Non-goals (explicit)**

- Approving a key before a connection showed it. Moving the keys to the database

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | A server was installed again. A connection was refused. The admin compares the fingerprint and trusts it |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | The gateway keeps the last refused key or certificate of a `host:port` (SEC-5) |
| FR-2 | Only the key that was seen can be trusted: the request names its fingerprint |

## Acceptance criteria

Each AC should be testable (manual, unit, or e2e). Map tests in the PR or in `tests/` when relevant.

| ID | Criterion |
|----|-----------|
| AC-1 | Given a changed key, Edit host shows both fingerprints |
| AC-2 | After trusting it, the next connection is accepted, and the audit log says who did it (AC-7 of the PRD) |
| AC-3 | Without `hosts:manage`, or for a host of another tenant, nothing is read or changed |

## Technical approach (this repo)

- **Data:** none. The gateway keeps its file of host keys
- **Validation:** the fingerprint is compared as text in the gateway
- **Services:** `src/lib/server/services/host-key.service.ts`
- **API:** signed `POST /host-keys` of the gateway, not reachable from outside
- **UI:** a part under the form of Edit host, for SSH and RDP
- **Start:** by hand, because there is no table

## Security & access

- **Auth / roles:** `hosts:manage`, from admin
- **Ownership / IDOR:** the app finds the host with `{ id, tenantId }` and builds `host:port` itself
- **Secrets / PII:** none, fingerprints are public

The file of keys is shared by all tenants: two tenants with the same `host:port` share its key, as before.

## Observability / errors

- **User-visible errors:** the jump host does not answer; the key changed again
- **Logging:** an activity line `host.key-approved` with the fingerprint

## Definition of done

- [x] Unit tests
- [ ] Tried in a browser with a real host
