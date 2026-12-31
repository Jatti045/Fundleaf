export type BuddyMessage = { role: "user" | "assistant"; content: string; truncated?: boolean };
export type BuddyStatus = "disconnected" | "plan_required" | "ineligible" | "reconnect" | "connected";
export type BuddyAccount = { id: string; email?: string; status: BuddyStatus };
export const KEY_PROVIDERS = ["anthropic", "openai", "mistral"] as const;
export type KeyProvider = typeof KEY_PROVIDERS[number];
export type BuddyMode = "chatgpt" | "device" | KeyProvider;
export type DeviceState = "unsupported" | "missing" | "ready";
export type InstallProgress = (percent: number) => void;
export interface DeviceRuntime {
  status(): Promise<DeviceState>;
  install(signal: AbortSignal, progress: InstallProgress): Promise<void>;
  remove(): Promise<void>;
  generate(request: BuddyRequest): Promise<BuddyReply>;
}

export type BuddyConnection = {
  mode?: BuddyMode;
  device?: DeviceState;
  status: BuddyStatus;
  accountId?: string;
  email?: string;
  accounts: BuddyAccount[];
  sharing: boolean;
  preferredModel?: string;
};
export type BuddyModel = { id: string; label: string };
export type BuddyReply = { text: string; truncated: boolean };
export type BuddyRequest = {
  accountId: string;
  model: string;
  messages: BuddyMessage[];
  context: string;
  signal: AbortSignal;
  onPreview?: (text: string) => void;
};

export interface BuddyProvider {
  install?(signal: AbortSignal, progress: InstallProgress): Promise<BuddyConnection>;
  switchMode?(mode: BuddyMode): Promise<BuddyConnection>;
  saveKey?(key: string, signal: AbortSignal): Promise<{ connection: BuddyConnection; models: BuddyModel[] }>;
  connection(): Promise<BuddyConnection>;
  connect(signal: AbortSignal, addAccount?: boolean): Promise<BuddyConnection>;
  selectAccount(accountId: string): Promise<BuddyConnection>;
  disconnect(): Promise<{ revoked: boolean }>;
  setSharing(accountId: string, allowed: boolean): Promise<void>;
  setModel(accountId: string, model: string): Promise<void>;
  models(signal: AbortSignal): Promise<BuddyModel[]>;
  reply(request: BuddyRequest): Promise<BuddyReply>;
}

export const MAX_QUESTION_LENGTH = 1_000;
export const MAX_REPLY_LENGTH = 6_000;
export const MAX_MESSAGES = 7;

export class BuddyError extends Error {
  constructor(readonly code: "context_size" | "storage" | "download" | "device" | "api_key" | "cancelled" | "connect" | "authorization" | "plan" | "policy" | "limit"
    | "busy" | "temporary" | "response" | "disabled" | "model" | "models_unavailable" | "models_empty" | "sharing_required",
    readonly diagnostic?: { status: number; requestId?: string },
  ) {
    super(code);
  }
}
