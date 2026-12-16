# NovaVault plugin: build, install, configure

Target: Paper 26.3, Java 25.

## 1. Build the jar (pick one)

**Maven**

    cd plugin
    mvn package              # -> target/NovaVault-6.23.0.jar

**Gradle** (needs JDK 25; Gradle 9+)

    cd plugin
    gradle build             # -> build/libs/NovaVault-6.23.0.jar

Both fetch `paper-api` (any 26.3 build) from `https://repo.papermc.io/repository/maven-public/`.
To pin a build, change `paper.api.version` in `pom.xml` or `paperApiVersion` in `gradle.properties`
(for example `26.3.build.143-beta`). PlaceholderAPI is a compile-only dependency and optional at runtime.

> The Paper layer (`com.novavault.plugin`) could not be compiled against the real Paper API where this
> project was written. If the build reports an error, send the first error lines and it will be fixed.
> The core (`com.novavault.core`) has 56 tests: `plugin/run-core-tests.sh` (or `.bat`), JDK 21+ only.

## 2. Install (Pterodactyl)

1. Upload the jar to `plugins/`, start the server once, stop it.
2. Edit `plugins/NovaVault/config.yml`:
   - `api.url`: your website origin only, e.g. `https://store.example.com` (no `/api`, no path).
   - `api.secret`: the website's `NOVAVAULT_SERVER_SECRET` (32+ characters, generate with `openssl rand -hex 32`).
   - `api.server-name`: any short name; it is registered on the website at first contact.
3. Start the server. The console must say `NovaVault enabled`. If the config is wrong, the plugin refuses to
   start and lists exactly what to fix.
4. The server must be able to make outbound HTTPS requests to the website. The website never connects to the server.

## 3. Commands and permissions

| Command | Permission | Default |
|---|---|---|
| `/tokens`, `/tokens top`, `/tokens history`, `/rconfirmt <code>` | `novavault.use` | everyone |
| `/tokens events` | `novavault.use` | everyone |
| `/redeem <code>` (and right-clicking a voucher paper) | `novavault.redeem` | everyone |
| `/tokens admin event create <id> <start> <end> [token name]`, `list`, `enable|disable|delete <id>`, `voucher <id> <count> <tokens>`, `give <id> <player> <amount>`, `item <id> <player> [tokens]` | `novavault.admin.event` | op |
| `/tokens shop` | `novavault.shop` | everyone |
| `/vote` (= `/vote link`), `/votelink` | `novavault.vote` | everyone |
| `/votegui` (= `/vote gui`) | `novavault.vote` | everyone |
| `/tokens admin balance <player>`, `reload` | `novavault.admin` | op |
| `/tokens admin give <player> <amount>` | `novavault.admin.give` | op |
| `/tokens admin take <player> <amount>` | `novavault.admin.take` | op |
| `/tokens admin set <player> <amount>` | `novavault.admin.set` | op |
| `/tokens admin lb hide\|unhide\|ban\|unban <player>` | `novavault.admin.leaderboard` | op |
| `/tokens admin test` | `novavault.admin` | op |
| `/tokens admin addadmin <player>`, `removeadmin <player>`, `admins` | `novavault.admin.manage` | op |
| `/tokens admin license [status\|check\|set <key>]` | `novavault.admin.manage` | op |
| `/tokens admin webrank give <player> <rank>`, `remove <player> <rank>`, `list` | `novavault.admin.manage` | op |
| `/tokens admin rank create <id> [display name]`, `update`, `delete <id>`, `list` | `novavault.admin.rank` | op |
| `/tokens admin rank lp <id> <group\|none>`, `animate <id> on\|off`, `priority <id> <n>` | `novavault.admin.rank` | op |
| `/tokens admin rank setcmd <id> grant\|revoke <command>` (use `none` to clear) | `novavault.admin.rank` | op |
| `/tokens admin rank give <id> <player>`, `remove <id> <player>`, `info <player>` | `novavault.admin.rank` | op |

**Website ranks (badges on profiles):** `/tokens admin webrank give 5player5 staff` gives the website rank `staff`; `remove` takes it away; `list` shows them all. `admin` is built in and means *website admin* (the same as `addadmin`). Make more (helper, builder, ...) on **Admin > Web ranks**. These are not the server ranks (`/tokens admin rank ...`). The player needs a linked website account.

