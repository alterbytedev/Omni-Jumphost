---
title: "Folders of hosts"
slug: "host-folders"
status: done
created: "2026-12-30"
updated: "2026-12-30"
owner: ""
---

# Folders of hosts

Finishes jumphost task 1.5. Builds on [hosts](../hosts/SPEC.md).

## Problem / outcome

A folder was a text typed in the form of a host, so a typing mistake made a new one, and none could be renamed.
The list of all hosts has to work like files and folders.

## Scope & non-goals

**In scope**

- All Hosts shows the folders and hosts of one folder, with the way back above and a search over all folders.
- New folder and Rename in a dialog, Delete for an empty one.
- The form of a host chooses the folder from a list.

**Non-goals**

- Dragging hosts, moving a folder into another, choosing many hosts at once (task 3.3).

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Tenant admin | Makes a folder "Jakarta", opens it, adds a host: the folder is chosen already |
| Tenant admin | Renames a folder; its hosts and access stay |
| Operator | Opens folders to find a host |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | Who manages hosts makes, renames and deletes folders; others see only folders with hosts they may open |
| FR-2 | A new name moves the folders below, the hosts and the access with it |
| FR-3 | Only an empty folder is deleted, together with the access given on it |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a renamed folder, then its hosts and grants name the new path |
| AC-2 | Given a folder with a host or a folder in it, then it cannot be deleted |
| AC-3 | Given a new empty folder, then it shows in the list, the sidebar and the form of a host |

## Technical approach (this repo)

- **Data:** new table `HostFolder`, for empty folders. A host still names its folder by its path.
- **Services:** `host-folder.service.ts`.
- **UI:** `HostExplorer` in place of the table, the select in `HostForms`.
- **Start:** by hand, because it changes screens that exist.

## Security & access

- **Auth / roles:** `hosts:manage` to change, `hosts:grant` for access.
- **Ownership / IDOR:** the tenant is in every `where`.
- **Secrets / PII:** none.

## Observability / errors

- **User-visible errors:** a name that is taken, a folder that is not empty.
- **Logging:** each change is in the activity log.

## Definition of done

- [x] Spec `status` updated.
- [x] Typecheck and unit tests pass.
- [ ] Tried in a browser.
