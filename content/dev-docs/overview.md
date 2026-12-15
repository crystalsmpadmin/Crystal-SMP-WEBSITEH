# NovaVault developer docs

This section is hidden: it is not linked from the public site. Admins see a "Dev docs" link in the admin menu; anyone else can read it only if they know the address `/dev/docs`.

## What is in the box

- **Website** (`web/`): Next.js + Prisma + PostgreSQL. Shop, votes, events, news, profiles, admin panel.
- **Paper plugin** (`plugin/`): playtime earning, `/tokens`, `/redeem`, `/rconfirmt`, shop GUI, reward delivery.
- **Other platforms** (`platforms/`): Velocity, BungeeCord/Waterfall, Sponge, Fabric, Forge, NeoForge.

## Pages

- [Deploy the website](/dev/docs/deploy)
- [Branding and handing it to others](/dev/docs/branding)
- [Paper plugin](/dev/docs/plugin)
- [Commands and permissions](/dev/docs/commands)
- [Redeem codes](/dev/docs/codes)
- [Skins and profile pictures](/dev/docs/skins)
- [License key](/dev/docs/license)
- [Other platforms](/dev/docs/platforms)
- [Plugin API](/dev/docs/api) and [API reference](/dev/docs/api-reference)

## Rules the system keeps

- Tokens have no real-money value.
- Prices and reward commands always come from the database, never from the browser.
- Plugin requests are HMAC-signed with the server secret.
- Passwords are hashed with Argon2id; Minecraft or Microsoft passwords are never asked for.
