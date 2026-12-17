# Deploy: Neon (database) + Vercel (website and plugin API)

## 1. Database (Neon, free)
1. Create a project at https://neon.com. Copy the **direct** connection string (not "pooled").
2. On your PC, in `web/`, create `.env` from `.env.example` and paste it as `DATABASE_URL`.
3. Create the tables and sample data (once, and again after updates that add migrations):

       npm install
       npx prisma migrate deploy
       npx prisma db seed

## 2. Website (Vercel, free Hobby plan: non-commercial use only)
1. Push the project to a GitHub repository (without `.env` and `node_modules`; `.gitignore` is included).
2. https://vercel.com > Add New > Project > import the repo.
3. **Root Directory: `web`**. Framework: Next.js (auto-detected). Build command: leave the default (`npm run build`).
4. Environment Variables (all three):
   - `DATABASE_URL` (the Neon string)
   - `NOVAVAULT_SERVER_SECRET` (32+ random characters; the plugin needs the same value)
   - `SITE_URL` (your Vercel address, e.g. `https://novavault.vercel.app`, no trailing slash)
5. Deploy. Then open `https://YOUR-SITE/api/health`. It must say `"ok":true`. If not, it tells you which item is missing.

If you add a custom domain later, update `SITE_URL` and redeploy.

## 3. Minecraft server (`plugins/NovaVault/config.yml`)
    api:
      url: "https://YOUR-SITE"          # origin only
      server-name: "main"
      secret: "<same NOVAVAULT_SERVER_SECRET>"
Restart the server. In the website's Admin page, "Connected servers" shows it after the first contact.

## 4. First admin
Register on the site, link with `/rconfirmt <code>` in-game, then on your PC in `web/`:

       npm run admin:promote -- YourMinecraftName

## Troubleshooting
| Symptom | Fix |
|---|---|
| Vercel build fails at `prisma generate` | Make sure Root Directory is `web`. |
| `No Output Directory named "public"` | Framework Preset is "Other". Set it to Next.js (Settings > Build and Deployment), or keep `web/vercel.json`. |
| `/api/health` says `database: cannot connect` | Wrong `DATABASE_URL`, or migrations not run. |
| `/api/health` says `serverSecretSet: false` | `NOVAVAULT_SERVER_SECRET` missing or shorter than 32 characters. |
| Forms say "Cross-site request blocked" | `SITE_URL` does not match the address in the browser. |
| Plugin log: `invalid signature` | Secret or server name differs between plugin and Vercel. |
| Plugin log: HTTP 404 | `api.url` contains a path, or the site is not deployed. |
| First request after idle is slow | Neon wakes from sleep: normal on the free plan. |
