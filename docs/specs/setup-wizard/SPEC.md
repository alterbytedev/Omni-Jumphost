---
title: "Setup Wizard"
slug: "setup-wizard"
status: done
created: "2026-12-28"
updated: "2026-12-30"
owner: ""
---

# Setup Wizard

> **Changed on 2026-12-30, asked by the user:** no secret link and no three steps. While there is no super admin,
> `/setup` shows one form (email, password) to whoever opens the app. It makes the super admin, one team with
> sign-up closed, signs them in and closes for good. Name and email are set in Site settings. The risk that a
> stranger is first on a new install is accepted. This replaces FR-1 to FR-12 and AC-1 to AC-8, AC-19 below.
> Proof: `tests/unit/setup.test.ts`, `setup-actions.test.ts`, `tests/e2e/setup.spec.ts`.

## Problem / outcome

Setting up a new app means knowing a dozen environment variables, and changing the mail server later means
editing a file on the server and a restart. Success: whoever installs the app needs three variables, opens one
link and answers three short steps. Everything asked there can be changed later in Site settings, at once.

## Scope & non-goals

**In scope**

- A wizard at `/setup` that makes the first super admin, names the app and optionally sets up email.
- `npm run setup:link`, which prints a secret link that works once.
- Site settings: app name, email (SMTP) with a test, file storage (R2) and new keys for push notifications.
- Secrets encrypted in the database. A value in the environment wins.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` become optional.

**Non-goals (explicit)**

- Payment keys and single sign-on stay in the environment, as do the database, ports, `CRON_*`, `AUTOMATION_*` and what the host sets.
- A logo, colours, the homepage text or a translation of the wizard.
- A test of the file storage, moving files between buckets, or moving values from the environment to the database.
- Rotating `BETTER_AUTH_SECRET` without typing the secrets again.
- Going back a step in the wizard. Everything can be changed afterwards.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Installer | Runs the install script, opens the link it prints, makes their account, names the app, skips email and is in the dashboard |
| Installer who was interrupted | Loads the page again in the same browser and goes on at the same step. In another browser: a new link goes on at that step too |
| Visitor of an app that is not set up | Opens `/setup` or `/login`, reads how the owner gets a link, and can do nothing else |
| Super admin | Changes the mail server in Site settings, types their own password, sends a test email |
| Operator with settings in the environment | Updates the app. Nothing changes; Site settings says "Set by the environment" |
| CI, automated install | Sets `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The admin is made as before and the wizard never opens |

## Functional requirements

**The link**

| ID | Requirement |
|----|-------------|
| FR-1 | `npm run setup:link` makes a key of 32 random bytes, saves only its SHA-256 hash, and prints `APP_URL/setup#key=…`. It works for 24 hours. A new link ends the one before it and the browser that used it |
| FR-2 | The key stands after `#`, which browsers never send, so it is in no log of the app, Nginx or the host. The page takes it out of the address and sends it in the body of a request |
| FR-3 | The first browser that opens the link uses it up, and gets an httpOnly, `SameSite=Lax` cookie with a new key of its own (`Secure` on https). Only the hash of that is saved, with the same end time |
| FR-4 | The command refuses when the app is set up, and in a build (`CI` or `VERCEL` is set), because its output would be in a log |
| FR-5 | Without a valid key, `/setup` shows only how to get a link. An old, used or wrong key gives the same page with "This link does not work any more" |

**The wizard**

| ID | Requirement |
|----|-------------|
| FR-6 | Step 1, **Your account**: email and password, with the rules of sign-up. Makes a verified super admin and signs them in. An account that has this address already becomes the admin: its password, second step and passkeys are replaced or removed, and its sessions end |
| FR-7 | Step 2, **Your app**: name (2 to 40 letters). "Who is this app for?": **One company or team** (chosen at first) or **Many customers**, the existing setting `multiTenant`. Asked apart, "Who can sign up?": **Only people you invite** (chosen at first) or **Anyone**. Makes the first tenant, named after the app, with the admin in it. For one team that is its only tenant |
| FR-8 | Step 3, **Email**: host, port, user, password, sender. "Skip", or "Save and send test email", which goes to the admin of step 1. When the test fails, the reason shows and the values can be corrected. Email set in the environment: the step says so and only offers the test |
| FR-9 | The step is saved on the server together with its result. A reload goes on there. An action for another step than the saved one is refused |
| FR-10 | "Finish" and "Skip" close the wizard for good: the key and cookie end, and `/setup` leads to `/dashboard` from then on. It never opens again, also when there would be no super admin |
| FR-11 | While the app is not set up, `/login` leads to `/setup` |
| FR-12 | An app is set up when the wizard was finished, or when it has a super admin whom the wizard did not make |

**Settings**

