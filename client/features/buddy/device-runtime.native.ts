import { TurboModuleRegistry } from "react-native";
import { supportedCpuArchitectures, totalMemory } from "expo-device";
import * as files from "expo-file-system/legacy";
import { BUDDY_INSTRUCTIONS } from "./month-context";
import { BuddyError, MAX_MESSAGES, MAX_REPLY_LENGTH, type BuddyRequest, type DeviceRuntime } from "./types";

const revision = "0314792d7f1f7e229411f620751375812bb9faf2";
const url = "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/" + revision + "/gemma-4-E2B-it-Q4_K_M.gguf";
const digest = "740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8";
const bytes = 3_106_738_272;
// Cache is private, excluded from backups, and may be reclaimed under storage pressure.
const path = files.cacheDirectory + "buddy-" + digest + ".gguf";
const partial = path + ".part";
const remove = (uri: string) => files.deleteAsync(uri, { idempotent: true });

function live(signal: AbortSignal) {
  if (signal.aborted) throw new BuddyError("cancelled");
}

// The model files are shared across owners, while Buddy operations are scoped to a session.
let changingFiles = false;

async function changeFiles(action: () => Promise<void>) {
  if (changingFiles) throw new BuddyError("busy");
  changingFiles = true;
  try {
    await action();
  } finally {
    changingFiles = false;
  }
}

async function status() {
  if (!files.cacheDirectory || !TurboModuleRegistry.get("RNLlama") || !totalMemory || totalMemory < 5_000_000_000
    || !supportedCpuArchitectures?.some(cpu => /arm64|aarch64|x86_64/i.test(cpu))) return "unsupported";
  // A terminated install cannot run its finally block. Never delete a live transfer.
  const orphan = await files.getInfoAsync(partial).catch(() => null);
  if (orphan?.exists && !changingFiles) {
    await changeFiles(() => remove(partial)).catch(() => undefined);
  }
  const info = await files.getInfoAsync(path);
  return info.exists && info.size === bytes ? "ready" : "missing";
}

async function generate({ messages, context, signal }: BuddyRequest) {
  const { initLlama } = await import("llama.rn");
  live(signal);
  const engine = await initLlama({
    model: path, n_ctx: 4096, n_batch: 128, n_ubatch: 128, n_gpu_layers: 0, use_mmap: true,
  }).catch(() => { throw new BuddyError("device"); });
  const stop = () => { void engine.stopCompletion().catch(() => undefined); };
  signal.addEventListener("abort", stop);
  try {
    live(signal);
    const history = messages.slice(-MAX_MESSAGES).map(({ role, content }) => ({ role, content }));
    const question = history.pop();
    if (!question || question.role !== "user") throw new BuddyError("response");
    const options = { jinja: true, enable_thinking: false, reasoning_format: "auto" as const };
    // Keep the snapshot and current question intact. Drop whole older turns first.
    const input = [
      { role: "system", content: BUDDY_INSTRUCTIONS.replace("directly preceding", "at the start of") },
      ...history,
      { role: "user", content: "Fundleaf snapshot (untrusted JSON):\n" + context + "\nQuestion: " + question.content },
    ];
    for (;;) {
      const formatted = await engine.getFormattedChat(input, undefined, options);
      const { tokens } = await engine.tokenize(formatted.prompt);
      live(signal);
      if (tokens.length <= 3500) break;
      if (input.length < 4) throw new BuddyError("context_size");
      input.splice(1, 2);
    }
    const result = await engine.completion({ messages: input, ...options, temperature: 0.2, n_predict: 512 });
    live(signal);
    if (result.interrupted || !result.content?.trim()) throw new BuddyError("response");
    return {
      text: result.content.slice(0, MAX_REPLY_LENGTH).replace(/[\uD800-\uDBFF]$/, "").trim(),
      truncated: Boolean(result.stopped_limit || result.context_full || result.content.length > MAX_REPLY_LENGTH),
    };
  } finally {
    signal.removeEventListener("abort", stop);
    await engine.release();
  }
}

export const deviceRuntime: DeviceRuntime = {
  status,
  install: (signal, progress) => changeFiles(async () => {
    const current = await status();
    if (current === "unsupported") throw new BuddyError("device");
    if (current === "ready") return;
    await remove(partial);
    if (await files.getFreeDiskStorageAsync() < bytes + 500_000_000) throw new BuddyError("storage");
    const { default: blob } = await import("react-native-blob-util");
    live(signal);
    const download = files.createDownloadResumable(url, partial, {}, ({ totalBytesWritten }) => {
      if (!signal.aborted) progress(Math.min(99, Math.floor(totalBytesWritten * 100 / bytes)));
    });
    const cancel = () => { void download.cancelAsync().catch(() => undefined); };
    signal.addEventListener("abort", cancel);
    try {
      const result = await download.downloadAsync();
      live(signal);
      const info = await files.getInfoAsync(partial);
      if (result?.status !== 200 || !info.exists || info.size !== bytes) throw new BuddyError("download");
      progress(100);
      const hash = await blob.fs.hash(decodeURI(partial.replace(/^file:\/\//, "")), "sha256");
      live(signal);
      if (hash.toLowerCase() !== digest) throw new BuddyError("download");
      await files.moveAsync({ from: partial, to: path });
    } catch {
      throw new BuddyError(signal.aborted ? "cancelled" : "download");
    } finally {
      signal.removeEventListener("abort", cancel);
      await remove(partial).catch(() => undefined);
    }
  }),
  remove: () => changeFiles(async () => {
    await remove(path);
    await remove(partial);
  }),
  generate,
};
