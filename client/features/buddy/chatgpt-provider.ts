import * as Crypto from "expo-crypto";
import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { withSessionGeneration } from "@/utils/session";
import { Platform } from "react-native";
import {
  CALLBACK_PATH,
  CHATGPT_PLAN_SCOPE,
  INITIAL_CLIENT_ID,
  OPENAI_ISSUER,
  RESPONSES_RESOURCE,
  SCOPES,
  parseCallback,
  verifyIdentity,
  type IdentityKey,
} from "./chatgpt-oidc";
import { readBuddyResponse, responseError } from "./chatgpt-response";
import { BUDDY_INSTRUCTIONS } from "./month-context";
import { nativeBuddyAuth } from "./native-auth";
import { BuddyError, MAX_MESSAGES, type BuddyConnection, type BuddyModel, type BuddyProvider } from "./types";

import { listChatGptModels } from "./chatgpt-models";
import { buddyConsentState, readModelPreference, writeModelPreference } from "./preferences";
import { requireBuddyAvailability } from "./availability";
import { readJson, withTimeout } from "./http";
import { form, revokeChatGptGrants } from "./chatgpt-http";
import {
  blockBuddySharing, readBuddySharing, readBuddyVault, requireBuddySession, runBuddyOperation,
  saveBuddySharing, saveBuddyVault, selectedBuddyAccount, sharingScope,
  type BuddyRegistration, type BuddyTokens, type BuddyVault,
} from "./credentials";

const AUTHORIZATION = `${OPENAI_ISSUER}/api/accounts/authorize`;
const TOKEN = `${OPENAI_ISSUER}/api/accounts/oauth/token`;
const JWKS = `${OPENAI_ISSUER}/.well-known/jwks.json`;
const HOST_ID = "fundleafBuddyHostIdV1";
const CALLBACK_TTL = 5 * 60_000;
const REFRESH_SKEW = 30_000;
const MODEL_CATALOG_TTL = 5 * 60_000;
const REVOKED_REFRESH_CODES = new Set([
  "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
  "refresh_token_invalidated", "refresh_token_reused",
]);

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
  token_type?: string;
  expires_in?: number;
  earliest_refresh_at?: number;
  error?: string;
};

const planGranted = (scope?: string) => Boolean(scope?.split(/\s+/).includes(CHATGPT_PLAN_SCOPE));
const base64url = (value: string) => value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomHex = async () =>
  Array.from(await Crypto.getRandomBytesAsync(32), (byte) => byte.toString(16).padStart(2, "0")).join("");

function tokensFrom(token: TokenResponse): BuddyTokens {
  if (typeof token.access_token !== "string" || !token.access_token
    || typeof token.expires_in !== "number" || !Number.isSafeInteger(token.expires_in)
    || token.expires_in <= 0 || token.expires_in > 86_400
    || typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer") {
    throw new BuddyError("connect");
  }
  return {
    access: token.access_token,
    refresh: typeof token.refresh_token === "string" && token.refresh_token ? token.refresh_token : undefined,
    expiresAt: Date.now() + token.expires_in * 1_000,
    refreshAfter: typeof token.earliest_refresh_at === "number" ? token.earliest_refresh_at * 1_000 : 0,
  };
}

async function tokenRequest(fields: Record<string, string>, signal?: AbortSignal) {
  return withTimeout(signal, 15_000, async (timeoutSignal) => {
    const response = await fetch(TOKEN, {
      method: "POST",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ ...fields, resource: RESPONSES_RESOURCE }),
      signal: timeoutSignal,
    });
    const body = await readJson<TokenResponse>(response);
    return { ok: response.ok, status: response.status, body };
  });
}