| ID | Requirement |
|----|-------------|
| FR-13 | One server-side module, `settings.ts`, reads the app name, email, file storage and push keys. Nothing else reads their environment variables |
| FR-14 | The environment wins **per group** (email, file storage, push): one variable of a group set means the whole group comes from the environment, and is read-only in Site settings with "Set by the environment". When one is missing there, its name shows |
| FR-15 | Values are read from the database for each request, never kept in the memory of a server, so a change works at once on every server |
| FR-16 | A secret never goes to the browser. The form shows "Set. Leave empty to keep it" |
| FR-17 | Another mail host or port needs the mail password again. Another R2 account ID or access key ID needs the secret key again. The server checks it, at the field |
| FR-18 | Saving or removing email or file storage, and making new push keys, asks for the current password of the super admin. Wrong ones count towards the limit `own-password` |
| FR-19 | Each of these is in the security log, with the names of the fields that changed and never a value |
| FR-20 | The test button in Site settings sends to the super admin who presses it, with the saved values. At most 10 in 15 minutes |
| FR-21 | A secret that cannot be decrypted counts as not set. Site settings says "This was saved with another BETTER_AUTH_SECRET. Enter it again." The rest of the app works |
| FR-23 | Turning multi-tenancy off, in the wizard or in Site settings, never opens sign-up. Was it open already, then the question in Site settings says that it stays open |
| FR-22 | Push keys are made by themselves the first time they are needed, once for all servers. "Make new keys" ends push on every device, and says so first |

## Acceptance criteria

Each one is a test, or a look that the report names.

| ID | Criterion |
|----|-----------|
| AC-1 | Given a clean database with only the three variables, when the link is opened and the steps are done, then the admin is in the dashboard, and the name is in the menu, the title of the tab and emails |
| AC-2 | Given step 1 is done, when the page is loaded again, then step 2 shows. Same after a new link in another browser |
| AC-3 | Given a link was used, has ended or was replaced, then it opens nothing. The database holds no key, only hashes |
| AC-4 | Given no valid cookie, when each action of the wizard is called directly, then it is refused and nothing changed |
| AC-5 | Given two requests for step 1 at the same moment with different addresses, then there is one super admin, and the other request gets a message. Tried against a real PostgreSQL |
| AC-6 | Given the wizard is finished, then `/setup` leads to the dashboard, `setup:link` refuses, and every action is refused |
| AC-7 | Given an app with a super admin from before this version, or from `ADMIN_EMAIL`, then the wizard never shows |
| AC-8 | Given the whole wizard ran, then the key is not in the output of the server |
| AC-9 | Given a secret is saved, then the database holds no readable copy, the same text encrypts differently each time, and a changed character, another `BETTER_AUTH_SECRET` or the row of another setting makes it unreadable |
| AC-10 | Given a saved secret, then neither the page nor an answer of the server holds it. Saved with an empty field, it stays |
| AC-11 | Given another mail host and an empty password, then saving is refused at the password field, also in a direct call |
| AC-12 | Given `SMTP_HOST` in the environment and other values in the database, then only those of the environment are used, never a mix, and saving is refused |
| AC-13 | Given another `BETTER_AUTH_SECRET`, then every page opens, Site settings asks for the secret again, and entering it repairs email |
| AC-14 | Given a wrong current password, then nothing is saved. Given a correct one, then the security log has a line without a value |
| AC-15 | Given two servers need the push keys at the same moment, then both use the same pair |
| AC-16 | Someone who is not a super admin is refused by every new action |
| AC-17 | The wizard and the new settings pass the checks of `pages.spec.ts` at 360 pixels and large, light and dark |
| AC-19 | Given step 2 with nothing changed but the name, then there is one tenant with that name, the admin is in it, multi-tenancy is off and sign-up is closed |
| AC-20 | Given sign-up is closed, when multi-tenancy goes off, then sign-up is still closed |
| AC-18 | The version before this one works on the new database |

## Technical approach (this repo)

