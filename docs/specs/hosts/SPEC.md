---
title: "Hosts managed on the page"
slug: "hosts"
status: done
created: "2026-12-30"
updated: "2026-12-30"
owner: "Rama"
---

# Hosts managed on the page

## Problem / outcome

Hosts stood in `services/gateway/.env`, so only someone with a shell on the server could add one. An admin adds,
changes and removes them on the Hosts page, and a connection works at once.

## Scope & non-goals

**In scope**

- Add, change and delete a host: name, folder, protocol, address, port, username, password, old algorithms, notes.
- The password is encrypted with `VAULT_KEY`.
- The gateway refuses an address that leads to the jump host itself.
- The test hosts of `.env` can be imported once, into an empty list.

**Non-goals (explicit)**

- Grants for each host, shared or personal hosts, private keys, asking the login at each connect, CSV import,
  folders as rows of their own. They are later items of [the plan](../jumphost/TASKS.md).

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Adds a switch with its login, and connects to it right away |
| Operator | Connects to the hosts. Cannot add, change or delete, and never sees an address |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Admins add, change and delete hosts. A folder is a text such as `Jakarta/Switches` |
| FR-2 | A saved password is never shown or sent to a browser again |
| FR-3 | A change of protocol, address, port or username needs the password again, so a saved one cannot be sent elsewhere |
| FR-4 | The address of a host is only sent to who may manage hosts, when they open its form |
| FR-5 | The gateway refuses loopback, link-local and its own containers and Docker gateways, on the resolved address |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | An admin adds a host on the page, connects, changes its name, and deletes it |
| AC-2 | The database holds no password as text |
| AC-3 | A new address without the password is refused at the password field |
| AC-4 | A host of another tenant cannot be read, changed, deleted or connected to |
| AC-5 | A host at `127.0.0.1` or `169.254.169.254` is refused with a clear reason |
| AC-6 | An operator gets no button to manage, and the actions refuse them |

## Technical approach (this repo)

- **Data:** `Host`, with the tenant. The password is in it, encrypted
- **Validation:** `src/lib/validation/host.ts`
- **Services:** `src/lib/server/services/host.service.ts`, `src/lib/server/vault.ts`
- **API:** server actions in `src/lib/server/host-actions.ts`
- **UI:** the Hosts page and the tree in the sidebar
- **Start:** by hand, because the list is the Hosts page that exists, and the password needs rules of its own

## Security & access

- **Auth / roles:** `hosts:connect` from operator, `hosts:manage` from admin
- **Ownership / IDOR:** every query has the `tenantId`
- **Secrets / PII:** passwords, encrypted with `VAULT_KEY`, which is not in the database or its backup
- The network of the jump host's own LAN address is not known inside a container, so FR-5 does not cover it

## Observability / errors

- **User-visible errors:** at the field, or in a toast
- **Logging:** the activity log names the host and who changed it, never a password

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).
