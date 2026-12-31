---
title: "SSH keys"
slug: "ssh-keys"
status: done
created: "2026-12-30"
updated: "2026-12-30"
owner: ""
---

# SSH keys

Replaces the key that each host kept itself. Builds on [hosts](../hosts/SPEC.md).

## Problem / outcome

The same key had to be pasted into every host, and nothing could make a new one. Keys are now one list with names.

## Scope & non-goals

**In scope**

- Generate a key (Ed25519, or RSA 3072 for old devices), or bring one by upload or paste.
- A host chooses a key from the list. The public key can be copied.
- Delete a key that no host uses.

**Non-goals**

- Putting the public key on a server, renaming a key, a key for one person only.

## Users & scenarios

| Actor | Scenario |
| --- | --- |
| Tenant admin | Generates "NOC", copies its public key to the servers, chooses it on their hosts |
| Tenant admin | Uploads the key file that the team uses already |

## Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | A private key is saved encrypted and goes to the gateway only |
| FR-2 | A name is used once in a tenant |
| FR-3 | A host takes a key of its own tenant only |

## Acceptance criteria

| ID | Criterion |
| --- | --- |
| AC-1 | Given a generated key, then ssh reads it and its public key matches |
| AC-2 | Given a key that a host uses, then it cannot be deleted |
| AC-3 | Given the id of a key of another tenant, then no host takes it |

## Technical approach (this repo)

- **Data:** new table `SshKey`; `Host.sshKeyId` replaces the key on the host.
- **Services:** `ssh-key.service.ts`, the formats in `ssh-key.ts`.
- **UI:** `SshKeys.tsx`, the select in `HostForms`.
- **Start:** by hand, because it changes a form that exists.

## Security & access

- **Auth / roles:** `hosts:manage`.
- **Ownership / IDOR:** the tenant is in every `where`.
- **Secrets / PII:** the private key, encrypted with VAULT_KEY. Never logged, never sent to a browser.

## Observability / errors

- **User-visible errors:** a taken name, a key that cannot be read, a key in use.
- **Logging:** each change is in the activity log.

## Definition of done

- [x] Spec `status` updated.
- [x] Typecheck and unit tests pass.
