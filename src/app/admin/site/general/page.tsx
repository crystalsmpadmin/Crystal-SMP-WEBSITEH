import { getPrisma } from "../../../../lib/db.ts";
import { AdminNav } from "../../AdminNav.tsx";
import { Notice } from "../../../Notice.tsx";
import { SiteNav } from "../SiteNav.tsx";
import { adminOnly } from "../guard.ts";
import { MAINTENANCE_FALLBACK, REGISTRATION_CLOSED_FALLBACK, getSiteConfig } from "../../../../services/site-config.ts";
import { saveSiteGeneralAction } from "../../../actions.ts";

export default async function SiteGeneral({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { csrf } = await adminOnly();
  const { e, ok } = await searchParams;
  const g = (await getSiteConfig(getPrisma())).general;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="site" />
      <SiteNav current="general" />
      <Notice error={e} ok={ok} />
      <form action={saveSiteGeneralAction} className="space-y-6">
        <input type="hidden" name="_csrf" value={csrf} />
        <section className="card space-y-3">
          <h2 className="font-semibold">Maintenance mode</h2>
          <p className="text-sm text-zinc-400">While it is on, visitors and players see only your message. Admins still see the whole site (with a red bar on top), and the sign-in page stays open so you can log in. The game server keeps working: tokens, playtime and purchases from in game are not affected.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="maintenance" value="1" defaultChecked={g.maintenance} /> Maintenance mode is on</label>
          <div><label className="label" htmlFor="maintenanceMessage">Message shown to visitors (empty = &quot;{MAINTENANCE_FALLBACK}&quot;)</label>
            <textarea id="maintenanceMessage" name="maintenanceMessage" rows={3} maxLength={300} defaultValue={g.maintenanceMessage} className="input" /></div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Registration</h2>
          <p className="text-sm text-zinc-400">Closing registration stops new accounts from being made (the check is done on the server, not only on the page). People who already have an account can still sign in and link.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="registrationOpen" value="1" defaultChecked={g.registrationOpen} /> New players can register</label>
          <div><label className="label" htmlFor="registrationClosedMessage">Message when it is closed (empty = &quot;{REGISTRATION_CLOSED_FALLBACK}&quot;)</label>
            <textarea id="registrationClosedMessage" name="registrationClosedMessage" rows={2} maxLength={300} defaultValue={g.registrationClosedMessage} className="input" /></div>
        </section>
        <button className="btn">Save general settings</button>
      </form>
    </div>
  );
}
