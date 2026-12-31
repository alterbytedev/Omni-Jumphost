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
| Description, and the name until one is saved in Site settings | `src/config/site.ts`, `name` in `package.json` |
| Colours and logo | [The design system](../ai/design-system.md) |
| Menu and permissions | `src/config/nav.ts` |

## 4. Make your account

With an empty database, the app opens at a page where you make the first account. It starts for one team.

```bash
sudo docker compose up -d --wait db
npm run db:deploy
npm run dev
```

Use `db:deploy` here, not `db:setup` or `./scripts/dev-ready.sh`: those make a local admin.

## 5. Put it online

Follow [Deployment](./deployment.md), with secrets of your own: never those of `env.development`. Your account is made there the same way. Before the first real user:

- Preview and production each have their own database.
- Email works, so people can verify their address and reset a password.
- The super admin has a long password of their own. [Two-factor sign-in](./sign-in-security.md#turn-them-on) is a good extra, not required.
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
