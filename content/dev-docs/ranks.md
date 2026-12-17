# Rank automation

Giving a rank (shop purchase, `/tokens admin rank give`, or the `rank` API route) and taking it away return a list of console commands that the plugin runs for that player. The list is: the rank's own commands, then the commands of every plugin switched on in **Admin > Ranks > Rank automation**, in the order **LuckPerms, TAB, PlaceholderAPI, NovaVault**.

Settings are stored as one JSON value, `ranks.hooks`: `{ luckperms|tab|papi|ts: { enabled, grant: [...], revoke: [...] } }`, up to 10 lines per list.

## Placeholders

`{player}` and `{uuid}` are filled in by the plugin. The website fills in `{rank}` (rank id), `{display}` (display name without colour tags), `{prefix}` (the rank's TAB prefix, or the display name when none is set) and `{lpGroup}`. A line that uses a placeholder with no value for that rank is left out for that rank (for example `{lpGroup}` on a rank without a LuckPerms group). Control characters are stripped from the values. Trailing spaces cannot be kept in a console command, so a prefix cannot end with a space.

## Defaults

- LuckPerms: on, `lp user {uuid} parent add {lpGroup}` / `... remove {lpGroup}`. This is the behaviour from before the automation existed.
- TAB: off, `tab player {player} tabprefix {prefix}` / `tab player {player} tabprefix` (syntax from memory; test it).
- PlaceholderAPI and NovaVault: off and empty.

## The plugin's safety list

`rewards.blocked-commands` blocks `lp` and `luckperms`. `rewards.allow-rank-links` (default true) lets through exactly one shape: `lp|luckperms user <uuid> parent add|remove <group>` (group: letters, digits, `_ - .`, max 64). Any other lp command in a hook is refused by the plugin and the delivery reports it as blocked.

## API

`rank create` and `rank update` accept `tabPrefix` (up to 120 characters, empty clears it).
