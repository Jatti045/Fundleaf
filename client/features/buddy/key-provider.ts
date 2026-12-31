import * as Crypto from "expo-crypto";
import { readEncryptedCache, removeEncryptedCacheEntry, writeEncryptedCache } from "@/utils/encryptedStorage";
import { withSessionGeneration } from "@/utils/session";
import { requireBuddyAvailability } from "./availability";
import {
  blockBuddySharing, readScopedSharing, requireBuddySession, runBuddyOperation, saveBuddySharing,
} from "./credentials";
import { listKeyModels, requestKeyReply } from "./key-http";
import { buddyConsentState, readModelPreference, withdrawConsent, writeModelPreference } from "./preferences";
import { BuddyError, type BuddyConnection, type BuddyModel, type BuddyRequest, type KeyProvider } from "./types";

type Credential = { key: string; id: string };

function validKey(provider: KeyProvider, key: string) {
  if (!/^[!-~]{12,512}$/.test(key)) return false;
  // Don't send a recognizable credential to a different provider.
  if (provider === "anthropic") return key.startsWith("sk-ant-api");
  if (provider === "openai") return key.startsWith("sk-") && !key.startsWith("sk-ant-");
  return !key.startsWith("sk-");
}

export function createKeyProvider(owner: string, generation: number, mode: KeyProvider) {
  const entry = "buddy-key-v1:" + mode;
  const scope = (credential: Credential) => ({ clientId: credential.id, subject: mode });
  let catalog: { id: string; models: BuddyModel[] } | undefined;
  let lastRequestAt = 0;

  async function read() {
    requireBuddySession(generation);
    const saved = await readEncryptedCache<Credential>(owner, entry, { propagateStorageErrors: true });
    requireBuddySession(generation);
    return typeof saved?.id === "string" && saved.id.startsWith(mode + ":")
      && typeof saved.key === "string" && validKey(mode, saved.key) ? saved : null;
  }

  async function connection(): Promise<BuddyConnection> {
    const credential = await read();
    if (!credential) return { mode, status: "disconnected", accounts: [], sharing: false };
    const identity = scope(credential);
    const sharing = await readScopedSharing(owner, generation, identity);
    const preferredModel = await readModelPreference(owner, identity);
    requireBuddySession(generation);
    return { mode, status: "connected", accountId: credential.id, accounts: [], sharing, preferredModel };
  }

  async function replace(credential: Credential | null) {
    blockBuddySharing(owner, generation);
    await withSessionGeneration(generation, async () => {
      const old = await read();
      await withdrawConsent(owner);
      if (credential) await writeEncryptedCache(owner, entry, credential);
      else await removeEncryptedCacheEntry(owner, entry);
      if (old) await writeModelPreference(owner, scope(old)).catch(() => undefined);
    });
    requireBuddySession(generation);
    catalog = undefined;
  }

  function checkModel(credential: Credential | null, id: string, model: string) {
    if (credential?.id !== id || catalog?.id !== id || !catalog.models.some(item => item.id === model)) {
      throw new BuddyError("model");
    }
  }

  return {
    connection,
    saveKey(input: string, signal: AbortSignal) {
      return runBuddyOperation(owner, generation, signal, async active => {
        const key = input.trim();
        if (!validKey(mode, key)) throw new BuddyError("api_key");
        await requireBuddyAvailability(generation, active);
        const models = await listKeyModels(mode, key, active);
        requireBuddySession(generation, active);
        const id = mode + ":" + Crypto.randomUUID();
        await replace({ key, id });
        catalog = { id, models };
        return { connection: await connection(), models };
      });
    },
    disconnect() {
      return runBuddyOperation(owner, generation, undefined, async () => {
        await replace(null);
        return { revoked: true }; // Local access only. The user owns the remote key.
      });
    },
    setSharing(id: string, allowed: boolean) {
      return saveBuddySharing(owner, generation, id, allowed, async () => {
        const credential = await read();
        return credential && scope(credential);
      });
    },
    async setModel(id: string, model: string) {
      await withSessionGeneration(generation, async () => {
        const credential = await read();
        checkModel(credential, id, model);
        await writeModelPreference(owner, { clientId: id, subject: mode }, model);
      });
      requireBuddySession(generation);
    },
    models(signal: AbortSignal) {
      return runBuddyOperation(owner, generation, signal, async active => {
        const credential = await read();
        if (!credential) throw new BuddyError("api_key");
        await requireBuddyAvailability(generation, active);
        const models = await listKeyModels(mode, credential.key, active);
        requireBuddySession(generation, active);
        catalog = { id: credential.id, models };
        return models;
      });
    },
    reply(request: BuddyRequest) {
      return runBuddyOperation(owner, generation, request.signal, async active => {
        const credential = await read();
        if (!credential || credential.id !== request.accountId) throw new BuddyError("sharing_required");
        checkModel(credential, request.accountId, request.model);
        if (Date.now() - lastRequestAt < 2000) throw new BuddyError("busy");
        const consent = buddyConsentState(owner, generation);
        const revision = consent.revision;
        await requireBuddyAvailability(generation, active);
        const allowed = await readScopedSharing(owner, generation, scope(credential));
        requireBuddySession(generation, active);
        if (!allowed || consent.blocked || revision !== consent.revision) throw new BuddyError("sharing_required");
        lastRequestAt = Date.now();
        const reply = await requestKeyReply(mode, credential.key, { ...request, signal: active });
        requireBuddySession(generation, active);
        return reply;
      }, true);
    },
  };
}
