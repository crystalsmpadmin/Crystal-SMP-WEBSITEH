/**
 * The shared secret between the plugin and the website. Vercel setups made before the rename still have the old variable name
 * TOKENSTORE_SERVER_SECRET, so that is accepted too (NOVAVAULT_SERVER_SECRET wins when both exist).
 */
export function serverSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (env.NOVAVAULT_SERVER_SECRET || env.TOKENSTORE_SERVER_SECRET || "").trim();
}
