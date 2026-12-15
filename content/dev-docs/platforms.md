# Other platforms

Build with `platforms/build-<platform>.bat` (or `.sh`): they use Maven and set everything up automatically (details in `platforms/README.md`). Summary:

- Velocity, BungeeCord/Waterfall, Sponge, Fabric, Forge, NeoForge all reuse one tested core and one default config.
- **The platform adapters are untested** (written without the real APIs). Expect small compile fixes.
- Mods/Sponge: console and names in `mod-admins` get admin commands.
- Proxies: use their permission plugin. Reward commands run on the proxy console.
- Run NovaVault on the proxy or on the backends for the same players, not both.
