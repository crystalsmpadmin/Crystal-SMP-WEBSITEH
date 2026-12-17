import { handleServerApi } from "../../../../api/server-api.ts";
import { getPrisma } from "../../../../lib/db.ts";
import { getLicenseStatus, reasonText } from "../../../../services/license.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  // No valid license: the plugin gets a clear answer (it shows it in the console) and nothing else works.
  const lic = await getLicenseStatus(getPrisma());
  if (!lic.licensed) {
    return Response.json({ ok: false, error: { code: "LICENSE_REQUIRED", message: `NovaVault is not licensed: ${reasonText(lic.reason)}` } }, { status: 402 });
  }
  return handleServerApi(getPrisma(), req, { secret: process.env.TOKENSTORE_SERVER_SECRET ?? "" });
}
export const GET = POST; // the handler itself answers 405 for anything but POST
