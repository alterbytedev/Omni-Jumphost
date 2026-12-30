---
title: "Host Grants"
slug: "host-grants"
status: draft
created: "2026-12-30"
updated: "2026-12-30"
owner: "Rama"
---

# Host Grants

## Problem / outcome

Today every operator of a tenant sees and opens every host, also with its saved password, and every browser. An admin
decides who may open which folder or host. It is item 2.1 of [the plan](../jumphost/TASKS.md), and FR-2, FR-3 and
FR-55 of the PRD.

## Scope & non-goals

**In scope**

- **Groups** of people, such as "NOC" or "Security": make, rename, delete, add and remove members.
- **Grant** a person or a group a folder or one host, with an optional end date. A folder covers the folders and hosts
  in it, also hosts that are added later.
- Without a grant, a host is not in the list, the tree or the search, and cannot be opened by its address.

**Non-goals (explicit)**

- The level "Details only", where people use their own login (FR-47, item 3.6): a grant means connect with the saved login.
- Sharing by operators, personal hosts, notifications about a grant (items 3.5 and 3.6).
- Ending a session that is open when its grant goes (FR-23, item 2.4).
- Settings of a folder, and renaming a folder.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Makes the group "NOC", adds two operators, and grants it the folder `Jakarta/Switches` |
| Admin | Grants a vendor's account one host until Friday |
| Operator | Sees only the hosts that were granted. Without any, the page says to ask an admin |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Admins make, rename and delete groups, and add and remove their members |
| FR-2 | Admins grant a person or a group a folder or a host, with an optional end date, and remove the grant |
| FR-3 | An operator sees and opens only hosts with a grant: their own, or of a group they are in |
| FR-4 | Admins see and open every host, without a grant |
| FR-5 | A grant ends by itself after its end date. A person who leaves a group or the tenant loses what came with it |
| FR-6 | A grant on a folder covers the folders below it |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | An operator without a grant gets an empty list, and a ticket for a host is refused |
| AC-2 | After a grant for a folder, they see and open its hosts and those of its subfolders, and no others |
| AC-3 | After the end date, after removal of the grant, or after leaving the group, the next connect is refused, also to an always-on terminal and a public browser |
| AC-4 | A grant of another tenant, or for a person of another tenant, cannot be made, read or removed |
| AC-5 | An operator and a viewer cannot see or change groups and grants |
| AC-6 | Adding, changing and removing a group or grant is in the activity log |

## Technical approach (this repo)

- **Data:** `PeopleGroup`, `PeopleGroupMember` and `HostGrant`, each with the tenant. A grant has a person or a group,
  and a host or a folder path, and an end date that may be empty. Members and grants go with their tenant member, group
  or host
- **Validation:** `src/lib/validation/grant.ts`
- **Services:** `src/lib/server/services/grant.service.ts`, and `host.service.ts` asks it which hosts a person may see.
  One function decides, for the list, the ticket, files and browsers
- **API:** server actions in `src/lib/server/grant-actions.ts`
- **UI:** a page **Groups** under the tenant, like the members table. **Access** in the menu of a host and of a folder
  opens a side panel with its grants
- **Start:** by hand, because grants hang on hosts and folders, and change who may see them

## Security & access

- **Auth / roles:** new `hosts:grant` from admin. `hosts:connect` stays from operator, and now needs a grant too
- **Ownership / IDOR:** every query has the `tenantId`. The person or group of a grant must be of the same tenant
- **Secrets / PII:** none. Names and email addresses of members, which admins see already

## Observability / errors

- **User-visible errors:** at the field, or in a toast. No grants yet: "No access is granted here. Admins always have it."
- **Logging:** the activity log names the group, person, folder or host, and who changed it

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).

## Open questions

- After the update, operators see no host until an admin grants one. Proposal: yes, nothing is granted by itself.
- Groups now, or grants per person only? Proposal: groups now, as the PRD says.
- An open session whose grant is removed stays until it is closed. Proposal: end it with item 2.4, not now.