**Website admins by command:** `/tokens admin addadmin Steve` makes Steve an admin on the website. Steve must already have registered
on the website and linked with `/rconfirmt`. The last admin can't be removed.

**Ranks:** a rank is a name plus a *grant* command and a *revoke* command that the server runs as console, for example
`/tokens admin rank setcmd vip grant lp user {player} parent add vip`. `{player}` and `{uuid}` are filled in. Giving a rank someone
already has does nothing (the command is not run twice). Commands on the website's forbidden list (op, stop, ban-ip, ...) are refused when
you save them, and the server's `rewards.blocked-commands` list is checked again before running.

**Chat text (MiniMessage):** every message in `config.yml` accepts MiniMessage (`<gold>`, `<bold>`, `<gradient:#ff0000:#0000ff>`, `<rainbow>`)
and the old `&6` / `&#ff8800` codes. Only colours and styles are allowed. Click and hover tags are ignored, and player or website text
is escaped, so nobody can sneak in a clickable command.

Every admin change is written to the website's audit log with the in-game actor's name.

## 4. How it behaves

- Never blocks the server thread: all web calls run on background threads; only reward commands run on the main thread.
- Playtime is measured per player, AFK time is excluded (decided by the plugin's idle timer, another plugin's placeholder, or both: `earning.afk.mode`), and each block is sent with a unique id, so a retry can never
  award twice. Blocks wait in `plugins/NovaVault/outbox.jsonl` while the website is unreachable.
- Purchased rewards are delivered once. A journal (`reward-journal.jsonl`) records "starting" before commands run and
  "done" afterwards. If the server dies in between, the reward is reported to an admin as needing review and is
  never re-run automatically.
- Offline players get their reward when they next join.
- Commands whose first word is in `rewards.blocked-commands` are never executed.
- PlaceholderAPI: `%novavault_balance%`, `%novavault_playtime%`, `%novavault_rank%` (cache only, never a web call).

