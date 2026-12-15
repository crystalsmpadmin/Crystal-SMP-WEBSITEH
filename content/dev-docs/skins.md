# Skins and profile pictures

Avatars come from the player's real skin. Order: skin by UUID (online-mode accounts), then SkinsRestorer data on the server (offline-mode), then a default head.

The plugin sends skin texture URLs to the site (`skins` route, retried up to 3 times). The site downloads only from Mojang's texture host, checks size and PNG format, and renders the head server-side.

**Fixed in 6.0.0 / 5.0.0:** on Node 20+ every skin download failed because the safe-address lookup returned one address instead of a list. If skins still fail, set `skins.debug: true` in the plugin config and read the console.
SkinsRestorer API names are from memory and not tested against a live server.

## SkinsRestorer on every platform

The shared core (used by Paper, Velocity, Bungee, Sponge, Fabric, Forge, NeoForge) asks SkinsRestorer first, then the login profile, retries up to 3 times 12 seconds apart, and logs each step when `skins.debug: true`. SkinsRestorer is found by name at run time, so nothing breaks if it is absent. Tested against a stand-in of its API only.
