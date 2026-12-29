# Start your app

From this template to your own app. Do it once, in this order.

## 1. Your own repository

You need Git, Node.js 26 and Docker, see [Getting started](./getting-started.md#by-hand). Make the repository
**private** unless everyone may read your code, and keep a line to the template for its updates:

```bash
git clone https://github.com/alterbytedev/alterbyte-saas-kit my-app && cd my-app
git remote rename origin template
git remote add origin git@github.com:you/my-app.git
git push -u origin main

cp env.development .env
npm install
```

## 2. Remove what you do not need

Do it first: there is less to read, to test and to keep up to date. `npm run features:remove` lists what can go.
One command takes out all that you name, with its files, packages, settings and tables:

```bash
npm run features:remove samples home
```

| Name | What goes |
| --- | --- |
| `samples` | The example pages, with the public form | <!-- samples:start, samples:end -->
| `home` | The public homepage. `/` then opens the dashboard, or the sign-in page | <!-- home:start, home:end -->
| `payments` | Stripe and Xendit. The samples use it, so they go too | <!-- payments:start, payments:end -->
| `automation` | The Python service. Links to other systems stay. The samples use it, so they go too | <!-- automation:start, automation:end -->
| `i18n` | Pages in two languages. The samples use it, so they go too | <!-- i18n:start, i18n:end -->

- It refuses while something is not committed, so you can always go back: `git restore . && git clean -fd && npm install`.
- Want to learn from the samples first? Keep them, and remove them later with the same command.
- Is the app online already? The next deploy deletes the tables of the feature. Make a backup first.

Then look at `git diff`, and commit:

```bash
npm run check
git add -A && git commit -m "Remove what we do not need"
```

## 3. Make it yours

| What | Where |
| --- | --- |
| Description, and the name until the wizard asks for it | `src/config/site.ts`, `name` in `package.json` |
| Text of the homepage | `src/config/home.ts`, `src/config/home-features.ts` | <!-- home:start, home:end -->
| Colours and logo | [The design system](../ai/design-system.md) |
| Menu and permissions | `src/config/nav.ts` |

## 4. Set it up in the browser

With an empty database, the wizard makes your account, names the app and asks who it is for: one team, or
many customers. For one team, nothing on the screen is about customers.

```bash
sudo docker compose up -d --wait db
npm run db:deploy
npm run setup:link
npm run dev
```

Open the link that `setup:link` printed. Use `db:deploy` here, not `db:setup` or `./scripts/dev-ready.sh`: those
make a local admin, and then there is no wizard.

## 5. Put it online

Follow [Deployment](./deployment.md), with secrets of your own: never those of `env.development`. The wizard is
there too, for the database of your site. Before the first real user:

- Preview and production each have their own database.
- Email works, so people can verify their address and reset a password.
- The super admin has two-factor sign-in on, see [Second step](./sign-in-security.md#super-admins-need-two-factor).
- On GitHub, protect `main`: only pull requests, with the checks green.
- `npm run smoke https://your-site` passes, and you restored a backup once.

## 6. Get updates of the template

```bash
git fetch template
git switch -c update-template
git merge template/main
```

Fewer conflicts when you add your own files and change few of those of the template. When git stops:

- **"deleted in HEAD and modified in template/main"**: you removed that file. Keep it that way with `git rm <file>`.
- **`scripts/features.json`**: keep your side, where what you removed is gone, and add the entries of features that are new.
- **A new file of a feature you removed**: delete it too.
- **A migration folder**: keep both sides. Only one that changes a table you removed goes: delete that folder.

Then `npm install && npm run check`, and open a pull request.

Ask for one in a while: "run a security audit". An AI agent then follows the skill `security-audit`.
