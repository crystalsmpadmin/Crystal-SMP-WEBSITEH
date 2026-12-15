import { notFound, redirect } from "next/navigation";
import { csrfToken, currentAuth } from "../../../web/session.ts";

/** Every Site settings page: admins only (anyone else gets "not found"), plus the form token. */
export async function adminOnly() {
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "ADMIN" || auth.user.status !== "ACTIVE") notFound();
  return { csrf: await csrfToken() };
}
