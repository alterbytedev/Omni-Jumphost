# Remove features you do not need: tasks

The work of [SPEC.md](./SPEC.md), in pieces that one session can finish. Do one with the skill `next-task`.
How to split: [features.md](../../ai/features.md#2-tasks). A task that marks a feature touches many files, with a
few lines in each: that is one thing, and it only works when all of it is done.

## [x] 1. One team reads the name of the app, never of a tenant (strong model)

- **Proves:** AC-10
- **Do:** In `tenant.service.ts`, one function `withShownName(tenant)`: while `isMultiTenant()` is false it gives the same tenant with `name` from `readAppName()`. Use it in `readTenantOf`, `findTenantById`, `listInvitesFor` and `acceptInvite`, after the query and never inside a transaction. Everything on screen, in emails and notifications takes the name from these four. The row in the database keeps its name. Test the four with it on and off.
- **Change:** `src/lib/server/services/tenant.service.ts`, `tests/unit/tenant.test.ts`, and other unit tests only when a mock is missing
- **Copy from:** the mocks of `siteConfig` in `tests/unit/tenant.test.ts`
- **Read:** [Rows that belong to a tenant](../../ai/backend.md#rows-that-belong-to-a-tenant)
- **Not in this task:** any text
- **Check:** `npx vitest run --pool=forks tests/unit/tenant.test.ts tests/unit/tenancy.test.ts`

## [x] 2. The dashboard has no word "tenant" for one team

- **Proves:** AC-9 for the dashboard, AC-11
- **Do:** These texts, and no others:
  - `TenancySetting.tsx`: the row is "Who is this app for?", with "One company or team. Everyone works together." or "Many customers. Each has its own people and data." The switch gets the label "Many customers". The dialog is "Serve many customers" or "Serve one team". Its list says "customer" and "team" for "tenant", and "on the Tenants page" becomes "on a page that appears in the menu". The toasts: "The app now serves many customers", "The app now serves one team".
  - `InvitesForMe.tsx`, when the person is in one already: "You can be in one team at a time. To join, leave X first, on the … page."
  - Errors: `HAS_ONE` is "You are in a team already. Leave it first."; "You are not in a team."; `assertMultiTenant` says "Not possible while the app serves one team."; the two in `switchTenancy` say "customer" for "tenant".
  - `tenant-actions.ts`: `created “${name}”`. `platform-actions.ts`: "For many customers" or "For one team".
  - Roles page and `RoleGuide`: with one team the label of `tenant:manage` is "Manage people with a lower role". Do it with a function in `src/lib/tenant-words.ts`, next to `getPageName`.
- **Change:** the files named here, `src/lib/server/tenant.ts`, `src/lib/server/services/tenancy.service.ts`, and the tests that compare these texts
- **Copy from:** the words of `src/components/setup/SetupWizard.tsx`, "Who is this app for?"
- **Read:** [design-system.md](../../ai/design-system.md)
- **Not in this task:** the homepage and the samples
- **Check:** `npx vitest run --pool=forks tests/unit/tenancy.test.ts tests/unit/tenant.test.ts tests/unit/rbac.test.ts tests/component/role-matrix.test.tsx`

## [x] 3. The homepage and the samples fit one team too

- **Proves:** AC-9, AC-11
- **Do:**
  - `HomeItem`, `HomeArea` and the previews may have `forCustomers: true`. The page leaves those out when `isMultiTenant()` is false. Mark the area "Every customer in their own space" only in its parts about tenants, and give the area a second title and text for one team: "Your people, with the right access".
  - Every other text on the homepage, the description in `site.ts` and the texts of the samples named in the spec: words that are true for both.
  - Correct the comment in `home.ts` and the sentence in `docs/guide/tenants.md` that say the switch does not change the homepage.
  - Then a Playwright script outside the repository: multi-tenancy off, open every address of `nav.ts` and `/home` as super admin and as viewer, and search the text and the title of the page for "tenant". Put the setting back after it.
- **Change:** `src/config/home.ts`, `src/config/home-features.ts`, `src/config/site.ts`, `src/app/home/page.tsx`, `src/components/home/{Features,FeaturePreviews,PreviewScreens}.tsx`, the four samples, `tests/component/home.test.tsx`, `docs/guide/tenants.md`
- **Read:** [page-patterns.md](../../ai/page-patterns.md)
- **Not in this task:** marks for removing
- **Check:** `npx vitest run tests/component/home.test.tsx`

## [x] 4. The choice of payment provider has a place of its own

- **Proves:** the part "Payments get one place" of the spec
- **Do:** `PaymentSetting.tsx` with the section that is in `SiteSettings.tsx` now, the same words and look. `payment-actions.ts` with `savePaymentProvider(formData)`: `platform:site`, `parseForm`, `logSecurity("site.changed")`, `revalidatePath`. `savePaymentProvider` in `payment.service.ts` writes the column. Take `paymentProvider` and `keysSet` out of `SiteSettings.tsx`, `saveSiteConfig` and `updateSiteConfigSchema`. The new service function gets its line in `tests/speed/functions.speed.ts`.
- **Change:** `src/components/dashboard/platform/{PaymentSetting,SiteSettings}.tsx`, `src/app/dashboard/platform/site/page.tsx`, `src/lib/server/{payment-actions,site-config}.ts`, `src/lib/server/services/payment.service.ts`, `src/lib/validation/{payment,site-config}.ts`, `tests/unit/{payments,platform-actions}.test.ts`
- **Copy from:** `setMultiTenant` in `src/lib/server/platform-actions.ts`, and `TenancySetting.tsx`
- **Read:** [Server actions](../../ai/backend.md#server-actions)
- **Not in this task:** marks
- **Check:** `npx vitest run --pool=forks tests/unit/payments.test.ts tests/unit/platform-actions.test.ts`

## [x] 5. `features:remove` works, for the samples (strong model)

- **Proves:** AC-3 to AC-7 for the samples, FR-1 to FR-8
- **Do:**
  - `scripts/features.json`: for each feature `paths`, `packages`, `scripts`, `words`, `env`, `usedBy` (a list of `{ feature, where }`) and `note` (what to do before, such as ending subscriptions). Only `samples` now.
  - `scripts/remove-features.mjs`: first all checks, in this order: names, git, `usedBy`, marks, new schema with `prisma migrate diff --from-schema --to-schema --script`. Then the changes: files, lines, `package.json`, the migration folder (later than the newest one), the entry in `features.json`, `prisma generate`, and `npm uninstall` last. Marks are found with `git ls-files`, except in `docs/specs` and `scripts`. Functions that only read text are exported, so a test can use them.
  - `samples:remove` in `package.json` becomes `node scripts/remove-features.mjs samples` and goes with the samples. Delete `scripts/remove-samples.mjs`, and mark `/survey` in `robots.ts`.
  - `tests/unit/features-remove.test.ts`: on a small repository in a temporary folder: removes, refuses for each reason of FR-1 to FR-4 with nothing changed. On the real map: every path exists, every mark has a partner, and after taking out paths and lines in memory no file has a word of `words` (FR-8).
- **Change:** the files named here, `docs/guide/samples.md`, `docs/guide/getting-started.md` (table of commands)
- **Copy from:** `scripts/remove-samples.mjs`: its pattern for a block and its checks before a change
- **Read:** [Keep the repository clean](../../ai/maintainability.md#keep-the-repository-clean)
- **Not in this task:** the other features
- **Check:** `npx vitest run --pool=forks tests/unit/features-remove.test.ts`

## [x] 6. The homepage can go

- **Proves:** AC-1 and AC-3 for `home`, AC-8
- **Do:** The entry `home` in `features.json`, from [the map](./SPEC.md#home), and marks in the shared files. `src/app/page.tsx` has `redirect("/dashboard")` below the marked redirect to `/home`. The logo in `auth-page-layout.tsx` and the link in the sample `cards` point to `/`.
- **Change:** the shared files of the map
- **Not in this task:** lines of the homepage about other features
- **Check:** `npx vitest run --pool=forks tests/unit/features-remove.test.ts tests/unit/docs.test.ts tests/unit/seo.test.ts`

## [x] 7. Payments can go

- **Proves:** AC-1, AC-3, AC-4 and AC-5 for `payments`
- **Do:** The entry `payments`, from [the map](./SPEC.md#payments), with `usedBy` samples (`src/app/dashboard/samples/billing`) and the note to end running subscriptions first. Marks in the shared files. A sentence that names several features is written so that it is true without payments.
- **Change:** the shared files of the map, without those that task 4 cleaned
- **Not in this task:** the subscription check itself in `tenant.service.ts`: only marks around it
- **Check:** `npx vitest run --pool=forks tests/unit/features-remove.test.ts tests/unit/docs.test.ts tests/unit/tenant.test.ts`

## [x] 8. The Python service can go

- **Proves:** AC-1 and AC-3 for `automation`
- **Do:** The entry `automation`, from [the map](./SPEC.md#automation), with `usedBy` samples (`src/app/dashboard/samples/systems`). `docs/guide/other-systems.md`: the general part first, everything about Python in one marked block. The same in the README. `webhooks.ts` keeps an empty list. Edit skills in `.agents/skills`, then `npm run docs:sync`; do not mark the front matter of a skill: rewrite its description so it is true without Python.
- **Change:** the shared files of the map
- **Not in this task:** `callSystem`, `readOwnSystem`, `signature.ts`, `systems.test.ts`
- **Check:** `npx vitest run --pool=forks tests/unit/features-remove.test.ts tests/unit/docs.test.ts tests/unit/systems.test.ts`

## [x] 9. The two languages can go

- **Proves:** AC-1 and AC-3 for `i18n`
- **Do:** The entry `i18n`, from [the map](./SPEC.md#i18n), with `usedBy` samples (`src/app/survey`). Marks in the shared files.
- **Change:** the shared files of the map
- **Check:** `npx vitest run --pool=forks tests/unit/features-remove.test.ts tests/unit/docs.test.ts`

## [x] 10. The guide, and the proof

- **Proves:** every `AC-*` row
- **Do:**
  - `docs/guide/start-your-app.md`: clone, remove what you do not need, set up in the wizard, go online, get updates. With updates: a file that you removed and the template changed stays removed (`git rm`). `docs/ai/features.md`: a new feature that can be removed gets an entry and marks.
  - In a temporary copy with its own `node_modules`: `samples`, `home`, `samples payments`, `samples automation`, `samples i18n`, then all five. After each: `npm run check`, `npm run build:app`, and a new copy for the next one.
  - Run the migrations on a throwaway database for the runs with `samples payments` and all five, and compare with `prisma migrate diff --exit-code`. Drop the database.
  - Follow the guide once, from the clone to the wizard. Start the app without the homepage and open `/`.
- **Change:** the two documents, `docs/README.md` when a title changed, this file, the spec
- **Check:** `npm run check`

## Notes for the next task

- The map in the spec comes from `git grep` on 2026-12-28. The words in `features.json` find what the map forgot.
- `npm run check` and the build after each removal were asked for by the user in this spec. Nothing longer.
- Different from the tasks: marks are looked for in `scripts` too, except in the script and its map, because `check.sh` and `security-audit.mjs` need them. `src/components/home/Systems.tsx` belongs to `home` and to `automation`: when one goes, the map of the other loses the path. In `signature.ts` and `systems.test.ts` only a sentence that named the Python service changed.
- Proved on 2026-12-28 in temporary copies: the six removals with `npm run check` and the build, the migrations of `samples payments` and of all five, the three refusals, and the guide from the clone to the end of the wizard with `samples home`.
