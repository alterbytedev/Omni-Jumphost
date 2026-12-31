# Features

A jump host in the browser. People open servers, switches, desktops and websites from one place, and never see the
passwords. The pictures come from a demo install with stand-in test servers, except the RDP one. In those of the install script,
the address and the folder are replaced with examples.

1. [Hosts and folders](#hosts-and-folders)
2. [SSH, Telnet and RDP](#ssh-telnet-and-rdp)
3. [SSH keys](#ssh-keys)
4. [Private and public browser](#private-and-public-browser)
5. [Users and access](#users-and-access)
6. [Notes, activity log and recordings](#notes-activity-log-and-recordings)
7. [Install](#install)

## Hosts and folders

Hosts show like files in folders, and also in the menu at the left.

![All hosts](images/hosts.png)

| In a folder | Add a host |
| --- | --- |
| ![Hosts of a folder](images/hosts-folder.png) | ![The form of a new host](images/host-add.png) |

## SSH, Telnet and RDP

Several sessions stay open beside each other.

**SSH**, here with a saved key. "Always-on" keeps a terminal running when the browser closes.

![An SSH terminal](images/ssh.png)

**Telnet**, for old switches. The page says that it is not encrypted.

![A Telnet terminal](images/telnet.png)

**RDP**, a remote desktop in the browser, here a Windows machine.

![An RDP desktop](images/rdp.png)

## SSH keys

One list of keys for all hosts. Generate a new one, or bring your own by upload or paste. The private key is saved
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

**Audit log**, in the menu, shows who connected where, when, why and for how long, and who changed what. It exports to CSV.

![The audit log](images/activity.png)

**View session** shows the screen of an SSH or Telnet session and what was typed, line by line. What was typed at a
question for a password is left out. How long this is kept is a setting.

RDP and browser sessions can be recorded too, as a film of the screen that plays on the same page. A super admin turns
each kind of recording on or off; RDP and browsers are off at first, and people are told when a session is recorded.

![The recording of a browser](images/recording-browser.png)

![What is recorded](images/recording-settings.png)

![The recording of a session](images/recording.png)

## Install

One script asks how people will reach the jump host. More in [docs/guide/gateway.md](../docs/guide/gateway.md).

**By IP address:**

![The install script, by IP](images/install-ip.png)

**Behind a load balancer, on a domain or subdomain:**

![The install script, behind a load balancer](images/install-load-balancer.png)

**Then the first visitor makes the admin account:**

![The first account](images/install-first-account.png)
