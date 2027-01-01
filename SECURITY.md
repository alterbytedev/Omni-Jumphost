# Security

Omni Jumphost keeps the logins of your servers. Please report a weak spot privately, not in an issue.

## Report

Use **Security → Report a vulnerability** on the GitHub page of this project. Say what you did, what happened, and
which version. We answer as soon as we can, and fix what is serious before it is made public.

Only the newest release gets fixes.

## What to know before you run it

- **Open the page at once after the first start.** The first visitor makes the super admin account.
- Do not put it on the open internet without need. A VPN or an address list in front is much safer.
- Keep a copy of `services/gateway/.env` on another machine. Without `VAULT_KEY` no saved password can be read, and
  with it every one can.
- Passwords and SSH keys of hosts are encrypted. **Screen recordings and the files of people are not**: protect the
  disk of the server and the backups.
- The browser service holds the socket of Docker, so whoever takes it over controls the server. Only the app and the
  gateway reach it, with signed requests.
- Telnet is not encrypted, also not its password.
- Behind a load balancer, keep its port closed for everyone else, and let it set `X-Forwarded-For` itself.
