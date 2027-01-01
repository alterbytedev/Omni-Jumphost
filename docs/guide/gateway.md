# Gateway, and the technical test M0

The page and the tickets are in the app. The service in `services/gateway` carries the session: it trades a ticket for the
settings of one host and signs in to that host. SSH it does itself, and passes the terminal to the browser. For RDP it
asks **guacd**, a service of Apache Guacamole that we build ourselves in `services/gateway/guacd`, and passes the picture.
M0 is throwaway code that answers questions. The answers are in [the results of M0](./m0-results.md).

## Install with the script

`sudo ./scripts/install-jumphost.sh` asks how people reach the jump host, writes `services/gateway/.env` and starts
it. Run it again for a new version or another address: the secrets stay.

| Choice | Address | What it sets |
| --- | --- | --- |
| 1. By IP address | `https://10.0.0.5:10002` | Listens on all addresses, with a certificate of its own |
| 2. Behind a load balancer | `https://jump.example.com` | Plain HTTP on the port; the load balancer has the certificate |

The default port is TCP 10002; any free port can be typed. A jump host has **one** address: sign-in and sessions work
there only. A path such as `example.com/jump` is not supported.

## Backup, update and health

```bash
sudo ./scripts/backup-jumphost.sh                     # database, settings file and saved host keys
sudo FILES=1 ./scripts/backup-jumphost.sh             # also the files of people and the screen recordings
sudo ./scripts/backup-jumphost.sh restore <folder>    # asks, then replaces the database and the host keys
```

A backup goes to `/var/backups/jumphost` (or `~/jumphost-backups` without sudo; `BACKUP_DIR` changes it), readable by
that account only. The newest 14 stay (`KEEP`). It holds `VAULT_KEY`: keep a copy on another machine, and treat it
like the passwords themselves. A nightly one: `0 2 * * * /path/to/scripts/backup-jumphost.sh` in the crontab of root.

A new version: `git pull`, then `sudo ./scripts/install-jumphost.sh`. It makes a backup before it builds.

**Settings → Health** (super admin) shows whether the database, the gateway, the browser service, the disk and the
vault key are fine.

## Start

```bash
cd services/gateway
cp .env.example .env      # then fill it in; it says how to make each secret
docker compose up -d --build
```

From another computer, first open a tunnel: `ssh -L 10002:127.0.0.1:10002 <user>@<server>`.

