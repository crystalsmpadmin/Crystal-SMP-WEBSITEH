import { describe, expect, it } from "vitest";
import { serverSecret } from "../src/lib/server-secret.ts";
import { licenseRequired } from "../src/services/license.ts";
import { verifyServerRequest } from "../src/lib/server-auth.ts";

describe("server secret name", () => {
  it("accepts the old TOKENSTORE_ name, the new name wins", () => {
    expect(serverSecret({ TOKENSTORE_SERVER_SECRET: " old-secret " } as unknown as NodeJS.ProcessEnv)).toBe("old-secret");
    expect(serverSecret({ NOVAVAULT_SERVER_SECRET: "new", TOKENSTORE_SERVER_SECRET: "old" } as unknown as NodeJS.ProcessEnv)).toBe("new");
    expect(serverSecret({} as unknown as NodeJS.ProcessEnv)).toBe("");
  });
  it("says plainly when the website has no secret at all", async () => {
    await expect(verifyServerRequest({} as never, { secret: "", method: "POST", path: "/x", headers: {}, body: "" })).rejects.toThrow(/no NOVAVAULT_SERVER_SECRET/);
  });
});

describe("license required switch", () => {
  it("is optional by default and can be switched with NOVAVAULT_LICENSE_REQUIRED", () => {
    expect(licenseRequired({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(licenseRequired({ NOVAVAULT_LICENSE_REQUIRED: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(licenseRequired({ NOVAVAULT_LICENSE_REQUIRED: "off" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});
