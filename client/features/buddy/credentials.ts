import { readEncryptedCache, writeEncryptedCache } from "@/utils/encryptedStorage";
import { sessionGeneration, withSessionGeneration } from "@/utils/session";
import { BuddyError, type BuddyStatus } from "./types";

import {
  buddyConsentState, discardLegacyConsent, readConsent, withdrawConsent, writeConsent, type BuddyScope,
} from "./preferences";

const ENTRY = "buddy-chatgpt-registration-v1";
export type BuddyTokens = {
  access: string;
  refresh?: string;
  expiresAt: number;
  refreshAfter: number;
};

export type BuddyRegistration = {
  clientId: string;
  subject?: string;
  email?: string;
  status: BuddyStatus;
  tokens?: BuddyTokens;
  revocationUnconfirmed?: boolean;
  modelEpoch?: string;
};

export type BuddyVault = {
  accounts: BuddyRegistration[];
  selected?: string;
};

const active = new Map<string, { controller: AbortController; done: Promise<unknown> }>();
const exiting = new Map<string, Promise<boolean>>();
const operationKey = (owner: string, generation: number) => `${generation}:${owner}`;

export function requireBuddySession(generation: number, signal?: AbortSignal) {
  if (generation !== sessionGeneration() || signal?.aborted) throw new BuddyError("cancelled");
}

export async function readBuddyVault(owner: string, generation: number): Promise<BuddyVault> {
  requireBuddySession(generation);
  const saved = await readEncryptedCache<BuddyVault | BuddyRegistration>(owner, ENTRY);
  requireBuddySession(generation);
  if (!saved) return { accounts: [] };
  if (typeof saved !== "object") return { accounts: [] };
  if ("accounts" in saved) {
    return Array.isArray(saved.accounts) ? {
      ...saved, accounts: saved.accounts.filter(account => typeof account?.clientId === "string"),
    } : { accounts: [] };
  }
  return typeof saved.clientId === "string" ? { accounts: [saved], selected: saved.clientId } : { accounts: [] };
}

export function selectedBuddyAccount(vault: BuddyVault) {
  return vault.accounts.find(({ clientId }) => clientId === vault.selected);
}

export function sharingScope(account?: BuddyRegistration): BuddyScope | null {
  if (account?.status !== "connected" || !account.tokens || typeof account.subject !== "string" || !account.subject) return null;
  return { clientId: account.clientId, subject: account.subject };
}

export function blockBuddySharing(owner: string, generation: number) {
  const state = buddyConsentState(owner, generation);
  state.revision++;
  state.blocked = true;
  state.cancelReply?.();
  return state;
}

export async function readBuddySharing(owner: string, generation: number, account?: BuddyRegistration) {
  return readScopedSharing(owner, generation, sharingScope(account));
}

export async function readScopedSharing(owner: string, generation: number, scope: BuddyScope | null) {
  const state = buddyConsentState(owner, generation);
  const revision = state.revision;
  if (!scope || state.blocked) return false;
  const allowed = await readConsent(owner, scope);
  requireBuddySession(generation);
  return allowed && !state.blocked && revision === state.revision;
}

export async function saveBuddySharing(
  owner: string, generation: number, accountId: string, allowed: boolean,
  resolveScope = async () => sharingScope(selectedBuddyAccount(await readBuddyVault(owner, generation))),
) {
  requireBuddySession(generation);
  const isExiting = () => exiting.has(operationKey(owner, generation));
  if (allowed && isExiting()) throw new BuddyError("cancelled");
  const state = blockBuddySharing(owner, generation);
  const revision = state.revision;
  await withSessionGeneration(generation, async () => {
    if (state.revision !== revision) throw new BuddyError("cancelled");
    const scope = await resolveScope();
    if (!allowed) {
      if (scope && scope.clientId !== accountId) throw new BuddyError("cancelled");
      await withdrawConsent(owner);
    } else {
      if (!scope || scope.clientId !== accountId) throw new BuddyError("sharing_required");
      if (state.revision !== revision) throw new BuddyError("cancelled");
      const committed = await writeConsent(owner, scope, () => state.revision === revision && !isExiting());
      if (!committed) throw new BuddyError("cancelled");
      if (state.revision !== revision) {
        await withdrawConsent(owner);
        throw new BuddyError("cancelled");
      }
    }
    // The previous format could not distinguish a failed withdrawal from a valid opt-in.
    await discardLegacyConsent(owner).catch(() => undefined);
  });
  requireBuddySession(generation);
  if (state.revision === revision) state.blocked = false;
}

export async function saveBuddyVault(owner: string, generation: number, vault: BuddyVault) {
  await withSessionGeneration(generation, async () => {
    const previous = sharingScope(selectedBuddyAccount(await readBuddyVault(owner, generation)));
    const next = sharingScope(selectedBuddyAccount(vault));
    if (next && (next.clientId !== previous?.clientId || next.subject !== previous.subject)) {
      blockBuddySharing(owner, generation);
      await withdrawConsent(owner);
    }
    try {
      await writeEncryptedCache(owner, ENTRY, vault);
    } finally {
      // On revocation, try both writes so either can prevent reuse of the old consent.
      if (!next && (previous || vault.selected)) {
        blockBuddySharing(owner, generation);
        // An inactive registration already prevents restoration if these secondary writes fail.
        await withdrawConsent(owner).catch(() => undefined);
      }
    }
  });
  requireBuddySession(generation);
}

export async function runBuddyOperation<T>(
  owner: string,
  generation: number,
  signal: AbortSignal | undefined,
  action: (signal: AbortSignal) => Promise<T>,
  replying = false,
): Promise<T> {
  requireBuddySession(generation, signal);
  const key = operationKey(owner, generation);
  if (active.has(key) || exiting.has(key)) throw new BuddyError("busy");
  const controller = new AbortController();
  const abort = () => controller.abort();
  const consent = buddyConsentState(owner, generation);
  if (replying) consent.cancelReply = abort;
  signal?.addEventListener("abort", abort);
  const done = Promise.resolve().then(() => {
    requireBuddySession(generation, controller.signal);
    return action(controller.signal);
  });
  active.set(key, { controller, done });
  try {
    return await done;
  } finally {
    if (replying && consent.cancelReply === abort) consent.cancelReply = undefined;
    active.delete(key);
    signal?.removeEventListener("abort", abort);
  }
}

/** The caller invalidates the Fundleaf session and clears device credentials afterward. */
export function revokeBuddyForSessionEnd(owner: string, generation: number): Promise<boolean> {
  const key = operationKey(owner, generation);
  const previous = exiting.get(key);
  if (previous) return previous;
  blockBuddySharing(owner, generation);
  const revoke = Promise.resolve().then(async () => {
    const operation = active.get(key);
    operation?.controller.abort();
    await operation?.done.catch(() => undefined);
    await withSessionGeneration(generation, () => withdrawConsent(owner)).catch(() => undefined);
    const vault = await readBuddyVault(owner, generation);
    const grants = vault.accounts.flatMap(account => account.tokens?.refresh
      ? [{ clientId: account.clientId, refresh: account.tokens.refresh }]
      : []);
    const unconfirmed = vault.accounts.some(account =>
      account.revocationUnconfirmed || (account.tokens && !account.tokens.refresh));
    if (!grants.length) return !unconfirmed;
    const { revokeChatGptGrants } = await import("./chatgpt-http");
    return await revokeChatGptGrants(grants) && !unconfirmed;
  }).catch(() => false).finally(() => exiting.delete(key));
  exiting.set(key, revoke);
  return revoke;
}