## Voting (earn tokens for voting on server lists)
1. Install **NuVotifier** on the server (https://github.com/NuVotifier/NuVotifier) and add your server to the vote lists you want. Each list asks for your Votifier public key or token and port; that is a NuVotifier setting, not a NovaVault one.
2. On the website: **Admin > Voting**. Set the tokens per vote, the hours between rewards per site, and the sites, one per line as `name | https://vote-link`. The name must match the service name the list sends (NuVotifier prints it in the console when a vote arrives).
3. Players type `/vote` to get clickable links. When a list confirms a vote, NuVotifier tells NovaVault, which sends it to the website; the player gets tokens even if offline (they are added to their balance, they just don't see the chat message).
4. A vote is paid once. If the same vote is delivered twice, or the website is down and the plugin retries, the tokens are still paid only once. A second vote on the same site inside the cooldown gets no tokens.
5. Votes for a name that has never joined this server are refused (there is no account to credit) and are logged.

## 5. Troubleshooting

| Console message | Meaning |
|---|---|
| `api.secret is not set` | Paste the website secret into config.yml. |
| `invalid signature` in the website log | Secret differs, or `api.server-name` has different capitalisation. |
| `timestamp outside allowed window` | The server clock is more than 60 s off. Fix the machine's time. |
| `/rconfirmt`: "not in online-mode" | Premium accounts can only be confirmed on an online-mode server. |

## Placeholders (PlaceholderAPI)

`%novavault_balance%`, `%novavault_tokens%` (same number; use this one for AJLeaderboards, which rejects names with "top"), `%novavault_balance_formatted%`, `%novavault_playtime%`, `%novavault_rank%`, `%novavault_rank_colored%`, and the top list `%novavault_top_<1-25>_name%` / `%novavault_top_<1-25>_balance%` (`_value` is the same as `_balance`, `_skin` is the player's skin texture value for head/skin plugins, empty if unknown). Put a period after the number for a period top: `%novavault_top_<1-25>_<minutely|hourly|daily|weekly|monthly|yearly|alltime>_<name|balance|skin>%` (periods show what was earned since the period started, UTC; alltime is the current balance). The top list is fetched from the `top` API route in the background (`placeholders.top-refresh-seconds`, default 60) and read from memory. An unknown offline player answers an empty string for `balance`, so leaderboard plugins do not record a fake 0.

Event placeholders: `%novavault_event_<id>_balance%` (also `%novavault_event_<id>_top%`, the same number), `_tokenname`, `_name`, `_active`, `_timeleft`, and `_top_<1-25>_name` / `_top_<1-25>_balance`. Data comes from the `eventsync` API route (one call for all online players), every `placeholders.event-refresh-seconds`.


## Floating leaderboards
`/tokens admin holo create <name> [tokens|event-id] [places]`, `remove <name>`, `move <name>`, `list`. Permission `novavault.admin.hologram`. Text entities tagged `novavault_holo:<name>`; definitions in `plugins/NovaVault/holograms.tsv`; look in `hologram:` of config.yml.

## Extras and the lite build

`/daily` and `/tokens pay` live in the package `com.novavault.extras` (class `ExtrasImpl`), behind the interface `com.novavault.core.Extras`. `ExtrasLoader.load()` finds the class by name and returns `null` when it is missing, and every caller treats `null` as "not in this build". The Maven profile `lite` (`mvn clean package -Plite`, or `build-plugin-lite.bat/.sh`) excludes that package from compiling and from the jar. Plugin API routes: `daily` ({mcUuid}), `pay` ({fromUuid, toUsername, amount, idempotencyKey}) and `extras` (current rules and active boost). All amounts and limits are decided by the website.

## AFK zones

`earning.afk-zone.*` in the plugin config. The core `PlaytimeTracker` knows a per-player `inZone` flag and a zone percent: time in a zone counts as `percent`% eligible and the rest is reported as AFK seconds, so the website's checks (eligible + AFK never exceed the period) hold unchanged and the website needs no change. Built-in zones are `core/AfkZones` (boxes in `afkzones.tsv`); the Paper class `AfkZoneManager` checks players every 5 seconds, built-in boxes and/or a PlaceholderAPI placeholder.

## Settings come from RealtotimAPI

The Paper plugin keeps only `api:` (url, server-name, secret) in its own `config.yml`. Everything else is read from the `novavault:` section of RealtotimAPI's config through `RealtotimApiLink` (reflection on `dev.realtotim.api.RealtotimAPI.novavaultSettings()`), flattened by `ConfigOverlay` and laid over the in-memory config. The `api` key is never accepted from RealtotimAPI. Missing, too-old or empty answers stop the plugin with a plain-English reason. The proxy and mod versions still use `platforms/config.yml`.

## Guard rules file

`plugin/src/main/resources/realtotim-guard.properties` (read by `GuardSettings`) sets the RealtotimAPI name/class, the accepted version range, required methods and optional approved jar hashes. It is a resource inside the jar and is never saved to the plugin's data folder, so it does not appear for server owners.

## Animated menus (experimental)

`experimental.animated-menus.*` in the `novavault:` section of RealtotimAPI's config. **Off by default.** The maths lives in `core/MenuAnimation` (settings, `revealSteps(size, effect)`, `paneAt(frame, slot)`, `balanceMaterial(frame)`), tested without a server. The Paper class `MenuAnimator` applies it: it fills a window with panes, reveals the real content step by step with a repeating Bukkit task, then runs an idle task that recolours only slots that held a glass pane when the window was built. The task ends when the player no longer has that exact window (holder identity) open, goes offline, or `stop-after-seconds` passes. `ShopGui` and `VoteGui` ignore clicks while `Run.revealing()` is true. The confirm window never uses it. An exception in the animator falls back to a plain `openInventory`.

## Shop packs (JSON)
**Admin > Shop > Shop pack** exports the whole shop (categories and items) as JSON, lets you edit it, and imports it on another site. Format: `{"format":"novavault-shop","version":1,"categories":[{"name","description","iconMaterial","sortOrder","enabled","items":[{"name","description","price","type","iconMaterial","lore":[],"commands":[],"stockLimit","perPlayerLimit","sortOrder","enabled","rankName","eventSlug"}]}]}`. Tick **Check only** to see what an import would do without changing anything. Same-name categories are reused and same-name items are skipped, so importing twice is safe. Items that run server commands always arrive switched **off**; read the commands and switch them on yourself. Pictures are not part of a pack.