- **Data:** two new tables, no change to an existing one. `Setup`, with one row: `id`, `linkHash`, `browserHash`, `expiresAt`, `step`, `adminId`, `finishedAt`. `AppSetting`: `key`, `value`, `updatedAt`, one row for each setting. Apart from `SiteConfig`, because that whole row goes to the browser. The migration also marks an app that has a super admin as finished.
- **Encryption:** `src/lib/server/secret-box.ts`. AES-256-GCM from `node:crypto`, key by HKDF-SHA256 from `BETTER_AUTH_SECRET`, a random 12-byte IV each time, and the name of the setting as additional data, so a value cannot be moved to another row. Saved as `v1.iv.tag.text`.
- **Settings:** `src/lib/server/settings.ts` with `getAppName`, `getEmailSettings`, `getStorageSettings`, `getPushKeys` and `getSettingsStatus`, the only one that goes to a screen. One query a request, through React `cache`. `email.ts`, `r2.ts` and `push.service.ts` ask it; `isEmailReady` becomes a function.
- **App name:** `siteConfig.name` stays as the name until one is saved. `generateMetadata` in the root layout, `manifest.ts`, emails, and the names that authenticator apps and passkeys show use `getAppName`. `Brand` is also drawn in the browser, so the root layout gives the name to an `AppNameProvider`, and `Brand` and `Navbar` read it with `useAppName`. The footer gets it as a prop. When the database does not answer, the error is reported and the name in the code shows. Pages that were made during the build are made on request, or the old name would stay in them.
- **Push:** the pair is one encrypted row, written with "do nothing when it exists" and then read again. The contact address is `APP_URL` on https, else an address at its host.
- **Validation:** `src/lib/validation/setup.ts` and `src/lib/validation/settings.ts`, with one email schema for both screens.
- **Services:** `src/lib/server/services/setup.service.ts`: `createSetupLink`, `openSetup`, `getSetupStep`, `makeFirstAdmin`, `saveSetupApp`, `finishSetup`, `skipSetup`. `prisma/seed.ts` shares `saveAdminAccount` and `giveTenant` with it, so there is one way.
- **The race:** in one serializable transaction, first `Setup` goes from step 1 to 2 with the step in the `where`, then it is checked that there is no super admin, then the account is made. The row lock lets the second request find nothing to change.
- **Actions:** `src/lib/server/setup-actions.ts`, each through `withSetupKey(step, …)`, which `tests/unit/access.test.ts` learns as a guard. `src/lib/server/settings-actions.ts` with `withActionPermission(["platform:site"], …)` and `confirmOwnPassword`, which uses `verifyPassword` of Better Auth.
- **API:** none.
- **UI:** `src/app/setup/page.tsx` in `AuthPageLayout`, with `Stepper`, `Form` and `FormField`, one form a step. Site settings gets sections **App**, **Email**, **File storage** and **Push notifications**, in the look of the rows that are there, with a `SidePanel` for each form.
- **Script:** `scripts/setup-link.ts`. `install-production.sh` asks only for the domain and database, prints the link at the end when a person is watching, and else says which command prints it. `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SMTP_*` given as variables still work. The certificate of Let's Encrypt is asked for without an email address when there is none.
- **Start:** by hand, because it is a flow of steps and settings of the platform, not a list of a tenant.

## Security & access

- **Auth / roles:** the wizard needs the cookie from the link, checked in every action. The settings need `platform:site`, which only super admins have.
- **Ownership / IDOR:** nothing here belongs to a tenant. The first tenant is made with the admin as its member.
- **Who can get a link:** whoever can run a command with the `DATABASE_URL` of the app. They could change the database anyway.
- **Second step:** on a real site a super admin has no powers before two-factor sign-in is on. That stays. The wizard works on its cookie, so it can be finished first; then the dashboard asks for the second step before Site settings opens.
- **Secrets / PII:** mail password, R2 secret key and private push key, encrypted. A copy of the database alone does not reveal them. Whoever has the environment too can read them.
- **Test email:** connects to the host that was entered, with a time limit of 10 seconds. Only the holder of the link or a super admin can do this. The reason shown never holds the password.

## Observability / errors

- **User-visible errors:** at the field, or above the form. "There is an admin already. Sign in instead." for the request that came second. "The mail server refused the user or password.", "could not be reached." and "did not accept the sender." for a test.
- **Empty:** a group without values says "Not set" and what does not work without it.
- **Logging:** a failed test email shows on the screen and is not in the error log. Other emails go on as they do now. Keys and secrets are in no log.

## Tests

| Where | What |
| --- | --- |
| `tests/unit/secret-box.test.ts` | AC-9 |
| `tests/unit/settings.test.ts` | AC-10 to AC-15: order, groups, unreadable secrets, push keys |
| `tests/unit/setup.test.ts` | AC-3 to AC-7: link, one use, end time, steps, the second request |
| `tests/e2e/setup.spec.ts` | AC-1, AC-2, AC-5, AC-6, AC-8: the whole wizard on a phone width, with its own empty database, port and small mail server. On demand, with a row in `README.md` |

## Definition of done

- [x] Spec `status` updated (`implementing` → `done` when merged).
- [x] `npm run check` passes.
- [x] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [x] Tried on a clean database in a real browser, large and at phone width, with screenshots.
- [x] Updated: `README.md`, `getting-started.md`, `deployment.md`, `several-servers.md`, `testing.md`, `backend.md`, `.env.example`, `env.development`, the install script, and the texts that say `SMTP_*`.

## Open questions

Decided on 2026-12-28:

- Added by the user while it was built: the wizard starts at one team with sign-up closed (FR-7), and turning multi-tenancy off never opens sign-up (FR-23).
- `npm run db:setup` keeps making `admin@admin.com` on your own computer. The wizard shows after `npm run db:deploy` on an empty database.
- The environment wins per group, not per value (FR-14).
- The current password is asked for every change of email and file storage (FR-18).
