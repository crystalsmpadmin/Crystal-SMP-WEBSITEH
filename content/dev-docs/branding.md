# Branding and handing it to others

Almost everything a new owner would want to change is in **Admin > Branding** and **Admin > Appearance**; no code edit is needed.

| Setting | Where it shows |
| --- | --- |
| Site name, logo, favicon, background, theme | header, tab, pages (Appearance) |
| Currency name (one / many) | every page that says "token(s)" |
| Server name | the `{server}` placeholder in texts |
| Description | home page and search/preview text |
| Footer text, "Powered by NovaVault" on/off | footer |
| Hidden menu items | Shop, Vote, Events, News, Profiles can each be hidden |
| Extra links | up to 6, one per line as `Label | https://address` (https only) |

## Moving to a new owner

1. Deploy the `web` folder to their Vercel project and give it their own PostgreSQL database (`DATABASE_URL`).
2. Set a new `NOVAVAULT_SERVER_SECRET` (and the same value in the plugin `config.yml`).
3. Create the first admin account, then fill in Branding.
4. In the plugin `config.yml` set `api.base-url` and the server id; rename commands in `commands:` if wanted.

Never reuse someone else's database URL or secret.

## Site settings (Admin > Site settings)

One page per topic under `/admin/site/*`: General, Home page, Menu, Page texts and Your pages. The code is `services/site-config.ts`; every page has its own server action (`saveSite*Action` in `app/actions.ts`) that checks the admin session and CSRF token, validates, writes the settings and the audit log, and refreshes the layout.

- **Storage:** four JSON values in the `settings` table (`site.general`, `site.home`, `site.menu`, `site.texts`), read with one query. Bad or missing stored data falls back to the defaults, so the site never breaks on a hand-edited row. The hidden menu entries are shared with Branding (`brand.hidden_nav`).
- **Maintenance mode** is drawn by the layout (`app/layout.tsx`): visitors get the message, admins get the site plus a red bar, `/login` stays open. The plugin API (`/api/server/*`) does not use the layout and keeps working.
- **Closed registration** is enforced in `registerUser` (`services/auth.ts`), not only on the page, so a hand-made POST is refused too.
- **Your pages** are the `site_pages` table (migration `20261214100000_site_pages`), served at `/p/<slug>` through the same small Markdown reader as the docs (never raw HTML). Visitors only get published pages; admins can preview drafts.
- **The menu** is built by the pure function `buildMenu` (tested): admin order and words, hidden entries removed, pages marked "in menu" last.
