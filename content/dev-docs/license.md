# License key

This website needs a license key from the seller. Without a valid key:

- the Minecraft plugin gets the answer `LICENSE_REQUIRED` (HTTP 402) and shows a hint in the console; **playtime is kept in the plugin's outbox and sent once the license works**, nothing is lost;
- public pages show "This site is not available right now";
- the sign-in, register, admin and dev-docs pages stay open so the owner can fix it.

## Enter the key

1. Sign in as an admin and open **Admin > License**.
2. Paste the key (`TSL-XXXX-XXXX-XXXX-XXXX`) and press **Save and check**.

Or set `NOVAVAULT_LICENSE_KEY` in the website's environment settings (Vercel: Project > Settings > Environment Variables) and redeploy.

## How it works

The site asks the seller's license server about your key and gets back an answer signed by the seller. The site checks the signature with a public key built into it, so the answer cannot be faked by editing the database. The answer is good for 72 hours; the site re-checks about twice a day. If the license server is unreachable the last good answer keeps the site running until it runs out.

A license is for a number of websites (usually 1). A website is identified by a random id stored in its own database, so moving to a new database counts as a new website: ask the seller to reset the sites of your key.

## Problems

| Message | Meaning |
| --- | --- |
| No license server set up | This build was not prepared by the seller (`license-server/setup`). |
| Key does not exist | A typo, or the key was never made. |
| Switched off / expired | The seller revoked it, or its date passed. |
| Maximum number of websites | Ask the seller to reset the sites of your key. |
| Could not be reached | The license server is down and there is no recent answer yet. |
