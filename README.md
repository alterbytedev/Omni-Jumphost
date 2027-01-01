<div align="center">

<img src="src/app/icon.svg" alt="Alterbyte" width="84">

# Omni Jumphost

**SSH, Telnet, RDP and browsers on your network, from one web page.**<br>
No client to install, no passwords to hand out, and a record of who did what.

[![CI](https://github.com/alterbytedev/Omni-Jumphost/actions/workflows/ci.yml/badge.svg)](https://github.com/alterbytedev/Omni-Jumphost/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/alterbytedev/Omni-Jumphost)](https://github.com/alterbytedev/Omni-Jumphost/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
![Self-hosted](https://img.shields.io/badge/self--hosted-Docker-2496ED?logo=docker&logoColor=white)

[**Install**](#install) · [First steps](#first-steps) · [Features](#features) · [Screenshots](features/README.md) · [Security](#security) · [Troubleshooting](#troubleshooting)

![All hosts of Omni Jumphost, in folders](features/images/hosts.png)

</div>

## What is it

Omni Jumphost is a **jump host** (bastion) that you run on your own server. Your team opens a web page, signs in, and
connects to the servers, switches, Windows machines and internal websites that you granted to them. The jump host signs
in to the target with the saved login, which never reaches the browser of the person.

It is for IT, network and operations teams, and for anyone who lets vendors or new colleagues into a network.

| Without it | With Omni Jumphost |
| --- | --- |
| Each person installs an SSH client, an RDP client and a file transfer tool | A web browser is enough |
| Passwords of servers are shared in chats and spreadsheets | Saved encrypted, people connect without seeing them |
| Nobody knows who was on the switch last night | Notes before each connect, an activity log and session recordings |
| Removing someone means changing passwords | Remove their access in one place |

## How it works

```mermaid
flowchart LR
    U([Your browser]) -->|HTTPS| J
    subgraph J[Your jump host]
        A[Web app<br/>sign-in, access, logs] -.->|one-time ticket| G[Gateway]
        G --> B[Browsers on the jump host]
    end
    G -->|SSH, Telnet| H[Servers and devices]
    G -->|RDP| W[Windows]
    B --> S[Internal websites]
```

## Features

| Area | What you get |
| --- | --- |
| 🖥️ **Every protocol in the browser** | SSH (also old devices, when allowed), Telnet, RDP, and private or shared browsers that run on the jump host |
| 🗂️ **Hosts that stay tidy** | Folders, favorites, search with Ctrl K, reachability dots, CSV import and export |
| 🔑 **No passwords to share** | Passwords and SSH keys saved encrypted, one shared key list, or ask at each connect |
| 👥 **Access that you control** | Per person or group, for a host or a folder, with a last day. One-time links, no email needed |
| 🛡️ **Sign-in** | [Second step and passkeys](./docs/guide/sign-in-security.md), single sign-on with another website |
| 🎬 **Records** | Terminal and screen recordings, activity, security and error logs, copies to S3, SFTP, SMB or WebDAV |
| 👀 **Live view** | Admins see what runs, watch a session without touching it, and end it |
| 📁 **Files** | File Explorer over SCP, SFTP and SMB, a drive in Windows, clipboard for text |
| ⚡ **Comfort** | Several sessions side by side, a new window, always-on terminals, light and dark |
| ⚠️ **Safety net** | Production marks, and a question before commands such as `reload` or `rm -rf` |

## Screenshots

| SSH terminal | Windows over RDP |
| --- | --- |
| ![An SSH terminal](features/images/ssh.png) | ![A remote desktop](features/images/rdp.png) |
| **A browser on the jump host** | **Recordings and activity** |
| ![A private browser](features/images/browser-private.png) | ![The recordings](features/images/activity.png) |

More, with an explanation of each: [features](features/README.md).

## Requirements

| What | Needed |
| --- | --- |
| **Server** | Linux with `sudo`: Debian 13 (the install script also takes Ubuntu) |
| **Size** | We suggest 2 CPU, 4 GB of memory and 20 GB of disk. The idle containers use about 400 MB; each browser on the jump host may take up to 1.25 GB more |
| **Network** | One inbound TCP port (default 10002), and the [ports to your targets](#ports-for-the-firewall) |
| **For the users** | A current web browser |

## Install

On a new **Debian 13** server with `sudo`, about 10 minutes with the first build:

```bash
sudo apt-get update && sudo apt-get install -y git openssl
git clone https://github.com/alterbytedev/Omni-Jumphost.git
cd Omni-Jumphost
sudo ./scripts/install-jumphost.sh
```

It asks how people reach the jump host, by the IP address of the server or on a domain behind a load balancer, and on
which TCP port (default 10002). It makes the secrets, installs Docker when it is missing and starts everything. Run it
again after `git pull` for a new version (it makes a backup first), or to change the address. A path such as `example.com/jump` is not supported.

By hand instead:

```bash
sudo apt-get update && sudo apt-get install -y git docker.io docker-compose docker-buildx openssl
git clone https://github.com/alterbytedev/Omni-Jumphost.git
cd Omni-Jumphost/services/gateway
cp .env.example .env      # then fill it in; it says how to make each secret
sudo docker compose up -d --build
```

Open <https://localhost:10002> at once: **the first visitor makes the super admin account**. The certificate is made on
the server itself, so the browser warns once. From another computer, open a tunnel first:
`ssh -L 10002:127.0.0.1:10002 <user>@<server>`.

A new version: `git pull && sudo docker compose up -d --build`. Stop: `sudo docker compose down`, with `-v` the
database is deleted too. Everything else: [the gateway guide](./docs/guide/gateway.md).

## First steps

1. Open the page. **The first visitor makes the super admin account**, so do this right after the install.
2. Add a host: **All Hosts → Add host**. Choose SSH, Telnet, RDP or a browser, and put it in a folder.
3. Add a person, and send them the one-time link to choose a password.
4. Give them access: **Access** in the menu of a host or a folder.
5. In **Settings → Logs**, choose what is recorded and how long it is kept.
6. Set up a [backup](#backup-and-update), and keep a copy of `services/gateway/.env` on another machine.

## Backup and update

```bash
sudo ./scripts/backup-jumphost.sh                     # database, settings file and saved host keys
sudo FILES=1 ./scripts/backup-jumphost.sh             # also people's files and the screen recordings
sudo ./scripts/backup-jumphost.sh restore <folder>    # replaces the database and the host keys
git pull && sudo ./scripts/install-jumphost.sh        # new version, makes a backup first
```

Without `VAULT_KEY` from the settings file, no saved password can be read. **Settings → Health** shows whether the
database, gateway, browser service, disk and key are fine. More: [gateway guide](./docs/guide/gateway.md#backup-update-and-health).

## Behind an Nginx load balancer

Nginx holds the certificate and speaks plain HTTP to the jump host. Set this in `services/gateway/.env`, then run
`sudo docker compose up -d` again:

```bash
PUBLIC_URL=https://jump.example.com   # the address people type; sessions only start there
SITE_ADDRESS=http://:10002            # plain HTTP, the certificate is in front
BIND_ADDRESS=10.0.0.20                # only when Nginx is on another machine: the address of this server
```

`Client sent an HTTP request to an HTTPS server` means `SITE_ADDRESS` is not set: Nginx sends HTTP to a port that
expects HTTPS.

On the load balancer, with WebSocket for terminals and desktops, and room for file uploads:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name jump.example.com;
    # ssl_certificate and ssl_certificate_key of your own

    client_max_body_size 2g;

    location / {
        proxy_pass http://10.0.0.20:10002;   # 127.0.0.1 when on the same machine
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_request_buffering off;
        proxy_read_timeout 1h;
    }
}
```

- With `BIND_ADDRESS` set, allow that port from the load balancer only: it is plain HTTP. The load balancer needs a
  private address, else what it says about the visitor is not believed.
- Make your account before others can reach the address, or limit who can until you have.
- Run **one** jump host behind it: open sessions live in its gateway.

## Ports for the firewall

The jump host is the only machine that talks to the servers and devices. Each line is a connection that the **source
opens**; answers come back on the same connection, so a stateful firewall needs no rule the other way.

| # | Source | Direction | Destination | Port | Used for |
|---|---|:---:|---|---|---|
| 1 | Browser of the user | → | Jump host, or the proxy in front of it | TCP 443 (without a proxy: `PORT`, default 10002) | The web page, sessions and file transfer, all HTTPS and WebSocket |
| 2 | Jump host | → | Linux server, network device | TCP 22, or the SSH port of the host | SSH terminal, file copy (SCP), folder list (SFTP) |
| 3 | Jump host | → | Network device, old server | TCP 23, or the Telnet port of the host | Telnet terminal. **Not encrypted**, also not the password |
| 4 | Jump host | → | Windows server | TCP 3389, or the RDP port of the host | Remote desktop, including its drive **Jumphost** |
| 5 | Jump host | → | Windows server | TCP 445 | File Explorer: the shares of Windows (SMB) |
| 6 | Jump host | → | DNS server | UDP and TCP 53 | Only for hosts that are added by name |

- **No server or device opens a connection to the jump host.** Nothing inbound is needed from their side.
- **The jump host is never an SMB server.** Windows is; the gateway is its client. Do not open 445 on the jump host.
- Allow line 5 from the address of the jump host only. Without it, RDP works and only the host side of File Explorer
  does not.
- Inside the jump host, the containers (web app, database, gateway, guacd) talk over Docker networks. Only the proxy
  publishes a port, by default on `127.0.0.1` (`BIND_ADDRESS`): no firewall rule is needed for them.
- Installing and updating also needs TCP 443 outbound from the jump host, for container images and packages.

## Security

- Passwords of people are hashed with Argon2id. Passwords and SSH keys of hosts are encrypted with `VAULT_KEY`.
- The SSH key of a host, and the certificate of an RDP server, are saved at the first connection and checked after it.
- Screen recordings and the files of people are **not encrypted** on disk, and Telnet encrypts nothing.
- Do not put it on the open internet without need: a VPN or an address list in front is much safer.

Before you run it for real, read [SECURITY.md](./SECURITY.md), also for how to report a weak spot.

## Good to know

- A jump host has **one** address for sign-in and sessions. More names can be listed in `MORE_URLS`.
- A path such as `example.com/jump` is not supported: use a domain or subdomain.
- Run **one** instance: open sessions live in its gateway, and a restart of it ends them.
- The warning before dangerous commands prevents slips. It is not a security control.

## Troubleshooting

| You see | Do this |
| --- | --- |
| A certificate warning | Normal without a load balancer: the certificate is made on your server |
| `Client sent an HTTP request to an HTTPS server` | Set `SITE_ADDRESS=http://:10002`, see [Nginx](#behind-an-nginx-load-balancer) |
| `Sessions do not work at this address` | Open the address in `PUBLIC_URL`, or add yours to `MORE_URLS` and restart |
| The installer says the port is in use | Run it again and choose another port |
| RDP works, but File Explorer shows no Windows files | Allow TCP 445 from the jump host to the server |
| A host does not connect | The page shows the steps: name, port, host identity, sign-in |

Logs of the jump host: `sudo docker compose logs -f app gateway` in `services/gateway`.

## Development

The app is Next.js, React and TypeScript with PostgreSQL and Prisma. The sessions are carried by
`services/gateway`, the browsers on the jump host by `services/browser-runner`.

### Start on your computer

This starts the app alone:

```bash
git clone https://github.com/alterbytedev/Omni-Jumphost.git
cd Omni-Jumphost
./scripts/install-dev.sh     # Ubuntu or Debian: installs what is missing and starts http://localhost:3000
```

Sign in with `admin@admin.com` / `admin123`, only on your own computer. Sessions to hosts need the
[gateway](./docs/guide/gateway.md). All commands: [Getting started](./docs/guide/getting-started.md#commands).

### Working with AI

AI agents start at [AGENTS.md](./AGENTS.md) and pick a skill by themselves: `build-feature`, `next-task`,
`review-change`, `fix-bug`, `connect-system` or `security-audit`. See
[Working with AI agents](./docs/guide/ai-agents.md).

## Security audit

Ask your AI agent: **"do a security audit"** (in Claude Code also `/security-audit`). It uses the skill
`security-audit`: scans, judges what it finds, reads the sign-in and access code, and writes a report sorted
from critical to low, with what to do. It changes no code.

```bash
npm run security:audit                                 # Node.js, npm audit, CVEs (osv.dev), old packages, secrets
npm run security:audit -- --deep                       # also gitleaks and Semgrep, needs Docker
npm run security:audit -- --url https://your.site      # also the headers of your own site
```

Reports are in `security-reports/`, which stays out of git: a list of weak spots is not for everyone. The
command alone is only the raw scan, the judged report comes from the AI.

## Tests

Short tests run with every change. Long ones only when you ask.

### Automatic

The AI runs these by itself. GitHub runs `npm run check` and `npm run e2e:smoke` on every push.

| When | Command | Checks | Takes about |
| --- | --- | --- | --- |
| Every change | `npm run check:changed` | Code style, types, and only the tests of what changed. | 1 minute |
| Before a push to `main` | `npm run check` | Sign-in, permissions, data of tenants, forms, layout, code style, types, documents, safe packages | 1.5 minutes |
| A screen changed | `PAGES=/the/page npx playwright test pages` | That page is easy to use and fits a phone. Saves pictures in `test-results/pages` | 40 seconds |
| Sign-in, access or tenants changed | `npx playwright test auth` | Signing up, in and out in a real browser | 1 minute |

### On demand

The AI never runs these by itself. Say "run it", or run it yourself.

| Command | Checks | Ask for it | Takes about |
| --- | --- | --- | --- |
| `npm run check:full` | **Everything on this page**, and the production build | Before a new version for your customers | 11 minutes |
| `npm run speed` | Every page and function with 20,000 people in the database | After a new page, list, table or query | 2 minutes |
| `npx playwright test pages` | Every page but the samples, large and on a phone. With `SAMPLES=1` also those | After a change to the colours or layout of everything | 4.5 minutes with the samples, much less without |
| `npm run e2e:smoke` | Sign-up, sign-in, access and one invitation, in a real browser | After a change to one of these. GitHub runs it anyway | 1.5 minutes |
| `npm run test:e2e` | All browser tests | After an update of Next.js or another large package | 8 minutes |
| `npx playwright test sso` | Single sign-on with another website | After a change to it | 35 seconds |
| `npx playwright test setup` | The setup page on an empty database, on a phone width | After a change to it | 1 minute |
| `npm run test:coverage` | Which server code has no test | When you wonder what to test next | 1.5 minutes |

Times are from a small server with one processor core. Browser tests and speed need PostgreSQL on this
computer. How to set them up, and what each test covers: [Testing](./docs/guide/testing.md).

## Documentation

| For | Start at |
| --- | --- |
| Running the jump host | [Gateway guide](./docs/guide/gateway.md) |
| All guides | [docs/README.md](./docs/README.md) |
| Settings, commands, problems | [Getting started](./docs/guide/getting-started.md) |
| AI agents | [AGENTS.md](./AGENTS.md) |
| Contributors | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Security, and how to report a weak spot | [SECURITY.md](./SECURITY.md) |
| What changed | [CHANGELOG.md](./CHANGELOG.md) |

## License

[MIT](./LICENSE)
