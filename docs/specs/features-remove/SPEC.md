---
title: "Remove features you do not need"
slug: "features-remove"
status: done
created: "2026-12-28"
updated: "2026-12-28"
owner: ""
---

# Remove features you do not need

## Problem / outcome

Someone who bases an app on this template spends most of the first days on taking features out by hand.
Success: one command takes a feature out completely, the app still passes every check, and an app for one
team shows nothing about tenants.

## Scope & non-goals

**In scope**

- `npm run features:remove <name> [<name>…]` for `samples`, `payments`, `automation`, `i18n` and `home`. Without a name it lists what can still go.
- `samples:remove` becomes a short name for `features:remove samples`: one script, not two.
- A test that fails when a removable feature gets a new place that the command does not know.
- Nothing about tenants on a screen, in an email or in a notification while multi-tenancy is off.
- `docs/guide/start-your-app.md` in the new order: clone, remove, set up in the wizard, go online.

**Non-goals (explicit)**

- Removing tenants. Their code always stays.
- A command for `survey`, `webhooks` and `background-tasks`: see [What we decided for each](#what-we-decided-for-each).
- Putting a feature back. Git does that.
- Running a migration, committing, or changing `.env`.

## Users & scenarios

| Actor | Scenario |
|-------|----------|
| Developer with a new app | Clones, runs `npm run features:remove samples payments automation`, reads `git diff`, runs the migration, commits |
| Developer who forgot the samples | Asks for `payments` alone, and reads which sample still uses it and the command that takes both |
| Developer with unsaved work | Is refused, and nothing changed |
| People in an app for one team | Never read the word tenant |

## What we decided for each

| Feature | Now, when it is not set up | Decision |
|---------|----------------------------|----------|
| payments | A section in Site settings, a table, and a package of 24 MB | **Remove.** Not worth hiding: table, package and guide would stay |
| automation | Hidden already without `AUTOMATION_URL` | **Remove.** A second language in the repository, in GitHub's checks and in the security audit is real work |
| i18n | Only the survey uses it | **Remove.** Nearly all of it is files of its own |
| home | Always there: `/` opens it | **Remove.** It sells this template. Almost every app replaces it |
| survey | A sample: nothing outside the samples works with it | **No command of its own.** It goes with `samples` |
| webhooks | Invisible: with no sender listed, every message is refused | **Stays.** One route, one table. Most apps sooner or later receive a message |
| background-tasks | Invisible until a page shows `TaskList` | **Stays.** The bell looks for tasks that stopped (`api/notifications`), and imports and exports need it |

Payments do not use the webhooks part: Stripe and Xendit have routes of their own. `signature.ts` stays
always: timed jobs, background tasks and `callSystem` use it.

## Which needs which

| Feature | Is used by | So |
|---------|-----------|----|
| payments | samples (Billing) | Refused until the samples go, or in the same command |
| automation | samples (Other systems) | The same |
| i18n | samples (Survey) | The same |
| home | nothing | Can go at any time. Its texts name payments, Python and languages: those lines go with their feature |
| samples | nothing | Can go at any time |

## The map

"Shared" is a file that stays and loses some lines. Today's places; the changes in
[Technical approach](#technical-approach-this-repo) make the shared lists shorter.

### payments

| Kind | What |
|------|------|
| Own files | `src/config/payments.ts`, `src/config/payment-providers.ts`, `src/lib/server/payments/`, `src/lib/server/services/payment.service.ts`, `src/app/api/payments/`, `tests/unit/payments.test.ts`, `docs/guide/payments.md` |
| Database | Table `Payment`, `Tenant.payments`, column `SiteConfig.payment_provider` |
| Menu, permission | None |
| Environment | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN` |
| Package | `stripe` |
| Shared code | `env.ts`, `site-config.ts` and its validation, `SiteSettings.tsx` and its page, `tenant.service.ts` (a tenant that pays cannot be deleted), `eslint.config.mjs`, `site.ts`; of the homepage `home.ts`, `home-features.ts`, `PreviewScreens.tsx`, `FeaturePreviews.tsx` |
| Shared tests | `access`, `platform-actions`, `tenant`, `maintainability`; `fill.sql` and `functions.speed.ts` |
| Shared documents | `.env.example`, `README.md`, `docs/README.md`, `architecture.md`, `components.md`, `other-systems.md` (ai), `developer-guide.md`, `getting-started.md`, `deployment.md`, `other-systems.md` (guide), `testing.md` |

### automation

| Kind | What |
|------|------|
| Own files | `services/automation/`, which is all of `services`, and `src/components/home/Systems.tsx` |
| Database, menu, permission, npm package | None |
| Environment | `AUTOMATION_URL`, `AUTOMATION_SECRET` |
| Script | `test:automation` |
| Shared code | `env.ts`, `systems.ts` (the last line), `webhooks.ts` (the only sender), `site.ts`; of the homepage `home.ts` (the whole part "talking to each other") and `PreviewScreens.tsx` |
| Shared tools | `.github/workflows/ci.yml`, `check.sh`, `security-audit.mjs`, `eslint.config.mjs`, `playwright.config.ts`, `setup-address.ts` |
| Shared tests | `docs`, `repository`. `systems.test.ts` stays: it tests the general part, with examples of its own |
| Shared documents | `.env.example`, `AGENTS.md`, `README.md`, `docs/README.md`, the skills `connect-system` and `security-audit` with their copies, `architecture.md`, `features.md`, `other-systems.md` and `quality.md` (ai), `ai-agents.md`, `background-tasks.md`, `deployment.md`, `getting-started.md`, `other-systems.md` and `testing.md` (guide) |
| Stays | `callSystem`, `readOwnSystem`, `signature.ts` and the webhooks, for any other system |

### i18n

| Kind | What |
|------|------|
| Own files | `src/lib/i18n/`, `src/lib/server/locale.ts`, `src/components/providers/locale-switch.tsx`, `tests/unit/i18n.test.ts` |
| Database, menu, permission, environment, package | None. The choice is a cookie |
| Shared code | One line in `home-features.ts` |
| Shared tests | `access`, `maintainability`, `repository`: names in a list |
| Shared documents | `architecture.md`, `public-pages.md`, `developer-guide.md`, `testing.md` |

### home

| Kind | What |
|------|------|
| Own files | `src/app/home/`, `src/components/home/`, `src/config/home.ts`, `src/config/home-features.ts`, `tests/component/home.test.tsx`, `tests/e2e/example.spec.ts` |
| Database, permission, environment | None |
| Menu | "Public site" in `nav.ts` |
| Packages | `react-markdown`, `remark-gfm`: only the page `/home/userguide` uses them |
| Shared code | `src/app/page.tsx`, `sitemap.ts`, `site.ts` (`marketingNavLinks`), `auth-page-layout.tsx` (link of the logo), the sample `cards` |
| Shared tests | `seo.test.ts`, `pages.spec.ts` |
| Shared documents | `README.md` (row of the browser test), `documentation.md`, `page-patterns.md`, `developer-guide.md`, `start-your-app.md`, `tenants.md` |
| After it | `/` opens the dashboard, which sends a visitor to sign-in. The sitemap is empty |

### samples, with the survey

As `scripts/remove-samples.mjs` has it now: the sample folders, `src/app/survey`, `public/samples`, their
tests and documents, the tables `Project` and `SurveyResponse`, and the lines between `samples:start` and
`samples:end`. New: the word `/survey` in `robots.ts`, and the example of the survey on the homepage.

## What still shows about tenants when it is off

Read from the code on 2026-12-28. The menu, the Tenants page, its API and its actions are closed already.

| Where | Shows | Change |
|-------|-------|--------|
| Overview, Activity, invitation (page, email, notification, push) | The name of the tenant, which nobody can change while it is off | The name of the app from Site settings, decided in one place |
| Site settings | "Multi-tenancy", "Everyone works together in one tenant" | The question of the wizard: "Who is this app for?", one company or team, or many customers. The question before the change speaks of customers |
| Roles page | "change the name", which is not possible | Leave out that part |
| Invitation for someone who is in already, and errors | "You can be in one tenant at a time", "You are not in a tenant", "Not possible while multi-tenancy is off" | Words that are true for both |
| Activity log | "created the tenant “Acme”" | "created “Acme”". Older entries go after 90 days |
| Security log | "One tenant", "Many tenants" | "For one team", "For many customers" |
| Homepage, and the description for search engines | An area about tenants, "Tenant admin", "the right tenant" | Items about many customers are marked in `home-features.ts` and only show when it is on. The rest gets words that are true for both |
| Samples | "Payments of your tenant", "Only a tenant admin" | Words that are true for both |

The developer guide at `/home/userguide` explains the code, so it keeps the word. It goes with `home`.

## Functional requirements

| ID | Requirement |
|----|-------------|
| FR-1 | `features:remove` takes one or more names. Unknown, or removed already: it says so, lists the names, and changes nothing |
| FR-2 | It refuses when git has changes that are not committed, new files too, and when this is not a git repository |
| FR-3 | It refuses when another feature that stays needs it. The message names that feature, where, and the command that takes both |
| FR-4 | It checks all of this, every start and end mark, and the new schema before it changes a file. Any problem: nothing changed |
| FR-5 | It deletes the own files, the marked lines, the packages (also from `package-lock.json`), the npm scripts, and the lines of the schema |
| FR-6 | When a table or column goes, it writes one migration for the whole command. It never connects to a database, and says which data the migration deletes |
| FR-7 | It ends with what to do next: read `git diff`, `npm run check`, the migration, commit. Names in `.env` that nothing reads any more are listed, without values |
| FR-8 | A test fails when a word of a feature, such as `stripe`, is in a file that would stay after removing it |
| FR-9 | While multi-tenancy is off, no screen, email, notification or homepage says tenant |

## Acceptance criteria

| ID | Criterion |
|----|-----------|
| AC-1 | In a temporary copy, after removing `samples`, `home`, and `samples` with each of `payments`, `automation` and `i18n`: `npm run check` and the production build pass, every time |
| AC-2 | The same after removing all of them in one command |
| AC-3 | After each of them, the words of the feature are in no file, except old migrations and `docs/specs` |
| AC-4 | The migration that was written, run on a throwaway database with all earlier ones, gives exactly the new schema |
| AC-5 | `payments` alone, while the samples are there, is refused with the command that takes both, and `git status` is clean after it |
| AC-6 | With one changed or new file it is refused, and that file is as it was |
| AC-7 | With a mark without its partner it is refused, names the file, and nothing changed |
| AC-8 | After removing `home`, a visitor of `/` gets the sign-in page, and someone signed in the dashboard |
| AC-9 | With multi-tenancy off, a script opens every dashboard page and the homepage as super admin and as viewer, and finds the word tenant nowhere. `/dashboard/platform/tenants` is refused |
| AC-10 | With it off, an invitation, its email and its notification carry the name of the app |
| AC-11 | With it on, all these screens still say what they said, except the changed words of the table above |
| AC-12 | `start-your-app.md` was followed from the clone to the wizard, once, as written |

## Technical approach (this repo)

- **Data:** no new table. Removing `payments` drops its table and column, removing `samples` drops its two tables.
- **Start:** by hand, because it is a script and changes in text, not a list of records.
- **The map:** `scripts/features.json`, one entry for each feature: `paths`, `packages`, `scripts`, `words`, and `usedBy` with the place. `scripts/remove-features.mjs` reads it, and takes the entry out when the feature goes. It replaces `scripts/remove-samples.mjs`.
- **Marks:** the way of the samples, with the name of the feature: `payments:start` and `payments:end`. The script finds them in all files of git by itself, so there is no list of files to forget. `package.json` cannot hold marks: the map names what goes.
- **Payments get one place:** the choice of provider moves out of `SiteSettings.tsx`, `site-config.ts` and its validation to `PaymentSetting.tsx` with its own action in `payment-actions.ts`. The Site settings page then has two marked places: the import and the line that shows it.
- **Texts that name several features,** such as "Sign-in, payments, background work", become sentences that stay true. Marks inside a sentence are not possible.
- **Documents:** the Python part of the guide `other-systems.md` becomes one block, so the general part stands alone.
- **Migration:** `prisma migrate diff --from-schema <old> --to-schema <new> --script` compares two files. Tried on 2026-12-28 for payments without a database: it drops the table and the column.
- **Packages:** `npm uninstall`, as the last step. Needs no internet when the packages are installed.
- **Tenants off:** the services that give the name of a tenant give the name of the app when it is off. `tenant-words.ts` keeps the words.

## Security & access

- **Auth / roles:** the new action for the provider asks for `platform:site`, as now. No permission is added.
- **Ownership / IDOR:** unchanged. Every query keeps its tenant, also when multi-tenancy is off.
- **Data:** the migration for payments deletes the payments. The script says so. It does not run it.
- **A running subscription:** Stripe goes on charging after the code is gone. The script says to end them first.
- **Secrets / PII:** `.env` is only read for the names in it, never written, and no value is printed.

## Observability / errors

- **User-visible errors:** each refusal is one or two sentences: what is wrong, and the command that solves it.
- **When npm fails halfway:** the files are changed already. The script says which command to run again, or `git restore . && git clean -fd && npm install` for everything back. That is safe, because there was nothing uncommitted. `npm install` brings back the packages and the Prisma client, which git does not have.

## Definition of done

- [x] Spec `status` updated (`implementing` → `done` when merged).
- [x] `npm run check` passes.
- [x] Acceptance criteria **AC-*** satisfied or explicitly deferred in spec with reason.
- [x] Tests: the script on a small made-up repository (removes, refuses, broken mark), the map against the real one (FR-8), words and names with multi-tenancy off.

## Open questions

Decided on 2026-12-28:

- Payments, automation and i18n are refused until the samples go too, before or in the same command.
- The survey has no command of its own. It goes with the samples.
- The address `/dashboard/tenant` stays, also when multi-tenancy is off, so older links keep working.
