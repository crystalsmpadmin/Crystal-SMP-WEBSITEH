import { notFound, redirect } from "next/navigation";
import { getPrisma } from "../../../lib/db.ts";
import { csrfToken, currentAuth } from "../../../web/session.ts";
import { K, getLicenseStatus, reasonText, licenseRequired } from "../../../services/license.ts";
import { getSetting } from "../../../services/settings.ts";
import { saveLicenseAction } from "../../actions.ts";
import { AdminNav } from "../AdminNav.tsx";
import { Notice } from "../../Notice.tsx";

export default async function AdminLicense({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  const { e, ok } = await searchParams;
  const db = getPrisma();
  const st = await getLicenseStatus(db);
  const instance = (await getSetting(db, K.instance)) ?? "";
  let checkedAt = "";
  try { checkedAt = JSON.parse((await getSetting(db, K.token)) || "{}").checkedAt ?? ""; } catch { /* none yet */ }
  const csrf = await csrfToken();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      <AdminNav current="license" />
      <Notice error={e} ok={ok} />
      <div className="card space-y-1 text-sm">
        <p className="text-base font-semibold">{st.licensed ? "✅ Licensed" : licenseRequired() ? "❌ Not licensed" : "ℹ️ No license (optional on this site)"}</p>
        {!licenseRequired() && !st.licensed && <p className="text-zinc-400">A license is optional here, so everything works without one. You can still add a key below.</p>}
        {st.licensed ? (
          <>
            <p>Licensed to: <b>{st.licensee}</b></p>
            <p>Expires: {st.expires ? st.expires.slice(0, 10) : "never"}</p>
            <p className="text-zinc-400">Last confirmed {checkedAt ? checkedAt.slice(0, 16).replace("T", " ") + " UTC" : "just now"}. The site re-checks about twice a day; if the license server is down it keeps working for up to 3 days.</p>
          </>
        ) : <p className="text-red-300">{reasonText(st.reason)}</p>}
        {instance && <p className="text-xs text-zinc-500">This website&apos;s id: {instance.slice(0, 8)}…</p>}
      </div>
      <form action={saveLicenseAction} className="card space-y-3">
        <input type="hidden" name="_csrf" value={csrf} />
        <div><label className="label" htmlFor="key">License key</label>
          <input id="key" name="key" className="input font-mono" placeholder="TSL-XXXX-XXXX-XXXX-XXXX" maxLength={40} autoComplete="off" />
          <p className="mt-1 text-xs text-zinc-500">Leave it empty and press the button to check the saved key again. You can also set the key as NOVAVAULT_LICENSE_KEY in the website&apos;s environment settings.</p></div>
        <button className="btn">Save and check</button>
      </form>
    </div>
  );
}
