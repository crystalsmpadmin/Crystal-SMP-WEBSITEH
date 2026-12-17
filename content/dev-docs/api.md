# Plugin API (`POST /api/server/<route>`)

JSON in, JSON out. Only the plugin calls this; browsers cannot (no cookies are read, and every request must be signed).

## Signing

Headers: `X-TS-Server`, `X-TS-Timestamp` (ms since epoch), `X-TS-Nonce` (random, single use), `X-TS-Signature`.

    signature = hex( HMAC-SHA256( secret, SERVER "\n" METHOD "\n" PATH "\n" TS_MS "\n" NONCE "\n" hex(SHA256(BODY)) ) )

PATH is the request path (e.g. `/api/server/join`). Timestamp must be within 60 s. A nonce is accepted once.
Body limit 256 KB; 1200 requests/min per server.

## Responses

    { "ok": true,  "data": {...}, "requestId": "..." }
    { "ok": false, "error": { "code": "...", "message": "...", "fields"?: {...}, "retryAfterSeconds"?: n } }

The plugin keeps work for retry on network errors, 401, 429 and 5xx, and drops it on other 4xx.

## Routes (the full, always-current list with every field is on the "Plugin API reference" page)

| Route | Body | Purpose |
|---|---|---|
| `hello` | pluginVersion, serverVersion, onlineMode | heartbeat; returns secondsPerToken |
| `events` | mcUuid | active/upcoming events with the player's event-token balance |
| `eventsync` | mcUuids (up to 500), topSize (0-25) | running/upcoming events with their top holders, plus each given player's event-token balances |
| `redeem` | mcUuid, code | redeem a voucher once; returns tokens, balance, tokenName |
| `event` | action (create/update/enable/disable/delete/list/voucher/give), slug, ... | admin event management |
| `join` | mcUuid, username | register/refresh a player; returns balance, linked, playtime |
| `playtime` | block id, mcUuid, period, seconds | award tokens for a playtime block (idempotent) |
| `balance` | mcUuid **or** username | balance and playtime |
| `top` | limit (1-50) | leaderboard |
| `history` | mcUuid, limit | last transactions |
| `confirm` | mcUuid, username, onlineMode, code | `/rconfirmt`: link or reset confirmation |
| `shop` | {} | catalog (never contains commands) |
| `purchase` | mcUuid, productId, idempotencyKey | buy; price is read from the database, never from the request |
| `rewards/claim` | onlineUuids, limit | lease rewards for players who are online |
| `rewards/ack` | rewardId, outcome (DELIVERED/FAILED/UNCERTAIN/RELEASED), ... | report the delivery result |
| `vote` | username, serviceName, idempotencyKey | a vote from a list site (via Votifier); pays tokens once per site per cooldown |
| `vote/info` | {} | reward amount, cooldown and vote links for `/vote` |
| `rank` | action (create/update/delete/setcmd/list/give/remove/info), name, displayName, priority, animated, lpGroup, kind, commands, username, actorName | ranks; give/remove return the grant/revoke commands (with `{player}`/`{uuid}` filled in) for the plugin to run |
| `lb` | action (hide/unhide/ban/unban), username, actorName | leaderboard moderation for one player |
| `webrank` | action (give/remove/list), username, rank, actorName | give or take a website rank (the badge on profiles); `admin` = website admin |
| `license` | action (status/check/set), key, actorName | show / re-check / set the website license key; the only route that works while unlicensed |
| `webadmin` | action (add/remove/list), username, actorName | make a linked player a website admin, or remove them |
| `admin` | action give/take/set, target, amount, idempotencyKey, actorName | in-game admin token change (audited) |

Routes with a slash (`rewards/claim`, `vote/info`) need the catch-all folder name `[...route]`; a plain `[route]` folder would return 404 for them.

In the Next.js app the whole thing is one file, `app/api/server/[...route]/route.ts`:

    export const POST = (req: Request) =>
      handleServerApi(getPrisma(), req, { secret: process.env.NOVAVAULT_SERVER_SECRET! });


### `balances`
Body `{"limit": 5000}` (1 to 10000). Answers `{"rows":[{"u":"<uuid>","b":<tokens>,"e":{"<event id>":<event tokens>}}]}`, richest first. Used by the plugin so placeholders can answer for offline players (AJLeaderboards).

## Extras routes (6.3.0)

- `POST /api/server/daily` `{mcUuid}` -> `{claimed, reward, streak, balance, nextInSeconds}`. Once per UTC day; needs a linked account.
- `POST /api/server/pay` `{fromUuid, toUsername, amount, idempotencyKey}` -> `{sent, received, fee, balance, toName}`. Off unless switched on in Admin > Extras.
- `POST /api/server/extras` `{}` -> the public rules and the running boost, if any.
- `playtime` answers also contain `boost` (the multiplier that was applied, 1 = none).
