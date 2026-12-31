import { requireBuddyAvailability } from "./availability";
import { blockBuddySharing, readScopedSharing, requireBuddySession, runBuddyOperation, saveBuddySharing } from "./credentials";
import { buddyConsentState, withdrawConsent } from "./preferences";
import { withSessionGeneration } from "@/utils/session";
import {
  BuddyError, type BuddyConnection, type BuddyRequest, type DeviceRuntime, type InstallProgress,
} from "./types";

const model = { id: "gemma-4-e2b-q4", label: "Gemma 4 E2B" };
const identity = { clientId: "device:" + model.id, subject: "local" };

export function createDeviceProvider(owner: string, generation: number, runtime?: DeviceRuntime) {
  async function connection(): Promise<BuddyConnection> {
    requireBuddySession(generation);
    const device = await runtime?.status() ?? "unsupported";
    requireBuddySession(generation);
    if (device !== "ready") return { mode: "device", device, status: "disconnected", accounts: [], sharing: false };
    return {
      mode: "device", device, status: "connected", accounts: [], accountId: identity.clientId,
      sharing: await readScopedSharing(owner, generation, identity),
    };
  }

  async function reset() {
    blockBuddySharing(owner, generation);
    await withSessionGeneration(generation, () => withdrawConsent(owner));
    requireBuddySession(generation);
  }

  return {
    connection,
    install(signal: AbortSignal, progress: InstallProgress) {
      return runBuddyOperation(owner, generation, signal, async active => {
        if (!runtime) throw new BuddyError("device");
        await requireBuddyAvailability(generation, active);
        await reset();
        requireBuddySession(generation, active);
        await runtime.install(active, progress);
        requireBuddySession(generation, active);
        return connection();
      });
    },
    disconnect() {
      return runBuddyOperation(owner, generation, undefined, async () => {
        await reset();
        await runtime?.remove();
        return { revoked: true };
      });
    },
    setSharing(id: string, allowed: boolean) {
      return saveBuddySharing(owner, generation, id, allowed, async () =>
        !allowed || await runtime?.status() === "ready" ? identity : null);
    },
    async setModel(id: string, selected: string) {
      if (id !== identity.clientId || selected !== model.id) throw new BuddyError("model");
    },
    async models(signal: AbortSignal) {
      requireBuddySession(generation, signal);
      return [model];
    },
    reply(request: BuddyRequest) {
      return runBuddyOperation(owner, generation, request.signal, async active => {
        if (!runtime || request.accountId !== identity.clientId || request.model !== model.id
          || await runtime.status() !== "ready") throw new BuddyError("device");
        await requireBuddyAvailability(generation, active);
        const consent = buddyConsentState(owner, generation);
        const revision = consent.revision;
        const allowed = await readScopedSharing(owner, generation, identity);
        requireBuddySession(generation, active);
        if (!allowed || consent.blocked || revision !== consent.revision) throw new BuddyError("sharing_required");
        const reply = await runtime.generate({ ...request, signal: active });
        requireBuddySession(generation, active);
        return reply;
      }, true);
    },
  };
}
