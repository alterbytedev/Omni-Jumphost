---
read_when: Any screen or text a user sees
---

# Design system

The rules for every screen in this product. Follow them for new pages, new
components and changes to existing ones, so a feature added next year looks
like it shipped with the first release.

The product is a working tool for business users. Screens are dense, calm and
predictable: people read tables, change records and leave. Nothing decorates.

It is one dark screen: a sidebar left, the page right, no top bar and no status bar. The sidebar holds the brand,
**Jump to…** (Ctrl K), the open sessions, the hosts and, at the bottom, Settings. On a phone the sidebar is a bar at the
top with the menu behind a button. A page of its own height, such as the open sessions, puts `data-fill` on its root: it
fills the window and scrolls inside itself, and takes the place of the line above the page. Never fill a strip or table
with figures that are not real.

## The six rules

1. **Use what exists.** Look in `src/components/ui` and `src/components/layout` before writing markup. [components.md](./components.md) says which part does which job.
2. **Use tokens only.** Colours, font sizes and corners come from `src/app/globals.css`. No hex values, no `bg-white`, no `text-blue-600`.
3. **Blue means something.** `primary` is for the main action, the current item, links and data marks. It is never decoration.
4. **Lines before boxes.** Separate content with a hairline border or a heading. Never put a card inside a card, or a card around a table.
5. **One page, one main action.** One filled button per page header or form. Every other button is `outline` or `ghost`.
6. **Same edges everywhere.** Every page is a `Page` with one of three widths, its parts end at the same right edge, and nothing leaves half the page empty. See [page-patterns.md](./page-patterns.md#every-page-is-tidy).

## Tokens

| Use | Class | Value |
| --- | --- | --- |
| Page, terminal | `bg-background` `text-foreground` | `#0b0f15`, `#d6dde6` |
| Secondary text | `text-muted-foreground` | `#93a1b4` |
| Sidebar, card | `bg-sidebar` `bg-card` | `#121821` |
| Table header | `bg-muted` | `#141b26` |
| Hover | `bg-accent` | `#1f2937` |
| Main action, current item, link | `bg-primary` `text-primary` | `#58a6ff` |
| Selected row, current menu item | `bg-primary-soft` | `#1c2c44` |
| Lines | `border-border` | `#232c3a` |
| Field borders | `border-input` | `#3a4658` |
| Good, needs attention, failed | `success` `warning` `destructive` | `#56d364` `#e3b341` `#ff7b72` |
| Chart series 1 to 5 | `chart-1` to `chart-5` | used by the chart components only |

Dark is the start: `<html>` has the class `dark`, and the values above are the dark ones. The switch at the top
(`ThemeSwitch`) changes to the light values under `:root`, which also get printed. The choice is a cookie of the
browser, read with `getTheme` from `src/lib/theme.ts`. A remote screen stays dark. Check both when you add a colour.

To add a colour: define it in `:root` and `.dark`, expose it in `@theme inline`,
then add a row here.

### Type

IBM Plex Sans, loaded in `src/app/layout.tsx`. IBM Plex Mono is for code, keys and IDs.

| Text | Classes |
| --- | --- |
| Page title | `Page` (20px, semibold) |
| Section title | `ContentSection` (12px, semibold) |
| Body, fields, table cells, buttons | `text-sm` (12px, the default) |
| Table header, hint, small label | `text-xs` (11px) |
| Text to read: an article, a help page | `Prose`, or `RichText` for what people wrote (16px) |

Write in sentence case: "Add user", not "Add User". The class `uppercase` makes capitals of short labels only: table headers, `Status`, heads
of panels and facts such as "HOSTS: 7". Never of sentences, titles, names or buttons.
Numbers in tables and totals use `tabular-nums`; number columns align right.

### Size and spacing

| Thing | Size |
| --- | --- |
| Table header, buttons, fields | 24px |
| Table row, menu item | 24px, 28px |
| Host or folder in the sidebar | 24px |
| Same controls on touch screens | 36 to 44px, already built into the components |
| Corners | `rounded-lg` for panels and tables, `rounded-md` for controls |

| Gap | Class |
| --- | --- |
| Title and parts of a page | `Page` does it (16px) |
| Toolbar and table | `space-y-4` |
| Heading and its content | `space-y-2` |
| Fields in a form | `space-y-4` |
| Buttons next to each other | `gap-2` |

The dashboard layout sets the page padding. Pages do not add their own.

## Words

- Name things the way users do: "Email status", not "isVerified".
- A button says what happens: "Add user", "Save changes". The toast confirms it: "User added".
- Errors say what went wrong and what to do next.
- An empty table says what is missing: "No projects yet."

## Access for everyone

Checked on every page, see [usability.md](./usability.md).

- Colour never carries meaning alone. `Status` puts a word on its colour.
- Icon-only buttons have an `aria-label`.
- Every action works from the keyboard and shows the focus ring. Do not remove `focus-visible` styles.
- Text contrast is at least 4.5:1. The tokens above meet it on `bg-background` and `bg-muted`.

## Avoid

- Rows of icon cards, gradients, glows and large rounded boxes
- Shadows on anything that does not float above the page
- Centred text in the dashboard
- A page, section or form with a width of its own
- More than one coloured `Status` in a table row
- A page that is only links to other pages

## Before you finish

- [ ] No horizontal page scroll at 360px, 768px and 1280px
- [ ] Looked at next to an existing page at 1600px: same edges, no large empty space
- [ ] Only tokens, no hardcoded colours
- [ ] One filled button per view
- [ ] Empty, loading and error states exist
- [ ] Works with the keyboard alone
- [ ] `npm run lint`, `npm run typecheck` and the tests pass
