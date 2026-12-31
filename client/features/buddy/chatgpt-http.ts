import { fetch } from "expo/fetch";
import { OPENAI_ISSUER } from "./chatgpt-oidc";
import { readJson, withTimeout } from "./http";

export const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();

async function retryTransient(request: () => ReturnType<typeof fetch>, signal: AbortSignal) {
  const first = await request().catch(() => null);
  if (signal.aborted || (first && first.status !== 429 && first.status < 500)) return first;
  await new Promise((resolve) => setTimeout(resolve, 200));
  return signal.aborted ? null : request().catch(() => null);
}

export async function revokeChatGptGrants(grants: { clientId: string; refresh: string }[]): Promise<boolean> {
  if (!grants.length) return true;
  try {
    return await withTimeout(undefined, 8_000, async (signal) => {
      const discovery = await retryTransient(
        () => fetch(`${OPENAI_ISSUER}/.well-known/openid-configuration`, { redirect: "error", signal }),
        signal,
      );
      if (!discovery?.ok) return false;
      const metadata = await readJson<{ issuer?: string; revocation_endpoint?: string }>(discovery);
      const endpoint = metadata.revocation_endpoint;
      // Only send the renewable credential to a discovery endpoint on the pinned issuer.
      if (metadata.issuer !== OPENAI_ISSUER || !endpoint?.startsWith(`${OPENAI_ISSUER}/api/accounts/oauth/`)
        || !/^[a-z-]+$/.test(endpoint.slice(`${OPENAI_ISSUER}/api/accounts/oauth/`.length))) return false;

      const results = await Promise.all(grants.map(async ({ clientId, refresh }) => {
        const result = await retryTransient(() => fetch(endpoint, {
          method: "POST", redirect: "error", signal,
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form({ client_id: clientId, token: refresh, token_type_hint: "refresh_token" }),
        }), signal);
        return result?.ok === true;
      }));
      return results.every(Boolean);
    });
  } catch {
    return false;
  }
}
