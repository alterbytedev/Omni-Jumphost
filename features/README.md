# Omni Jumphost features

A jump host in the browser. People open servers, switches, desktops and websites from one place, and never see the
passwords. The pictures come from a demo install with stand-in test servers, made with the install script. In the pictures of
the script, the address and the folder are replaced with examples and the long output of Docker is left out.

1. [How it works](#how-it-works)
2. [Hosts and folders](#hosts-and-folders)
3. [SSH, Telnet and RDP](#ssh-telnet-and-rdp)
4. [SSH keys](#ssh-keys)
5. [Private and public browser](#private-and-public-browser)
6. [Users and access](#users-and-access)
7. [Notes, activity log and recordings](#notes-activity-log-and-recordings)
8. [Recording storage](#recording-storage)
9. [Install](#install)

## How it works

People only need a browser. The app checks who they are and what they may open, and the gateway makes the connection
with the saved login, which never reaches the browser.

```mermaid
flowchart LR
    U([Your browser]) -->|HTTPS| A[App<br/>sign-in, access, activity log]
    U <-->|the session| G[Gateway]
    A -.->|one-time ticket with the login| G
    G --> H[SSH and Telnet hosts]
    G --> R[RDP, through guacd]
    G --> B[Browsers on the jump host]
```

## Hosts and folders

Hosts show as one tree of folders, on the page and in the menu at the left.

![All hosts](images/hosts.png)

| Add a host | Delete a folder and all in it: asks for your password |
| --- | --- |
| ![The form of a new host](images/host-add.png) | ![The warning before a folder is deleted](images/folder-delete.png) |

**Many hosts at once:** import a CSV file or pasted lines. "Export CSV" in the same **⋯** menu gives the list back, without passwords.

![Import hosts from CSV](images/import-csv.png)

## SSH, Telnet and RDP

Several sessions stay open beside each other.

**SSH**, here with a saved key. "Always-on" keeps a terminal running when the browser closes.

![An SSH terminal](images/ssh.png)

**Telnet**, for old switches. The page says that it is not encrypted.

![A Telnet terminal](images/telnet.png)

**RDP**, a remote desktop in the browser, here a stand-in test desktop.

![An RDP desktop](images/rdp.png)

## SSH keys

One list of keys for all hosts, on the tab **SSH keys** of All Hosts. Generate a new one, or bring your own by upload or paste. The private key is saved
encrypted and is never shown.

| Bring your own | A new key shows its public key |
| --- | --- |
| ![Use my own key](images/ssh-key-own.png) | ![The public key of a new key](images/ssh-key-made.png) |

**All keys**, each with "Copy public key":

![The list of SSH keys](images/ssh-key-list.png)

**The "?" button** says where the key goes, with a script to paste into the server:

![The script that puts the public key on a server](images/ssh-key-script.png)

## Private and public browser

A browser that runs on the jump host, for web pages that only it can reach.

**Private browser:** a new one for each session. All in it is removed when you close it.

![A private browser](images/browser-private.png)

**Public browser:** one for everyone who may connect, with the same screen and logins, across sessions and users. It
stays on until someone disables it.

| The first user | A second user, at the same time |
| --- | --- |
| ![The public browser of the admin](images/browser-shared.png) | ![The same public browser of another user](images/browser-shared-second-user.png) |

## Users and access

A new user gets a link that works once, to choose a password. No email is needed.

| Add a user | The one-time link |
| --- | --- |
| ![Add a user](images/user-add.png) | ![The link to choose a password](images/user-link.png) |

**Access** is given per host or folder, to a person or a group, with an optional last day.

![Access to a host](images/access.png)

## Notes, activity log and recordings

Before each connection the page asks for notes: a ticket number, or what you are going to do.

![Notes before connecting](images/notes-before-connect.png)

**Recordings & logs** in the menu lists the recorded sessions, with a search and filters. Its tab **Activity log** shows who
connected where, when, why and for how long, and who changed what. It exports to CSV.

![The recordings](images/activity.png)

**View session** shows the screen of an SSH or Telnet session and what was typed, line by line. What was typed at a
question for a password is left out. How long this is kept is a setting.

RDP and browser sessions can be recorded too, as a film of the screen that plays on the same page. A super admin turns
each kind of recording on or off; RDP and browsers are off at first, and people are told when a session is recorded.

| A remote desktop | A browser |
| --- | --- |
| ![The recording of a remote desktop](images/recording-rdp.png) | ![The recording of a browser](images/recording-browser.png) |

**Settings → Logs** says what is recorded, where copies go, how long it is kept, when sessions end, and the time zone of
the screens.

![What is recorded, under Settings, Logs](images/recording-settings.png)

**A terminal session:**

![The recording of a session](images/recording.png)

## Recording storage

Each finished recording can be copied to a place outside the jump host: an S3-compatible bucket, or an SFTP, SMB or
WebDAV server. A super admin sets it under **Settings → Logs**. It is tested first and saved only when that works. A
folder on the server itself, or a share mounted there, goes over SFTP.

```mermaid
flowchart LR
    S[Session ends] --> C{Copy to the<br/>storage}
    C -->|fails| W[Reason in the list of recordings,<br/>tried again later] --> C
    C -->|arrived whole| K[Marked as copied]
    K --> D[Local screen file deleted,<br/>only if you chose that]
```

| Set it up | The "?" says how |
| --- | --- |
| ![The form of the storage](images/recording-storage.png) | ![The how-to of SFTP](images/recording-storage-help.png) |

The copies are **not encrypted** on the storage. Only recordings made after it was set are copied, and they are removed
with the log when its time is over.

## Install

One script asks how people will reach the jump host. More in [docs/guide/gateway.md](../docs/guide/gateway.md).

**By IP address:**

![The install script, by IP](images/install-ip.png)

**Behind a load balancer, on a domain or subdomain:**

![The install script, behind a load balancer](images/install-load-balancer.png)

**Then the first visitor makes the admin account:**

![The first account](images/install-first-account.png)
