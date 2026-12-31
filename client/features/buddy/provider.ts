import { readEncryptedCache, writeEncryptedCache } from "@/utils/encryptedStorage";
import { withSessionGeneration } from "@/utils/session";
import { blockBuddySharing, requireBuddySession, runBuddyOperation } from "./credentials";
import { createDeviceProvider } from "./device-provider";
import { createKeyProvider } from "./key-provider";
import { withdrawConsent } from "./preferences";
import { BuddyError, KEY_PROVIDERS, type BuddyMode, type BuddyProvider, type DeviceRuntime } from "./types";

const MODE_ENTRY = "buddy-mode-v1";
const supported: readonly string[] = ["chatgpt", "device", ...KEY_PROVIDERS];

export function createBuddyProvider(owner: string, generation: number, chat: BuddyProvider, runtime?: DeviceRuntime): BuddyProvider {
  const device = createDeviceProvider(owner, generation, runtime);
  let mode: BuddyMode = "chatgpt";
  let keyed: ReturnType<typeof createKeyProvider> | undefined;

  function selected() {
    return mode === "device" ? device : keyed ?? chat;
  }

  async function connection() {
    requireBuddySession(generation);
    const saved = await readEncryptedCache<BuddyMode>(owner, MODE_ENTRY, { propagateStorageErrors: true });
    requireBuddySession(generation);
    const next = saved ?? "chatgpt";
    if (!supported.includes(next)) throw new BuddyError("connect");
    if (mode !== next) {
      keyed = next === "chatgpt" || next === "device" ? undefined : createKeyProvider(owner, generation, next);
      mode = next;
    }
    return { ...await selected().connection(), mode };
  }

  return {
    connection,
    switchMode(next) {
      return runBuddyOperation(owner, generation, undefined, async () => {
        if (!supported.includes(next)) throw new BuddyError("connect");
        if (mode !== next) {
          blockBuddySharing(owner, generation);
          await withSessionGeneration(generation, async () => {
            await withdrawConsent(owner);
            await writeEncryptedCache(owner, MODE_ENTRY, next);
          });
        }
        return connection();
      });
    },
    async install(signal, progress) {
      if (mode !== "device") throw new BuddyError("device");
      return device.install(signal, progress);
    },
    async saveKey(key, signal) {
      if (!keyed) throw new BuddyError("api_key");
      return keyed.saveKey(key, signal);
    },
    async connect(signal, add) {
      if (mode !== "chatgpt") throw new BuddyError("connect");
      return chat.connect(signal, add);
    },
    async selectAccount(id) {
      if (mode !== "chatgpt") throw new BuddyError("connect");
      return chat.selectAccount(id);
    },
    disconnect: () => selected().disconnect(),
    setSharing: (id, allowed) => selected().setSharing(id, allowed),
    setModel: (id, model) => selected().setModel(id, model),
    models: signal => selected().models(signal),
    reply: request => selected().reply(request),
  };
}