async function hostId() {
  const existing = await SecureStore.getItemAsync(HOST_ID);
  if (existing) return existing;
  const value = `urn:uuid:${Crypto.randomUUID()}`;
  await SecureStore.setItemAsync(HOST_ID, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return value;
}

async function waitForCallback(url: string, state: string, signal: AbortSignal) {
  let closed = false;
  let browserFailed = false;
  void WebBrowser.openBrowserAsync(url).then(({ type }) => {
    closed = type === "cancel" || type === "dismiss";
    browserFailed = type !== "opened" && !closed;
  }).catch(() => { browserFailed = true; });
  const expires = Date.now() + CALLBACK_TTL;
  while (!signal.aborted && Date.now() < expires) {
    const target = nativeBuddyAuth?.takeCallback(state);
    if (target) return target;
    if (closed) throw new BuddyError("cancelled");
    if (browserFailed) throw new BuddyError("connect");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new BuddyError(signal.aborted ? "cancelled" : "connect");
}

export function createChatGptProvider(owner: string, generation: number): BuddyProvider {
  let catalog: { access: string; models: BuddyModel[]; checkedAt: number } | undefined;
  let lastRequestAt = 0;

  const read = () => readBuddyVault(owner, generation);
  const current = (signal?: AbortSignal) => requireBuddySession(generation, signal);
  const exclusive = <T>(signal: AbortSignal | undefined, action: (signal: AbortSignal) => Promise<T>, replying = false) =>
    runBuddyOperation(owner, generation, signal, action, replying);

  async function publicConnection(vault: BuddyVault): Promise<BuddyConnection> {
    const account = selectedBuddyAccount(vault);
    const scope = sharingScope(account);
    const preferredModel = scope && account
      ? await readModelPreference(owner, { ...scope, modelEpoch: account.modelEpoch }) : undefined;
    const sharing = await readBuddySharing(owner, generation, account);
    current();
    return {
      status: account?.status ?? "disconnected",
      accountId: account?.clientId,
      email: account?.email,
      accounts: vault.accounts.map(({ clientId, email, status }) => ({ id: clientId, email, status })),
      sharing,
      ...(preferredModel && { preferredModel }),
    };
  }

  async function update(vault: BuddyVault, registration: BuddyRegistration) {
    const index = vault.accounts.findIndex(({ clientId }) => clientId === registration.clientId);
    if (index === -1) vault.accounts.push(registration);
    else vault.accounts[index] = registration;
    await saveBuddyVault(owner, generation, vault);
  }

  async function markSharingUnavailable(vault: BuddyVault, registration: BuddyRegistration) {
    blockBuddySharing(owner, generation);
    // Keep the provider's authorization error even when the device couldn't save it.
    await update(vault, registration).catch(() => undefined);
  }

  async function refresh(vault: BuddyVault, registration: BuddyRegistration) {
    const refreshToken = registration.tokens?.refresh;
    if (!refreshToken) {
      await markSharingUnavailable(vault, { ...registration, status: "reconnect", tokens: undefined });
      throw new BuddyError("connect");
    }

    // Completing a rotating refresh is necessary even if the user cancels their pending turn.
    const result = await tokenRequest({
      grant_type: "refresh_token", client_id: registration.clientId, refresh_token: refreshToken,
    });
    if (!result.ok) {
      if (result.body.error && REVOKED_REFRESH_CODES.has(result.body.error)) {
        await markSharingUnavailable(vault, { ...registration, status: "reconnect", tokens: undefined });
        throw new BuddyError("connect");
      }
      throw new BuddyError("temporary");
    }

    const replacement = tokensFrom(result.body);
    replacement.refresh ??= refreshToken;
    const updated: BuddyRegistration = {
      ...registration, tokens: replacement,
      status: result.body.scope !== undefined && !planGranted(result.body.scope) ? "plan_required" : "connected",
    };
    if (updated.status === "plan_required") {
      await markSharingUnavailable(vault, updated);
      throw new BuddyError("plan");
    }
    await update(vault, updated);
    return updated;
  }

  async function readyAccount(vault: BuddyVault, signal: AbortSignal) {
    const account = selectedBuddyAccount(vault);
    if (account?.status === "ineligible" || account?.status === "plan_required") throw new BuddyError("plan");
    if (account?.status !== "connected" || !account.tokens) throw new BuddyError("connect");
    const now = Date.now();
    const tokens = account.tokens;
    if (tokens.expiresAt > now + REFRESH_SKEW || (tokens.expiresAt > now + 1_000 && tokens.refreshAfter > now)) return account;
    const refreshed = await refresh(vault, account);
    current(signal);
    return refreshed;
  }

  async function recordProviderError(vault: BuddyVault, error: unknown) {
    const account = selectedBuddyAccount(vault);
    if (!(error instanceof BuddyError) || !account || account.status === "plan_required") return;
    if (error.code === "authorization" || error.code === "plan") {
      catalog = undefined;
      await markSharingUnavailable(vault, { ...account, status: error.code === "plan" ? "ineligible" : "reconnect" });
    }
  }

  async function getCatalog(access: string, signal: AbortSignal, reload = false) {
    if (reload || catalog?.access !== access || Date.now() - catalog.checkedAt >= MODEL_CATALOG_TTL) {
      catalog = undefined;
      const models = await listChatGptModels(access, signal);
      catalog = { access, models, checkedAt: Date.now() };
    }
    return catalog.models;
  }

  async function authorize(
    vault: BuddyVault, existing: BuddyRegistration | undefined, signal: AbortSignal,
  ) {
    const auth = nativeBuddyAuth;
    if (!auth) throw new BuddyError("connect");
    const [state, nonce, verifier, host] = await Promise.all([randomHex(), randomHex(), randomHex(), hostId()]);
    const challenge = base64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }));
    current(signal);
    try {
      const port = await auth.startCallback(state);
      current(signal);
      if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new BuddyError("connect");
      const redirect = `http://127.0.0.1:${port}${CALLBACK_PATH}`;
      const fields: Record<string, string> = {
        client_id: existing?.clientId ?? INITIAL_CLIENT_ID,
        response_type: "code", redirect_uri: redirect, scope: SCOPES, resource: RESPONSES_RESOURCE,
        state, nonce, code_challenge: challenge, code_challenge_method: "S256", ext_agent_host_id: host,
      };
      if (!existing) fields.agent_name_hint = "Fundleaf";
      if (existing?.status === "plan_required") fields.prompt = "consent";
      const callback = await waitForCallback(`${AUTHORIZATION}?${form(fields)}`, state, signal);
      if (Platform.OS === "ios") void WebBrowser.dismissBrowser().catch(() => undefined);
      const { code, clientId } = parseCallback(callback, state, existing?.clientId ?? null);
      await requireBuddyAvailability(generation, signal);
      current(signal);
      // Save a new client ID for recovery if exchange fails, without replacing any active account.
      if (!existing && !vault.accounts.some(account => account.clientId === clientId)) {
        vault.selected ??= clientId;
        await update(vault, { clientId, status: "disconnected" });
      }
      const result = await tokenRequest({
        grant_type: "authorization_code", client_id: clientId, code, redirect_uri: redirect, code_verifier: verifier,
      }, signal);
      if (!result.ok || typeof result.body.id_token !== "string") throw new BuddyError("connect");
      const keys = await withTimeout(signal, 12_000, async (timeoutSignal) => {
        const response = await fetch(JWKS, { redirect: "error", signal: timeoutSignal });
        if (!response.ok) throw new BuddyError("temporary");
        return (await readJson<{ keys: IdentityKey[] }>(response)).keys;
      });
      const identity = await verifyIdentity(result.body.id_token, keys, clientId, nonce,
        (...proof) => auth.verifyRsaSha256(...proof));
      const registered = vault.accounts.find(account => account.clientId === clientId);
      if (registered?.subject && registered.subject !== identity.subject) throw new BuddyError("connect");
      const granted = planGranted(result.body.scope);
      const tokens = granted ? tokensFrom(result.body) : undefined;
      try {
        current(signal);
        vault.selected = clientId;
        await update(vault, {
          ...identity, clientId, status: granted ? "connected" : "plan_required", tokens, modelEpoch: registered?.modelEpoch,
        });
        return publicConnection(vault);
      } catch (error) {
        if (tokens?.refresh) await revokeChatGptGrants([{ clientId, refresh: tokens.refresh }]);
        throw error;
      }
    } finally {
      auth.stopCallback(state);
      if (signal.aborted && Platform.OS === "ios") void WebBrowser.dismissBrowser().catch(() => undefined);
    }
  }

  return {
    async connection() {
      return publicConnection(await read());
    },

    connect(signal, addAccount = false) {
      return exclusive(signal, async (activeSignal) => {
        await requireBuddyAvailability(generation, activeSignal);
        const vault = await read();
        const account = addAccount ? undefined : selectedBuddyAccount(vault);
        if (account?.status === "connected") return publicConnection(vault);
        if ((account?.status === "reconnect" || account?.status === "ineligible") && account.tokens?.refresh) {
          try {
            await refresh(vault, account);
            current(activeSignal);
            return publicConnection(vault);
          } catch (error) {
            await recordProviderError(vault, error);
            if (!(error instanceof BuddyError) || error.code !== "connect") throw error;
          }
        }
        return authorize(vault, addAccount ? undefined : selectedBuddyAccount(vault), activeSignal);
      });
    },

    selectAccount(accountId) {
      return exclusive(undefined, async () => {
        const vault = await read();
        if (!vault.accounts.some(({ clientId }) => clientId === accountId)) throw new BuddyError("connect");
        catalog = undefined;
        vault.selected = accountId;
        await saveBuddyVault(owner, generation, vault);
        return publicConnection(vault);
      });
    },

    disconnect() {
      return exclusive(undefined, async () => {
        blockBuddySharing(owner, generation);
        const vault = await read();
        const account = selectedBuddyAccount(vault);
        if (!account) return { revoked: true };
        const revoked = account.tokens?.refresh
          ? await revokeChatGptGrants([{ clientId: account.clientId, refresh: account.tokens.refresh }])
          : !account.tokens && !account.revocationUnconfirmed;
        await update(vault, {
          ...account, status: "disconnected", tokens: undefined,
          modelEpoch: Crypto.randomUUID(), revocationUnconfirmed: !revoked,
        });
        const scope = sharingScope(account);
        if (scope) {
          await withSessionGeneration(generation, () => writeModelPreference(owner, scope)).catch(() => undefined);
        }
        catalog = undefined;
        return { revoked };
      });
    },

    setSharing(accountId, allowed) {
      return saveBuddySharing(owner, generation, accountId, allowed);
    },

    async setModel(accountId, model) {
      await withSessionGeneration(generation, async () => {
        const account = selectedBuddyAccount(await read());
        const scope = sharingScope(account);
        if (!scope || !account || scope.clientId !== accountId || catalog?.access !== account.tokens?.access
          || !catalog?.models.some(({ id }) => id === model)) throw new BuddyError("model");
        await writeModelPreference(owner, { ...scope, modelEpoch: account.modelEpoch }, model);
      });
      current();
    },

    models(signal) {
      return exclusive(signal, async (activeSignal) => {
        await requireBuddyAvailability(generation, activeSignal);
        const vault = await read();
        const account = await readyAccount(vault, activeSignal);
        try {
          return await getCatalog(account.tokens!.access, activeSignal, true);
        } catch (error) {
          await recordProviderError(vault, error);
          throw error;
        }
      });
    },

    reply({ accountId, model, messages, context, signal, onPreview }) {
      return exclusive(signal, async (activeSignal) => {
        if (Date.now() - lastRequestAt < 2_000) throw new BuddyError("busy");
        await requireBuddyAvailability(generation, activeSignal);
        const checkedAt = Date.now();
        const vault = await read();
        const account = await readyAccount(vault, activeSignal);
        if (account.clientId !== accountId || !await readBuddySharing(owner, generation, account)) throw new BuddyError("sharing_required");
        current(activeSignal);
        const access = account.tokens!.access;
        try {
          const models = await getCatalog(access, activeSignal);
          if (!models.some(({ id }) => id === model)) throw new BuddyError("model");
          if (Date.now() - checkedAt >= 5_000) await requireBuddyAvailability(generation, activeSignal);
          const consent = buddyConsentState(owner, generation);
          const revision = consent.revision;
          if (!await readBuddySharing(owner, generation, account)) throw new BuddyError("sharing_required");
          current(activeSignal);
          // Check the same grant again at the last synchronous point before dispatch.
          if (consent.blocked || consent.revision !== revision) throw new BuddyError("sharing_required");
          lastRequestAt = Date.now();
          const reply = await withTimeout(activeSignal, 60_000, async (timeoutSignal) => {
            const response = await fetch(`${RESPONSES_RESOURCE}/responses`, {
              method: "POST", redirect: "error", signal: timeoutSignal,
              headers: {
                Authorization: `Bearer ${access}`,
                "Content-Type": "application/json",
                Accept: "text/event-stream",
              },
              body: JSON.stringify({
                model,
                instructions: BUDDY_INSTRUCTIONS,
                input: messages.slice(-MAX_MESSAGES).flatMap(({ role, content }, index, history) => index === history.length - 1
                  ? [{ role: "user", content: `Fundleaf snapshot (untrusted JSON):\n${context}` }, { role, content }]
                  : [{ role, content }]),
                store: false,
                stream: true,
              }),
            });
            if (!response.ok) {
              const data = await readJson<{ error?: { code?: string; param?: string } }>(response).catch(() => ({}));
              const error = "error" in data ? data.error : undefined;
              if (error?.code === "model_not_found" || error?.param === "model") {
                catalog = undefined;
                throw new BuddyError("model");
              }
              throw responseError(response.status, error?.code);
            }
            return readBuddyResponse(response.body, onPreview, timeoutSignal);
          });
          current(activeSignal);
          return reply;
        } catch (error) {
          await recordProviderError(vault, error);
          throw error;
        }
      }, true);
    },
  };
}
