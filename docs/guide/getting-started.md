# Getting started

## Run it on your computer

On Ubuntu and Debian one script does it all, see the [README](../../README.md#start-on-your-computer).
`scripts/install-dev.sh` keeps your `.env` and your data when you run it again, also after a restart of the
computer.

### By hand

On a Mac, install [Node.js 26](https://nodejs.org) and
[Docker Desktop](https://www.docker.com/products/docker-desktop/), and begin at step 2.

1. Git, Node.js 26, Docker and screen:

   ```bash
   sudo apt-get update && sudo apt-get install -y git curl openssl screen build-essential
   curl -fsSL https://deb.nodesource.com/setup_26.x | sudo bash -
   sudo apt-get install -y nodejs
   curl -fsSL https://get.docker.com | sudo sh
   ```

2. The code:

   ```bash
   git clone https://github.com/alterbytedev/alterbyte-saas-kit.git
   cd alterbyte-saas-kit
   ```

3. Your settings. These work as they are: `cp env.development .env`
4. PostgreSQL, on port 54329 as `.env` says: `sudo docker compose up -d --wait db`
5. Packages, tables and start:

   ```bash
   npm install
   npm run db:setup
   npm run dev -- --hostname 127.0.0.1
   ```

Open http://localhost:3000 and sign in with `admin@admin.com` / `admin123`. The address `127.0.0.1` keeps others
out, because everyone can read that password here. In the background instead:
`screen -dmS alterbyte npm run dev -- --hostname 127.0.0.1`.

### Good to know

- **Set up already?** `./scripts/dev-ready.sh` does only what is missing, with the
  throwaway settings of `env.development`.
- **Settings first.** `npm install` reads `.env`, so make that file before it.
- **PostgreSQL of your own?** Put its address in `DATABASE_URL`. The script then leaves Docker out.
- **Port 54329 in use?** Change `DB_PORT` in `.env`, and the port in `DATABASE_URL`.

## Settings

Set these in `.env` on your computer, and [where the site runs](./deployment.md) when you deploy.
The app checks them when it starts and names any that are missing.

| Variable | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Address of the PostgreSQL database |
| `BETTER_AUTH_SECRET` | Yes | Secret that signs sessions and email links, at least 32 characters. The example text is refused. Changing it signs everyone out |
| `APP_URL` | When deployed | Public address, without a slash at the end. Used in email links. On Vercel, a missing or `localhost` address becomes the production domain (on Preview, the address of the branch). Set it when the site has several domains |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | No | Makes the first super admin and a first tenant during the build, for an install without a person. Left out: you do that [in the browser](#set-up-a-new-app) |
| `BETTER_AUTH_URL` | No | Only if sign-in runs on another address than `APP_URL` |
| `DATABASE_DIRECT_URL` | With a pooler | Address of the same database without PgBouncer between, for migrations and live updates. Not needed for Neon |
| `DATABASE_POOL_MAX` | No | Most database connections of one server, `10` when left out. See [Several servers](./several-servers.md) |
| `CRON_ENABLED` | No | `true` by default: timed jobs run in this server, see [Background tasks](./background-tasks.md#timed-jobs). `false` on all but one server when several run the app |
| `CRON_SECRET` | On Vercel | Lets Vercel start the timed jobs. Make one with `openssl rand -hex 32` |
| `DB_PORT` | No | Only on your computer: port of the PostgreSQL in Docker, `5432` when left out |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | Email, instead of in [Site settings](#in-the-dashboard-or-in-the-environment). While developing without email, it is printed in the terminal |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | No | Cloudflare R2 for files, instead of in Site settings |
| `R2_PUBLIC_URL` | No | Public address of the bucket |
| `SSO_NAME`, `SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET`, `SSO_LOGIN_URL`, `SSO_PUBLIC_KEY`, `SSO_JWKS_URL` | For single sign-on | Which ones, and what to do in the other website: [Single sign-on](./single-sign-on.md) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | No | Keys for push notifications, all three or none. Left out: the app makes them by itself. `VAPID_SUBJECT` is your address, as `mailto:you@example.com` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN` | For payments | The keys of the provider you chose in the site settings: [Payments](./payments.md) | <!-- payments:start, payments:end -->
| `AUTOMATION_URL`, `AUTOMATION_SECRET` | For a Python service | Where it is and the secret both sides have: [Other systems](./other-systems.md#start-the-python-service) | <!-- automation:start, automation:end -->
| `VAULT_KEY` | For hosts | Encrypts their passwords: `openssl rand -base64 32`. Without it none can be saved. Lost or changed, and every password is typed again |
| `MORE_URLS` | For a second address | More addresses at which sessions may start, besides `APP_URL`, separated by commas |
| `GATEWAY_SECRET`, `JUMP_TARGETS` | For remote sessions | The secret that the app and the gateway share, and the hosts on the page: [Gateway](./gateway.md) |
| `RUNNER_URL`, `RUNNER_SECRET` | For browsers | The service that starts the browsers on the jump host, and the secret that signs requests to it: [Gateway](./gateway.md) |

### In the dashboard or in the environment

A super admin sets the name of the app, email, file storage and push notifications under **Site settings**. A
change works at once, on every server.

- **The environment wins, for a whole group at once.** One `SMTP_*` variable is set? Then all of email comes from the environment, and Site settings shows it as "Set by the environment". The same for `R2_*` and `VAPID_*`.
- **Passwords and keys are encrypted** in the database, with a key made from `BETTER_AUTH_SECRET`. They are never shown again. After you change `BETTER_AUTH_SECRET`, Site settings asks for them again.
- **Saving asks for your own password**, and the security log keeps who changed what, without the values.
- **Another mail server?** Then type its password too: the old one is never sent to a new server.

### Set up a new app

An app without a super admin opens at `/setup`. Only a secret link gets you further:

```bash
npm run setup:link
```

It prints a link that works once, for 24 hours. Open it, and in three short steps you make your account, name the
app and choose who it is for, and set up email or skip that. You were interrupted? Load the page again, or make a new link: it goes on
where you were. After the last step the wizard closes for good.

To see it on your own computer, use an empty database and `npm run db:deploy` instead of `npm run db:setup`, which makes
the local admin.

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Starts the app for development |
| `npm run security:audit` | Scans packages, Node.js and secrets for the skill `security-audit`. `--deep` and `--url`: [Security audit](../../README.md#security-audit) |
| `npm run build` | Updates the database, makes the admin of `ADMIN_EMAIL` if it is set, builds for production |
| `npm run start` | Starts the built app |
| `npm run check:changed` | Only the tests of what you changed, while you work |
| `npm run check` | The automatic tests, before a push |
| `npm run e2e:smoke` | The main way through the app in a real browser, as GitHub runs it |
| `npm run smoke https://your-site` | A look at a running site after a deployment, without signing in |
| `npm run check:full` | All tests and a production build, before a new version goes online. Takes about 11 minutes |
| `npm run lint`, `npm run typecheck` | Code style, types |
| `npm run audit:check` | Fails on a high or critical security problem in a package. Exceptions are in `scripts/audit.mjs`, with a reason and an end date |
| `npm test`, `npm run test:e2e` | Tests, see [Testing](./testing.md) |
| `npm run test:automation` | Tests of the Python service, see [Other systems](./other-systems.md) | <!-- automation:start, automation:end -->
| `npm run speed` | Measures every page and function, see [Testing](./testing.md#speed) |
| `npm run compare <file>` | Compares ways to write something, see [Testing](./testing.md) |
| `npm run setup:link` | Prints the secret link to [set up a new app](#set-up-a-new-app) in the browser |
| `npm run db:setup` | Creates tables and the local admin |
| `npm run db:generate`, `npm run db:push`, `npm run db:seed` | The Prisma client, a quick try of a schema change without a migration, and only the admin |
| `npm run db:deploy` | Applies new migrations, part of `npm run build` |
| `npm run db:migrate` | Makes a migration after you change `prisma/schema.prisma` |
| `npm run docs:sync` | Updates the list of AI rule files in `AGENTS.md`, and the copy of the [skills](./ai-agents.md#skills) for Claude |
| `npm run features:remove <name>` | Takes a feature out completely, with its files, packages, settings and tables. Without a name: what can go |
| `npm run generate:feature <name> <fields>` | A new list of records with its table, page, forms, permissions and tests, see [the developer guide](./developer-guide.md#add-a-list-people-can-edit) |
| `npm run generate:spec <name>` | New [feature spec](../specs/README.md), with a file for its tasks |

## Go online

On your own server or on Vercel: [Deployment](./deployment.md).

## Problems

| Problem | Try |
| --- | --- |
| Cannot connect to the database | Is PostgreSQL running, and is `DATABASE_URL` right? Hosted databases often need `?sslmode=require` |
| Build stops with `P1002` and "advisory lock" | Another build is changing the same database right now. Deploy again when it is done |
| `P3005` or "We need to reset" on your computer | The database was made without migrations, by an older `db:setup` or `db:push`. `npx prisma migrate reset` starts again and **deletes your local data** |
| "Invalid environment variables" | Set the ones it lists in `.env` |
| Sign-in fails on a deployed site | Are `BETTER_AUTH_SECRET` and `APP_URL` set there? Deploy again after changing them |
| "This app is not set up yet" | Make a link: `npm run setup:link`, see [Set up a new app](#set-up-a-new-app) |
| "This was saved with another BETTER_AUTH_SECRET" | The secret was changed. Type the password or key again in Site settings |
| Admin password is lost | Use "Forgot password" (needs email). Without email: delete that user in the database, set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and deploy again |
| "Too many attempts" | Wait 15 minutes, or empty the `RateLimit` table in your local database |
| Port 3000 is in use | Is it this app, in the background? `screen -ls`. Otherwise `npm run dev -- -p 3001` |
| `argon2` does not install | Install build tools: `build-essential` on Ubuntu, Xcode tools on macOS |
| No email arrives | Press **Send test email** in Site settings: it says what is wrong. Other emails that failed are under **Errors**. "Domain is not verified" is about the domain of the sender. On your computer without email, look in the terminal |
| Links in emails lead to `localhost` | Set `APP_URL` to the public address and deploy again |
| "Something went wrong" in the app | Search the error ID under **Errors**, see [Errors](./errors.md) |
