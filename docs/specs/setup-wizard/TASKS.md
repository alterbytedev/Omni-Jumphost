# Setup Wizard: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks).

## [x] 1. A secret can be encrypted and read back (strong model)

- **Proves:** AC-9
- **Do:** `encryptSecret(name, text)` and `decryptSecret(name, saved)`, as under "Encryption" of the spec. HKDF: SHA-256, empty salt, info `alterbyte-settings-v1`, 32 bytes, from `env.BETTER_AUTH_SECRET`. The parts are base64url. `decryptSecret` answers `null` for anything it cannot read, also half a text or another version, and never throws. Check that the tag is 16 bytes: Node.js accepts shorter ones. Tests: comes back the same, encrypts differently each time, `null` after one changed character in each part, with another secret, with another name.
- **Change:** `src/lib/server/secret-box.ts`, `tests/unit/secret-box.test.ts`, `eslint.config.mjs` (`forbiddenServerOnlyImports`)
- **Copy from:** `src/lib/server/password.ts`, for a small module on `node:crypto`
- **Read:** [Sign-in and secrets](../../ai/backend.md#sign-in-and-secrets)
- **Not in this task:** the database
- **Check:** `npx vitest run tests/unit/secret-box.test.ts`

## [x] 2. The tables are there, and one module reads the settings (strong model)

- **Proves:** AC-7 (the migration), AC-12, AC-13, AC-18
- **Do:** models `Setup` and `AppSetting` as under "Data". `Setup.step` is an `Int` that starts at 1, `id` is always `"site"`. In the migration, after the tables: insert a finished `Setup` row only where a `User` with `superAdmin` exists. `settings.ts` reads all rows of `AppSetting` in one query through React `cache`, with the name of the environment variable as key, such as `SMTP_HOST`, and `APP_NAME` for the name. `getEmailSettings()` and `getStorageSettings()` answer `{ values, source, missing, unreadable }`: `source` is `"environment"`, `"database"` or `"none"`, `missing` and `unreadable` are names, and `values` is `null` unless the group is complete. A group comes from the environment when one of its variables is set in `process.env` (the default 587 of `SMTP_PORT` does not count). `R2_PUBLIC_URL` may be missing. `saveSettings(change)` writes in one transaction, encrypts the secrets, and `null` removes a row. `getSettingsStatus()` is the only answer for a screen and has no secret, only that it is set.
- **Change:** `prisma/schema.prisma`, the migration, `src/lib/server/settings.ts`, `tests/unit/settings.test.ts`, `eslint.config.mjs`
- **Copy from:** `src/lib/server/site-config.ts`
- **Read:** [Change the database](../../ai/backend.md#change-the-database), [Database changes](../../ai/release.md#database-changes)
- **Not in this task:** anything that uses the module
- **Check:** `npx vitest run tests/unit/settings.test.ts tests/unit/access.test.ts tests/unit/specs.test.ts`. `access.test.ts` has a list `withoutTenant`: both tables belong in it

## [x] 3. Emails are sent with the settings (strong model)

- **Proves:** AC-12 and AC-13 for email
- **Do:** `email.ts` asks `getEmailSettings()` for each email. `isEmailReady` becomes `isEmailReady(): Promise<boolean>`. While developing without email it still prints in the terminal. New `sendTestEmail(to, values)`: with the values it is given, 10 seconds at most to connect and to answer, and it answers `null` or one of the three texts under "User-visible errors" of the spec, by the `code` of Nodemailer (`EAUTH`, `EENVELOPE`, else "could not be reached"). `NO_EMAIL` and other texts that name `SMTP_*` say "Set up email in Site settings first."
- **Change:** `src/lib/server/email.ts`, `src/lib/server/auth-actions.ts`, `src/lib/server/platform-actions.ts`, `src/app/verify-email/page.tsx`, `tests/unit/email-ready.test.ts`. Also one line in the tests that replace `isEmailReady`: `auth-actions`, `platform-actions` and `account-emails`
- **Copy from:** `sendEmail` in the same file
- **Read:** [Sign-in and secrets](../../ai/backend.md#sign-in-and-secrets)
- **Not in this task:** the app name in emails, the screen
- **Check:** `npx vitest run --pool=forks tests/unit/email-ready.test.ts tests/unit/auth-actions.test.ts tests/unit/platform-actions.test.ts tests/unit/account-emails.test.ts`

## [x] 4. File storage uses the settings

- **Proves:** AC-12 and AC-13 for file storage
- **Do:** every function of `r2.ts` asks `getStorageSettings()` and makes its client from that. `getPublicUrl` becomes async. The exports `r2Client` and `r2BucketName` go: nothing else uses them.
- **Change:** `src/lib/server/r2.ts`, `tests/unit/r2.test.ts`
- **Read:** [Files](../../ai/backend.md#files)
- **Check:** `npx vitest run tests/unit/r2.test.ts && npm run typecheck`

## [x] 5. Push keys make themselves (strong model)

- **Proves:** AC-15
- **Do:** `getPushKeys()` in `settings.ts`. In the environment: those. Else the row `VAPID_KEYS`, one encrypted JSON of both keys; no row: `generateVAPIDKeys` of `web-push`, `createMany` with `skipDuplicates`, then read again, so two servers end with one pair. Unreadable: `null`, and no new pair by itself. `subject`: `APP_URL` on https, else `mailto:push@` with its host (`example.com` for localhost, Apple refuses that one). `replacePushKeys()` writes a new pair and deletes all rows of `PushSubscription` in one transaction. `isPushOn` and `getPushPublicKey` become async. `KeepPushDevice` gets the public key and leaves a subscription alone that was made with another one (`subscription.options.applicationServerKey`), else it saves a dead device again. The start error for only some of the three variables stays in `env.ts`.
- **Change:** `src/lib/server/settings.ts`, `src/lib/server/services/push.service.ts`, `src/components/dashboard/PushSettings.tsx`, `tests/unit/push.test.ts`, `tests/unit/settings.test.ts`. Also an `await` in `src/lib/server/push-actions.ts`, `src/app/dashboard/layout.tsx` and `src/app/dashboard/settings/page.tsx`
- **Copy from:** `readSiteConfig` in `src/lib/server/site-config.ts`, for two first visits at once
- **Read:** [Second step, passkeys and looking as someone else](../../ai/backend.md#second-step-passkeys-and-looking-as-someone-else)
- **Not in this task:** the button "Make new keys"
- **Check:** `npx vitest run --pool=forks tests/unit/push.test.ts tests/unit/settings.test.ts && npm run typecheck`

## [x] 6. The app has the name from the settings

- **Proves:** AC-1 (the name everywhere)
- **Do:** `getAppName()` in `settings.ts`: calls `connection()` of `next/server` first, so no page keeps the name of the build, then the row `APP_NAME`, else `siteConfig.name`. When the database does not answer: `reportError` and `siteConfig.name`. The root layout gets `generateMetadata` and an `AppNameProvider`; `Brand` and `Navbar` use `useAppName()`, and the footer gets the name as a prop. `manifest.ts` and the emails use `getAppName()`, but outside a request (a timed job) `connection()` throws: emails use a variant without it. Second step: `hooks.before` in `better-auth.ts` puts the name as `issuer` in the body of `/two-factor/enable`; passkeys: `hooks.after` replaces `rp.name` in the answer of `/passkey/generate-register-options`.
- **Change:** `src/app/layout.tsx`, `src/components/providers/app-name-provider.tsx`, `src/components/layout/Brand.tsx`, `src/lib/server/email.ts`, `src/lib/server/better-auth.ts`. Also one line in `Navbar.tsx`, `Footer.tsx`, `manifest.ts` and `src/app/home/userguide/page.tsx`
- **Copy from:** `src/components/providers/tenant-words-provider.tsx`
- **Read:** [Server and client](../../ai/architecture.md#server-and-client)
- **Check:** `npx vitest run --pool=forks tests/unit/settings.test.ts tests/unit/auth-hooks.test.ts tests/component/navigation.test.tsx && npm run build:app`

## [x] 7. The settings can be saved, safely (strong model)

- **Proves:** AC-10, AC-11, AC-14, AC-16
- **Do:** `src/lib/validation/settings.ts` with `appNameSchema` (2 to 40 letters), `emailSettingsSchema` and `storageSettingsSchema`; the secret is optional there. Actions `saveAppName`, `saveEmailSettings`, `removeEmailSettings`, `saveStorageSettings`, `removeStorageSettings`, `makePushKeys`, `sendTestEmailToMe`, each with `withActionPermission(["platform:site"], …)`. Order in each: check the form, refuse a group of the environment, `confirmOwnPassword(formData)`, then save. That one calls `auth.api.verifyPassword`, wrong is `fieldError("currentPassword", "This is not your password")`; the app name and the test do not ask for it. Empty secret: keep the saved one, but with another `SMTP_HOST` or `SMTP_PORT`, another `R2_ACCOUNT_ID` or `R2_ACCESS_KEY_ID`, or an unreadable or missing one: `fieldError` at the secret, "Enter it again: it belongs to the server that was set before". Security log: new action `settings.changed`, "Changed email, storage or push", with the names of the changed fields. New limit `test-email`: 10 in 15 minutes, per person.
- **Change:** `src/lib/validation/settings.ts`, `src/lib/server/settings-actions.ts`, `src/lib/server/rate-limit.ts`, `src/lib/server/services/security-log.service.ts`, `tests/unit/settings-actions.test.ts`
- **Copy from:** `updateSiteConfig` in `src/lib/server/platform-actions.ts`; for the test `tests/unit/auth-actions.test.ts`, which has the real Better Auth in memory
- **Read:** [Server actions](../../ai/backend.md#server-actions), [Make a form](../../ai/forms.md#make-a-form)
- **Not in this task:** the screen
- **Check:** `npx vitest run --pool=forks tests/unit/settings-actions.test.ts tests/unit/access.test.ts`

## [x] 8. A super admin changes them in Site settings

- **Proves:** AC-10 (the page), AC-13 (the text), AC-17
- **Do:** sections **App**, **Email**, **File storage** and **Push notifications** above "Payments", each with a `SettingsRow`: a `Status` ("On", "Not set", "Set by the environment", "Enter it again") and buttons. "Change" opens a `SidePanel` with the form and, as last field, "Your password". A secret that is set has the hint "Set. Leave empty to keep it". Email also has "Send test email", and email and storage "Remove" with a `ConfirmDialog` that has the password field. "Not set" says what does not work without it. Set by the environment: no buttons but the test, and the names that are missing. "Make new keys" says that everyone has to turn on notifications again.
- **Change:** `src/app/dashboard/platform/site/page.tsx`, `src/components/dashboard/platform/ConnectionSettings.tsx`, `src/components/dashboard/platform/SiteSettings.tsx`
- **Copy from:** `SiteSettings.tsx` for the rows, `AddUser.tsx` in the same folder for the panel
- **Read:** [Settings page](../../ai/page-patterns.md#settings-page), [What only you can see](../../ai/usability.md#what-only-you-can-see)
- **Check:** `PAGES=/dashboard/platform/site npx playwright test pages --trace off`

## [x] 9. A link can be made, and the first admin too (strong model)

- **Proves:** AC-3, AC-5 (the logic), AC-6, AC-7, AC-19, AC-20
- **Do:** `setup.service.ts` with the functions of the spec. `createSetupLink()` refuses when the app is set up (FR-12) and else saves the hash, clears `browserHash` and keeps `step`. `openSetup(key)`: one `updateMany` with `linkHash`, `finishedAt: null` and `expiresAt` in the `where`, that clears `linkHash` and sets `browserHash`; count 0 is refused. `getSetupStep(browserKey)`: the step, or `null`. `makeFirstAdmin` as under "The race", with `saveAdminAccount(tx, …)` that the seed uses too; it also removes `TwoFactor` rows and passkeys and sets `twoFactorEnabled` to false. The seed marks `Setup` as finished whenever there is a super admin after it. `saveSetupApp` does all of FR-7 in one transaction and moves to step 3; one tenant with sign-up closed has to be possible, and turning multi-tenancy off never changes sign-up (`switchTenancy` in `tenancy.service.ts`). `finishSetup` only works in step 3. `scripts/setup-link.ts` prints only the link and "Works once, for 24 hours", and refuses with `CI` or `VERCEL`.
- **Change:** `src/lib/server/services/setup.service.ts`, `scripts/setup-link.ts`, `prisma/seed.ts`, `package.json`, `tests/unit/setup.test.ts`. Also `eslint.config.mjs`
- **Copy from:** `keepSuperAdmin` and `addUser` in `src/lib/server/services/user.service.ts`; `prisma/seed.ts` for the account
- **Read:** [Change users or roles](../../ai/backend.md#change-users-or-roles)
- **Not in this task:** cookies, the page
- **Check:** `npx vitest run tests/unit/setup.test.ts && npm run db:setup && npm run setup:link; test $? -ne 0`: the local database has an admin, so the command has to refuse

## [x] 10. The wizard answers only the browser that opened the link (strong model)

- **Proves:** AC-4, AC-6
- **Do:** `withSetupKey(step, fn)` in `setup-actions.ts` reads the cookie `setup`, and refuses with "This link does not work any more. Make a new one." when `getSetupStep` is not that step. Actions: `openSetupLink` (the only one without the cookie; sets it: httpOnly, `sameSite: "lax"`, `secure` when `APP_URL` is https, path `/setup`, until `expiresAt`), `createAdmin` (then `signInEmail`; when that fails the wizard still goes on), `saveApp`, `saveSetupEmail` (saves, then sends the test to the admin and answers its result), `sendSetupTest`, `closeSetup`. The key goes in `FormData`: look in the terminal of `npm run dev` that Next.js does not print it with the call, and turn off `logging.serverFunctions` in `next.config.ts` when it does. Teach `access.test.ts` the guard `withSetupKey`, with `openSetupLink` as the one exception.
- **Change:** `src/lib/validation/setup.ts`, `src/lib/server/setup-actions.ts`, `tests/unit/setup-actions.test.ts`, `tests/unit/access.test.ts`
- **Copy from:** `src/lib/server/action-helpers.ts` for the wrapper, `signup` in `src/lib/server/auth-actions.ts`
- **Read:** [Sign-in and secrets](../../ai/backend.md#sign-in-and-secrets)
- **Not in this task:** the page
- **Check:** `npx vitest run --pool=forks tests/unit/setup-actions.test.ts tests/unit/access.test.ts`

## [x] 11. The wizard on the screen

- **Proves:** AC-1, AC-2, AC-17
- **Do:** `/setup`, on request only and with `robots: { index: false }`. Finished: to `/dashboard`. No valid cookie: how to get a link, with `npm run setup:link` in `InlineCode`, and a client part that finds `#key=`, takes it out of the address with `history.replaceState`, calls `openSetupLink` and refreshes. Else `AuthPageLayout` with `Stepper` and the form of the step. Step 2 uses `Choice` for who the app is for (one team chosen) and for who can sign up (invited people chosen), with a line under each that says what it means. Step 3: "Skip" and "Save and send test email"; after it was sent "Finish" is the main button, and the values can still be changed. Email set by the environment: only the test and "Finish". `/login` leads to `/setup` while the app is not set up: one query on the primary key, so that signing in stays fast. Look at every step at 360 pixels, light and dark, with an error too.
- **Change:** `src/app/setup/page.tsx`, `src/components/setup/SetupWizard.tsx`, `src/components/setup/OpenSetupLink.tsx`, `src/app/login/page.tsx`
- **Copy from:** `src/app/signup/page.tsx`; `src/app/dashboard/samples/wizard/SupplierWizard.tsx` for the look of steps, never import from it
- **Read:** [Form in steps](../../ai/page-patterns.md#form-in-steps), [Sign-in and message page](../../ai/page-patterns.md#sign-in-and-message-page), [Rules for a public page](../../ai/public-pages.md#rules-for-a-public-page)
- **Check:** `npm run typecheck && npx vitest run tests/unit/pages.test.ts tests/unit/maintainability.test.ts`

## [x] 12. A browser goes through the whole wizard (strong model)

- **Proves:** AC-1, AC-2, AC-3, AC-5, AC-6, AC-8, AC-17
- **Do:** only when `setup` is named: Playwright makes an empty database `setup_check` next to the one of `.env`, runs the migrations, and starts a second app on `E2E_SETUP_PORT` (default 3997) with `NEXT_DIST_DIR=.next-setup`, no `ADMIN_*`, `SMTP_*` or `VAPID_*`, and its output in a file. A small mail server on `node:net` keeps what it gets. The test runs at 360 pixels: no key, a wrong key, the link, step 1 with an error, a reload, a new link in another browser, step 2, a refused and a good test email, finish, `/setup` again, the used link, the name in the menu and the tab. The race: two browser contexts with the same cookie press the button of step 1 at once, with different addresses; then count super admins in the database. Last: the key is not in the output. Axe on each step, as in `pages.spec.ts`. Run `setup:link` without `CI` in its environment.
- **Change:** `playwright.config.ts`, `tests/e2e/setup.spec.ts`, `tests/e2e/mail-server.ts`, `README.md` (the table "On demand"), `.gitignore`
- **Copy from:** `sso` in `playwright.config.ts` and `tests/e2e/sso.spec.ts`; `tests/speed/database.ts` for a database of its own
- **Read:** [A new test: automatic or on demand](../../ai/quality.md#a-new-test-automatic-or-on-demand)
- **Check:** `npx playwright test setup --trace off`

## [x] 13. Installing asks less, and says where to go on

- **Proves:** AC-1, AC-7
- **Do:** the script asks only for the domain and the database, and the questions about swap, Nginx and https. After the start it runs `setup:link` as the app, and shows the link when `[ -t 1 ]`, else the command. No link when `ADMIN_EMAIL` was given. `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SMTP_*` given as variables work as before; an email without a password is an error. Certbot without an address: `--register-unsafely-without-email`. The last lines no longer speak of `SMTP_*`. Vercel: run `npm run setup:link` on your own computer with the settings of the site, or set `ADMIN_*`. Take the push keys out of `env.development`.
- **Change:** `scripts/install-production.sh`, `docs/guide/deployment.md`, `.env.example`, `env.development`, `docs/guide/getting-started.md`
- **Read:** [After every change](../../ai/documentation.md#after-every-change)
- **Check:** `bash -n scripts/install-production.sh && npx vitest run tests/unit/docs.test.ts`. Run it on an empty Ubuntu, and again on top of itself. No such computer? Say so in the report

## [x] 14. Look at the whole and finish (strong model)

- **Proves:** every `AC-*` row
- **Do:** the wizard and Site settings once by hand on a clean database, large and at 360 pixels, with pictures. Then start with another `BETTER_AUTH_SECRET` and repair email (AC-13). Start the version of `main` on the new database (AC-18). Lines for the new tables and functions in `tests/speed`. Documents: `README.md` (features, settings, first start), `docs/guide/testing.md`, `several-servers.md`, `developer-guide.md`, `tenants.md` and `roles-and-permissions.md` where they name `ADMIN_EMAIL` or `SMTP_*`, `docs/ai/backend.md` (rule: a new setting goes in `settings.ts`, a secret through `secret-box.ts`).
- **Read:** [Add something new](../../ai/speed.md#add-something-new)
- **Check:** `npm run check`

## Notes for the next task

- All tasks are done on the branch `feat/setup-wizard`, which also holds `fix/focus-table-limit-port`: the limit `own-password` has to be cleared after a correct password.
- Not tried: the install script on an empty Ubuntu, a real bucket of Cloudflare R2, a real mail service, and Vercel.
- A few test files together: add `--pool=forks`, or the mocks of one file reach another.