Open <https://localhost:10002/dashboard/hosts>. The certificate is made by Caddy itself, so the browser
warns once. Behind a proxy or tunnel with a name of its own? Set `PUBLIC_URL` and `SITE_ADDRESS`, and put a second
sign-in in front of it, because the whole internet can then reach the sign-in page. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` of `.env`; without them, open the page at once after the first start and make the admin account there.

## Who may open which host

Admins see every host. Anyone else sees only what was granted: **Access** in the menu of a host or a folder gives it to a
person or a group, with an optional last day. Groups are made on **Groups**, under the tenant. A grant on a folder covers
the folders below it. A removed or ended grant stops the next connect; a session that is open stays until it is closed.

## Public and private browsers

A host of the type **Public browser** or **Private browser** is a Chromium on the jump host, shown through guacd over
VNC. Its **Start page** may stay empty; any address can be opened.

- **Private:** a new browser for each tab, removed with all in it when the tab closes. **Open another** in the menu.
- **Public:** one for its host. Every session and everyone who may connect see the same screen and use its logins. It
  stays on, also after a restart of the server, until **Disable public browser** (who started it, or an admin).
- At most `BROWSER_LIMIT` (6) run at once. Each may take up to 1.25 GB of memory.

`services/browser-runner` starts them. It is the only service with the socket of Docker, and only the app and the
gateway reach it, with requests signed with `RUNNER_SECRET`. Each browser stands on an internal network of its own, and
its only way out is a gate that opens every address except the jump host: its Docker networks, loopback, link-local and
the metadata address of clouds. As with SSH and RDP, the address of the server in its own network is not covered.
Chromium keeps its sandbox; for that its container has Docker's seccomp profile plus `clone`, `unshare`, `setns` and
`chroot` (`seccomp.json`).

The containers of browsers are not part of Compose: before `docker compose down`, disable the public browsers.

## Check

The test servers are not part of a normal start. Fill their lines in `.env`, then:
`docker compose --profile test up -d --build`.

```bash
node test/ssh.mjs         # the browser checks of SSH, about two minutes
node test/rdp.mjs         # the browser checks of RDP, about one minute
node test/files.mjs       # the browser checks of files over SSH
node test/hosts.mjs       # add, change and delete a host on the page
node test/web.mjs         # browsers. Needs COMPOSE_FILE=compose.yaml:test/web.compose.yaml and BROWSER_LIMIT=2
sh ../browser-runner/test/browser-net.sh   # sandbox and network of a browser, without the stack
node test/measure.mjs     # time from click, CPU and memory
npm test                  # the SSH and RDP engines, without Docker
docker compose logs gateway
```

The browser checks need the packages of the app: `npm ci` in the root folder. `npm test` needs Node.js 24 or newer, and
`npm ci` in `services/gateway`. `test/ssh.mjs` forgets the saved host keys of the test servers, and gives one of them a new one. Run the checks while nobody has a session on the test servers. `npm test` also needs `openssl`.
The page allows 10 sign-ins for one account in 15 minutes, so after a few runs a check cannot sign in for a while.
The first build also compiles FreeRDP and guacd, which takes a few minutes.

## Stop

```bash
docker compose down       # add -v to delete the database too
```

## The screen

The **Hosts** page lists every host in a table, in folders that open and close. Every other page, and a session, has the
same tree in the sidebar, with a filter above it. A click connects, and opens a tab above the screen. Sessions in other
tabs keep running; a green dot marks a connected host. With two or more open, **2**, **3** or **4** beside the tabs puts
them side by side (from a tablet on); the chosen tab takes the place of the one chosen before, and no session is
restarted. The **×** of a tab ends its session, after a question when it is connected. A row of the table has
**Connect** and a **⋯** menu; a right-click on a host in the sidebar has the same.

**New window**, above the screen, moves a session to a window of its own, without menus. The terminal or desktop
follows the size of that window, and the session stays when you leave the Hosts page. Moving signs in again.

**Leaving the Hosts page ends all sessions,** also to Account settings. A reload or closing the browser tab asks first.
All other pages are under **Settings** at the bottom of the sidebar.

## Addresses

Sessions start only when the page is open at `PUBLIC_URL`. A second name that leads to the same proxy goes in
`MORE_URLS`. At any other address, **Connect** says at which address to open the page.

## Hosts

An admin of the tenant adds them with **Add** above the tree, or **Add host** on All Hosts, and changes or deletes
them with a right-click on the host or in the list. A connection uses a change at once.

- **Dots:** All Hosts shows a green or red dot when the port of a host answers or not, seen from the jump host. The
  gateway checks with one TCP connection that closes at once; a device may log it. An answer holds for two minutes for
  everyone, at most 8 checks run at a time, and only while someone looks at the list. A green dot says the port is open,
  not that a sign-in works.
- **Favorites and recent:** **Add to favorites** in the menu of a host. Ctrl K shows favorites first, then the 5 hosts
  opened last. **Last opened** on All Hosts is the last time by anyone for who manages hosts, else your own.
- **Address:** the column shows only to who manages hosts. Others never get the address of a host.
- **Folders:** All Hosts shows them as one tree that opens and closes. Each folder has buttons to add a host or a folder
  in it, to give access, to rename and to delete. Deleting a folder deletes all in it, hosts too, with a warning; with
  hosts in it, the person also enters their password. Deleting one host asks only to confirm.
- **Marks of a folder:** **Color and production** in the menu of a folder (who may manage hosts). The color shows on the
  folder, in the menu, and as a line above a session; a folder without one takes it from the folder around it. **Production**
  marks all below it, and a session there says so. A terminal on a production host asks before it sends a command such as
  `reload`, `write erase`, `shutdown`, `rm -rf` or `drop table`, also from the history or a paste. It is a brake against
  slips, not security: a script, an alias or a short form (`relo`) gets past it, and so does a full-screen program
  (also inside `tmux` or `screen`). Marks keep with the folder through a new name.
- **Notes:** before every connect the page asks for them, such as a ticket number. They go into the activity log.
- **Recordings:** **Recordings & logs** in the menu lists the recorded sessions, filtered by kind (SSH, Telnet, RDP,
  browser), period, person, host or notes, with **View** or **Play**. Its tab **Activity log** has every line. A super admin chooses in
  **Settings → Logs** what is recorded: SSH and Telnet (on at first), RDP and browsers (off). Who connects is
  told, and a red **REC** stands above a session that really is, next to its notes. Keys typed in a desktop or browser are not recorded. The screens are films in the volume `recordings`: **not
  encrypted**, without a limit of size, in no backup of the database, and deleted when the time of the log is over.
  A recorded terminal shows its last 2000 lines, so a long session still opens at once. **Typed** below it can be
  searched, and a click on a line scrolls the screen to where it ran. **Download .txt** has all of it
  as plain text (a full-screen program such as an editor comes out mixed up); who downloads is in the activity log.
- **Size and deleting:** both lists say how much they take, and each recording its own size. Who may
  (`records:delete`, from Admin, and the super admin) ticks rows and deletes them, deletes all that the filter shows
  (also on other pages), or empties the list. Each time asks for their password. A recording that may still run stays.
  Screen files and copies on the remote storage go with their recording; a copy that the storage does not remove now
  keeps its recording in the list. A line that says who deleted stays in the activity log, also after emptying it,
  until the time of the log is over.
- **Remote storage:** under **Settings → Logs** a super admin can have each finished recording copied to an
  S3-compatible bucket, or an SFTP, SMB or WebDAV server, with a short how-to behind **?**. Screens go as `.guac`,
  terminals as [asciinema](https://docs.asciinema.org/manual/asciicast/v2/) `.cast` files, **not encrypted** there.
  The gateway sends them, once a minute; what fails is tried again, and the list of recordings says why. Only recordings made
  after the storage was set are copied, and a session without a written end only after two days. The local screen
  file is kept unless the switch to delete it is on. The time of the log also removes the copies. An S3 or WebDAV
  file is sent in one piece, so the limit of the provider for one upload counts. For a folder on the server of the
  jump host, or on a share mounted there, choose SFTP and the network address of that server.
- **View** above a terminal: **Highlight words and addresses** colors `down`, `error` and the like red, `up` green and
  IPv4 addresses cyan, in new output. Text that the host colored itself and full screen programs stay as they are. The
  same menu has the theme (dark, black, Solarized, light), the font and its size. All of it is saved with the account
  of the person.
- **Import CSV** (`hosts:manage`, under **⋯** above the list): a file or pasted lines. The first line names the columns `name, protocol, address,
  port, username, password, folder, notes`. A line without a password becomes a host that asks for it. One wrong line
  and nothing is imported. A name that is in the folder already is left out. At most 500 hosts at once.
  **Export CSV** saves all hosts in the same columns, with the password column empty: passwords and SSH keys never
  leave the server this way, so an imported copy asks for the password at each connect.
- **SSH keys:** one list for all hosts, on the tab **SSH keys** of All Hosts. **New key** makes one (Ed25519, or RSA for old
  devices) or takes yours, uploaded or pasted. Choose it in the form of a host and put its public key on the server, in
  `~/.ssh/authorized_keys`. A private key is never shown again. A key that a host uses cannot be deleted.
- **The password** is saved encrypted with `VAULT_KEY`, and is never shown again. Another protocol, address, port or
  username asks for it again, so a saved password cannot be sent to another machine.
- **Ask at each connect** (SSH, RDP): no password is saved. The person types it in the form before the session, with
  the username too when the host has none. It goes to the gateway with the ticket, and is kept nowhere.
- **Old algorithms:** does the page say "No common …" and that an admin can allow them? Then edit the host and tick
  **Allow old algorithms**. The page keeps showing a warning.
- **Telnet** is for devices that have nothing else: **nothing is encrypted**, so whoever can read the network between
  the jump host and the device reads the password too. Username and password may stay empty. When saved, the gateway
  types them at a `login:` or `Password:` question, once each, in the first 30 seconds and before you type. Telnet has
  no File Explorer.
- **Windows:** a username with a domain is `DOMAIN\username`. The server must offer TLS or NLA.
- An address that leads to the jump host itself is refused. Its own address in your network is the exception that the
  gateway cannot see: do not add it.

`VAULT_KEY` is in `.env`: 32 random bytes, `openssl rand -base64 32`. Keep a copy somewhere else. Lost, and every
password is typed again.

**The test servers** of `JUMP_TARGETS` in `.env`, started with `--profile test`, can be imported once, into an empty list, with the button there.

Two of the test servers are for RDP: `rdp-test` has NLA and keeps its own screen size, `xrdp-test` follows the browser.

The server must offer TLS or NLA. The gateway must reach its port 3389.

## Running sessions and limits

Below it the log is filtered by kind (all, changes, sessions) and period (24 hours, 7 days, 30 days, or a from and to in the chosen time zone); the CSV export takes the same filter. Screens show times in the time zone of **Settings → Logs** (UTC at first); the exported file stays in UTC.

**Recordings & logs → Running now** lists the sessions that are open, also always-on ones that nobody looks at. **End** closes
one at once (also on the Live wall); the person reads that an administrator ended it, and the log has who did it and the reason.

**Recordings & logs → Live** is a wall of the same sessions: a tile each with the last lines of the terminal, who, which
host, and for how long. It renews every few seconds. **Watch** opens the screen as it goes on, for terminals, remote
desktops and browsers. The watcher only looks: nothing typed or clicked reaches the session. It needs the permission
**See and watch the running sessions of others** (administrators), not while looking as someone else. The log gets who
watched whom, and who opened the wall (once per 15 minutes). The person watched is not told. A watch ends with the
session, or after 30 minutes. A remote desktop or browser has no preview on the wall.

A session also ends by itself:

- within 10 seconds after its person lost access to the host: a grant removed or past its date, out of the group, a
  lower role, removed, or the host deleted;
- at the limits under **Settings → Logs**: idle (no key or mouse, default 30 minutes) and longest (default 480 minutes).
  0 is no limit. A new limit counts for sessions that start after it, and always-on terminals have none.

The gateway holds the list (`live.ts`), so a restart ends every session. The app asks it under `/sessions`, and it asks
the app under `/api/sessions/check`. Both requests are signed with `GATEWAY_SECRET`, and neither is reachable from
outside. While the app does not answer, running sessions go on.

## Always-on sessions

Right-click a session under **Open sessions**, or use **Always-on** above it, for SSH and Telnet. The gateway then keeps
the login when you close the browser or sign out, as `screen` or `tmux` would. Open the Hosts page, or connect to the
host again, and you are back, with the last 512 KB of output. **Disconnect**, the cross and **End session** end it.

- **A restart or update of the gateway ends all of them.** For a job that must survive that, use `tmux` on the host.
- At most 10 per person. One that nobody looks at for 7 days ends.
- One window at a time: opening it elsewhere takes it over.
- Someone who loses the right to connect cannot attach again, but what runs keeps running until the gateway restarts.
- A Windows desktop needs none of this: the server keeps it.

## Files

**File Explorer** on a session opens a file manager: the jump host on the left, and the host on the right.

Each person has **Temporary files**, removed 24 hours after they arrive, and **Persistent files**, on the jump host.
Upload from the computer, download to it, keep or delete. One file is at most 2 GB, and each of the two places 5 GB.
Whole folders work too: **Upload folder**, or drag them in; a folder is downloaded to the computer as a zip.
Nobody else sees them. **Back to Console** shows the session again.

**SSH:** tick files and use **To host** or **To jump host**, or drag them across. They are copied over SCP, into the
folder that is on show. Folders are copied with all that is in them, at most 2000 files at once. A file of the computer dropped on the host side or the terminal goes there too. The folders of
the host are listed over SFTP; a host without it, such as many switches, takes a typed path instead.

**RDP:** the host side shows the shared folders of Windows, with the same login as the desktop: `C$` and other drives
for an administrator, else the shares of the account. It needs **port 445** (file sharing) from the gateway to the
server. A local administrator that is not in a domain is refused on `C$` by Windows, unless remote UAC is off
(`LocalAccountTokenFilterPolicy`). Names with `;` or a quote cannot be copied this way.

**RDP:** the drive **Jumphost** (in Windows: under This PC) has the folders `Temporary` and `Persistent` of the person
who is signed in. A file dropped on the desktop goes into `Temporary`. A file that you put in the folder `Download` is
saved by your browser. What Windows writes to the drive is not stopped at the limit; after it, adding is refused.

**Clipboard (RDP):** text is copied both ways: Ctrl+C on one side, Ctrl+V on the other. The browser asks once to see
the clipboard; allow it, else only copying from Windows may work. Chrome and Edge do this best. Text from the computer
goes over when you click or come back to the desktop. Pictures and files do not (files: the drive). It is on for every
RDP host.

The files are in the volume `files`, not encrypted by the app, and in no backup of the database. The gateway and guacd
both mount it. The log of the gateway names each file with its size, the person and the host:
`docker compose logs gateway | grep " file "`.

## When a connection fails

While an SSH connect runs, the same steps move over the screen: the gateway says after each that it is done. Under the reason, the page shows the steps: name found, port open, host identity, sign-in, with what to check.
It reads the step from the reason of the gateway: a new or changed message has to be in `src/lib/diagnosis.ts` too.

## Host keys and certificates

The first connection saves the SSH key of the host, or the certificate of an RDP server. Compare it with the device itself the first time. When the key changes later, the
gateway refuses the host before it sends the password. Is the new key right, for example after a new
installation? Open **Edit** on the host (`hosts:manage`): **Host key** shows the trusted fingerprint and the refused one,
and **Trust the new key** saves it, with a line in the activity log. The command line still works:

```bash
docker compose exec gateway node src/host-keys.ts                        # shows the saved keys
docker compose exec gateway node src/host-keys.ts forget <host>:<port>   # the next connection saves the new key
```
