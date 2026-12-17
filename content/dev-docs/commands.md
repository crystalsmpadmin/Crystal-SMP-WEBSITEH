# Commands, permissions, custom commands

All of this is in the plugin `config.yml`. After editing, run `/tokens admin reload` (commands are re-registered, no restart).

## Rename and tune commands
Section `commands:` has one block each for tokens, redeem, rconfirmt, vote, votelink, votegui: `name`, `aliases`, `permission`, `cooldown-seconds`, `enabled`.
So `/tokens` can become `/coins`, and the old name can stay as an alias.

## Sub-commands
`subcommands:` and `admin-subcommands:` map each built-in word to the word(s) players type (for example `top` becomes `leaderboard`).

## Permission nodes
`permissions:` holds every node. Admin nodes cannot be left empty (that would open them to everyone).

## Custom commands
`custom-commands:` lets you add your own commands. Each can run actions: `message:`, `console:`, `player:`, `url:`, `open: shop|vote`.
Typed words are cleaned to `[A-Za-z0-9_.,:@#-]`, and `rewards.blocked-commands` is still enforced.

## Messages
`messages:` supports `&` colours and `&#rrggbb`. Player-supplied text can never inject colours.
