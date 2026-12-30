---
title: "Virtual Browser"
slug: "virtual-browser"
status: ready
created: "2026-12-30"
updated: "2026-12-30"
owner: "Rama"
---

# Virtual Browser

## Problem / outcome

Web GUIs of firewalls, switches and vCenter are only reachable from the jump host's network. A person opens one in a
Chromium that runs on the jump host, in a tab like SSH and RDP. Only the picture reaches the laptop. It is item 0.7
and 6.1 of [the plan](../jumphost/TASKS.md), and FR-6 of the PRD.

## Scope & non-goals

**In scope**

- Two new types of host, so a new browser is a new host: **Public browser** and **Private browser**. Name, folder,
  notes, and a start page that may stay empty. No port and no login.
- **Public browser** (persistent): one for its host. It stays open when the tab is closed, after sign-out and after a
  restart of the server, until somebody disables it. Every session and everyone who may connect get the same screen,
  with its tabs and logins.
- **Private browser** (temporary): a fresh Chromium for one tab. Closing the tab removes it with everything in it.
- The person goes to **any address and port**, on the network of the jump host and on the internet.
- Several browsers at once, each in its own tab, also several private ones of one host.
- Text copy and paste, as with RDP.

**Non-goals (explicit)**

- Limiting where a browser may go, per host or per person (FR-6 of the PRD says otherwise, and is dropped here).
- Upload and download of files, session recording, saved logins of web pages, sound.
- Approving and saving a certificate for each host (FR-7): Chromium shows its own warning, and the person decides.
- Grants for each host, and watching who else is in a public browser.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Admin | Adds a public browser "NOC" and a private browser "Internet". Disables any public browser |
| Operator | Opens the private browser, signs in to a firewall, closes the tab: the login is gone |
| Operator | Opens the public browser and signs in. A colleague opens it later and is already signed in |

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Admins add, change and delete public and private browsers on the Hosts page |
| FR-2 | A click opens the browser of that host. The menu of a private browser can open one more in a new tab |
| FR-3 | A private browser is removed within 30 seconds after its tab or connection ends |
| FR-4 | A public browser runs until **Disable public browser**, by the person who started it or an admin. Disabling removes its logins |
| FR-5 | A public browser that runs is marked in the list and the tree, for everyone who may connect |
| FR-6 | A browser reaches any address, except the jump host itself: its containers, loopback, link-local and cloud metadata (SEC-3), limited by the network and not only by Chromium |
| FR-7 | At most 6 browsers run at once on the jump host. One more is refused with the reason |
| FR-8 | Deleting a public browser, or changing it to another type, disables what runs |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | An operator opens a browser, goes to an address, and can click and type in the page |
| AC-2 | After closing a private tab, its container and profile are gone within 30 seconds |
| AC-3 | A public browser is opened by person A and signed in; person B opens it and sees the same signed-in screen |
| AC-4 | A public browser is still there after all tabs are closed and after a restart of the gateway |
| AC-5 | After Disable, everyone's tab says it was disabled, and the container and profile are gone |
| AC-6 | Chromium loads any other address; the app, the database, the runner and `169.254.169.254` do not load |
| AC-7 | A person of another tenant cannot see, open or disable the browser |
| AC-8 | Two or more browsers run side by side in tabs; the seventh is refused |

## Technical approach (this repo)

- **Data:** no new table and no migration. `Host` gets the protocols `browser-public` and `browser-private`; `address`
  holds the start page. Which public browsers run, and who started them, is on the containers themselves
- **Validation:** `src/lib/validation/host.ts`
- **Services:** `host.service.ts`, `session-ticket.service.ts`
- **API:** the existing session ticket, the type of the host says which browser
- **UI:** the Hosts page, the tree and the session tabs, with the same picture component as RDP
- **Other parts:** a new service `services/browser-runner`, the only one with the Docker socket, reachable only by the app and
  the gateway with signed requests. A Chromium image with a VNC server, without root, with its sandbox on (SEC-6). The
  gateway shows it through guacd over VNC
- **Start:** by hand, because hosts and sessions exist, and containers are another system

## Security & access

- **Auth / roles:** `hosts:connect` from operator opens both kinds, `hosts:manage` from admin
- **Ownership / IDOR:** the host is read with the `tenantId`; a private browser belongs to one person, a public one to a tenant
- **Reach:** whoever may connect can reach everything the jump host can, also what is not in the host list
- **Secrets / PII:** whoever opens a public browser uses the logins made in it. The page says so above the screen
- The runner can control Docker, so it takes no request from a browser and only starts its own fixed image

## Observability / errors

- **User-visible errors:** in the tab: the limit, a browser that did not start, a page out of reach
- **Logging:** the gateway logs start, attach and end with person and host; disabling is in the activity log

## Definition of done

- [ ] Spec `status` updated (`implementing` → `done` when merged).
- [ ] `npm run check` passes.
- [ ] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [ ] Tests added/updated for non-trivial logic (see `docs/ai/quality.md`).
