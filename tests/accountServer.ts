import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from "jose";
import { handleAccount, handleStore, type AccountStorage } from "../worker/account";

export const TEAM = "https://team.cloudflareaccess.test";
export const AUDIENCE = "proxymoxy-account";

export function memoryStorage(): AccountStorage {
  const saved = new Map<string, unknown>();
  return {
    get: (key) => Promise.resolve(structuredClone(saved.get(key))),
    put: async (entries) => Object.entries(entries).forEach(([key, value]) => saved.set(key, structuredClone(value))),
    delete: async (keys) => keys.filter((key) => saved.delete(key)).length,
    list: async ({ prefix }) => new Map([...saved].filter(([key]) => key.startsWith(prefix))),
  };
}

/** The real account helper with storage in memory, and a stand-in for Cloudflare Access in front of it. */
export async function accountServer() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const keySet = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "1", alg: "RS256" }] });
  const people = new Map<string, AccountStorage>();

  const sign = (claims: { email?: string }, { issuer = TEAM, audience = AUDIENCE, expires = "1h" } = {}): Promise<string> =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "1" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(privateKey);

  const handle = (request: Request, settings: Parameters<typeof handleAccount>[1] = { ACCESS_TEAM: TEAM, ACCESS_AUDIENCE: AUDIENCE }) =>
    handleAccount(
      request,
      settings,
      (email) => {
        const storage = people.get(email) ?? memoryStorage();
        people.set(email, storage);
        return { fetch: (passed) => handleStore(passed, storage) };
      },
      () => keySet,
    );

  /** What `fetch` does in the browser of someone who is logged in, or logged out when there is no email. */
  const fetchAs =
    (email: () => string | null): typeof fetch =>
    async (input, init) => {
      const who = email();
      const headers = new Headers(init?.headers);
      if (who === null) return new Response("", { status: 401 });
      headers.set("cf-access-jwt-assertion", await sign({ email: who }));
      headers.set("sec-fetch-site", "same-origin");
      const { method = "GET", body = null } = init ?? {};
      return handle(new Request(new URL(String(input), "https://proxymoxy.test"), { method, body, headers }));
    };

  return { sign, handle, fetchAs };
}
