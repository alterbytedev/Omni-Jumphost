---
title: "Favorite and recent hosts"
slug: "host-favorites"
status: done
created: "2027-01-01"
updated: "2027-01-01"
owner: ""
---

# Favorite and recent hosts

Builds on [hosts](../hosts/SPEC.md).

## Problem / outcome

Someone with many hosts opens the same few each day and has to find them again each time. After this, Ctrl K shows
their favorites and the last opened ones on top, and All Hosts says when a host was last opened.

## Scope & non-goals

**In scope**

- Add to favorites in the menu of a host; a star in the list.
- Favorites, then the 5 last opened, on top of Ctrl K.
- **Last opened** on All Hosts: who manages hosts sees the last time by anyone, others their own.

**Non-goals**

- Favorites shared with others, and a history of every connect (the activity log has that).

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Operator | Marks the core switch, presses Ctrl K, and it is the first line |
| Tenant admin | Sees which hosts nobody opened for months |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | A person marks only hosts that they may see, for themselves |
| FR-2 | A connect that gets a ticket counts as opening the host |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a favorite and recent ones, then Ctrl K shows each host once, favorites first |
| AC-2 | Given a host without access, then it cannot be marked |

## Technical approach (this repo)

- **Data:** new table `HostUse`: one row a person and host.
- **Services:** `host-use.service.ts`.
- **UI:** `HostMenu`, `HostExplorer`, `QuickSearch`.
- **Start:** by hand, because it changes screens that exist.

## Security & access

- **Auth / roles:** `hosts:connect`.
- **Ownership / IDOR:** the tenant and the person are in every `where`.
- **Secrets / PII:** when someone opened a host; the time by anyone is only for who manages hosts.

## Observability / errors

- **User-visible errors:** a host that does not exist.
- **Logging:** none: a favorite is a choice of one person.

## Definition of done

- [x] Spec `status` updated.
- [x] Typecheck and unit tests pass.
- [ ] Tried in a browser.
