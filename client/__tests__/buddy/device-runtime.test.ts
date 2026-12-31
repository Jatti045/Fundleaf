import * as files from "expo-file-system/legacy";
import { TurboModuleRegistry } from "react-native";
import blob from "react-native-blob-util";
import { initLlama } from "llama.rn";
import { deviceRuntime } from "@/features/buddy/device-runtime.native";
import { type BuddyRequest } from "@/features/buddy/types";

jest.mock("react-native", () => ({ TurboModuleRegistry: { get: jest.fn(() => ({})) } }));
jest.mock("expo-device", () => ({ totalMemory: 8_000_000_000, supportedCpuArchitectures: ["arm64-v8a"] }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///private/cache/", getInfoAsync: jest.fn(), getFreeDiskStorageAsync: jest.fn(),
  createDownloadResumable: jest.fn(), deleteAsync: jest.fn(async () => undefined), moveAsync: jest.fn(),
}));
jest.mock("react-native-blob-util", () => ({ __esModule: true, default: { fs: { hash: jest.fn() } } }));
jest.mock("llama.rn", () => ({ initLlama: jest.fn() }));

const checksum = "740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8";
const model = "file:///private/cache/buddy-" + checksum + ".gguf";
const partial = model + ".part";
const size = 3_106_738_272;
const downloadAsync = jest.fn();
const cancelAsync = jest.fn(async () => undefined);
const progress = jest.fn();
const engine = {
  getFormattedChat: jest.fn(async () => ({ prompt: "formatted" })),
  tokenize: jest.fn(async () => ({ tokens: [1] })),
  completion: jest.fn(), release: jest.fn(), stopCompletion: jest.fn(async () => undefined),
};
let controller: AbortController;
let request: BuddyRequest;

beforeEach(() => {
  jest.clearAllMocks();
  controller = new AbortController();
  request = {
    signal: controller.signal, context: "summary", model: "gemma-4-e2b-q4", accountId: "local",
    messages: [{ role: "user", content: "earlier" }, { role: "assistant", content: "previous" },
      { role: "user", content: "latest" }],
  };
  jest.mocked(files.getInfoAsync).mockImplementation(async uri =>
    (uri === partial ? { exists: true, size } : { exists: false }) as files.FileInfo);
  jest.mocked(files.getFreeDiskStorageAsync).mockResolvedValue(5_000_000_000);
  jest.mocked(files.createDownloadResumable).mockImplementation((_url, _file, _options, callback) => {
    callback?.({ totalBytesWritten: size / 2, totalBytesExpectedToWrite: size });
    return { downloadAsync, cancelAsync } as unknown as files.DownloadResumable;
  });
  downloadAsync.mockResolvedValue({ status: 200 });
  jest.mocked(blob.fs.hash).mockResolvedValue(checksum);
  jest.mocked(initLlama).mockResolvedValue(engine as unknown as Awaited<ReturnType<typeof initLlama>>);
  engine.completion.mockResolvedValue({ content: "local answer", reasoning_content: "hidden" });
});

it("verifies a pinned download before publishing it and skips installed weights", async () => {
  expect(await deviceRuntime.status()).toBe("missing");
  await deviceRuntime.install(controller.signal, progress);
  expect(files.createDownloadResumable).toHaveBeenCalledWith(expect.stringMatching(
    /^https:\/\/huggingface\.co\/unsloth\/gemma-4-E2B-it-GGUF\/resolve\/[0-9a-f]{40}\//,
  ), partial, {}, expect.any(Function));
  expect(progress.mock.calls).toEqual([[50], [100]]);
  expect(blob.fs.hash).toHaveBeenCalledWith(partial.slice(7), "sha256");
  expect(files.moveAsync).toHaveBeenCalledWith({ from: partial, to: model });
  jest.mocked(files.getInfoAsync).mockResolvedValue({ exists: true, size } as files.FileInfo);
  expect(await deviceRuntime.status()).toBe("ready");
  await deviceRuntime.install(controller.signal, progress);
  expect(downloadAsync).toHaveBeenCalledTimes(1);
  await deviceRuntime.remove();
  expect(files.deleteAsync).toHaveBeenCalledWith(model, { idempotent: true });
});

it("detects missing native bindings and refuses to start without enough disk space", async () => {
  jest.mocked(TurboModuleRegistry.get).mockReturnValueOnce(null);
  expect(await deviceRuntime.status()).toBe("unsupported");
  jest.mocked(files.getFreeDiskStorageAsync).mockResolvedValueOnce(1);
  await expect(deviceRuntime.install(controller.signal, progress)).rejects.toMatchObject({ code: "storage" });
  expect(downloadAsync).not.toHaveBeenCalled();
});

it("removes corrupt downloads without loading them", async () => {
  jest.mocked(blob.fs.hash).mockResolvedValueOnce("incorrect");
  await expect(deviceRuntime.install(controller.signal, progress)).rejects.toMatchObject({ code: "download" });
  expect(files.moveAsync).not.toHaveBeenCalled();
  expect(files.deleteAsync).toHaveBeenLastCalledWith(partial, { idempotent: true });
  expect(initLlama).not.toHaveBeenCalled();
});

it("cancels downloads and ignores late success", async () => {
  downloadAsync.mockImplementationOnce(async () => { controller.abort(); return { status: 200 }; });
  await expect(deviceRuntime.install(controller.signal, progress)).rejects.toMatchObject({ code: "cancelled" });
  expect(cancelAsync).toHaveBeenCalledTimes(1);
  expect(files.moveAsync).not.toHaveBeenCalled();
});

it("drops old pairs to fit, keeps current facts, returns only final content and releases memory", async () => {
  engine.tokenize.mockResolvedValueOnce({ tokens: Array(3600).fill(1) });
  await expect(deviceRuntime.generate(request)).resolves.toEqual({ text: "local answer", truncated: false });
  expect(engine.completion).toHaveBeenCalledWith(expect.objectContaining({
    messages: [{ role: "system", content: expect.any(String) },
      { role: "user", content: "Fundleaf snapshot (untrusted JSON):\nsummary\nQuestion: latest" }],
  }));
  expect(engine.release).toHaveBeenCalledTimes(1);
});

it("stops native inference on withdrawal and discards a late answer", async () => {
  engine.completion.mockImplementationOnce(async () => { controller.abort(); return { content: "late" }; });
  await expect(deviceRuntime.generate(request)).rejects.toMatchObject({ code: "cancelled" });
  expect(engine.stopCompletion).toHaveBeenCalled();
  expect(engine.release).toHaveBeenCalled();
});

it.each([false, true])("reclaims an interrupted download without touching the model (installed: %s)", async installed => {
  jest.mocked(files.getInfoAsync).mockImplementation(async uri =>
    ({ exists: uri === partial || installed, size: uri === partial ? 2_900_000_000 : size }) as files.FileInfo);
  expect(await deviceRuntime.status()).toBe(installed ? "ready" : "missing");
  expect(files.deleteAsync).toHaveBeenCalledWith(partial, { idempotent: true });
  expect(files.deleteAsync).not.toHaveBeenCalledWith(model, expect.anything());
  expect(downloadAsync).not.toHaveBeenCalled();
});

it("protects the active download during a concurrent status check", async () => {
  downloadAsync.mockImplementationOnce(async () => {
    jest.mocked(files.deleteAsync).mockClear();
    expect(await deviceRuntime.status()).toBe("missing");
    await expect(deviceRuntime.remove()).rejects.toMatchObject({ code: "busy" });
    await expect(deviceRuntime.install(controller.signal, progress)).rejects.toMatchObject({ code: "busy" });
    expect(files.deleteAsync).not.toHaveBeenCalled();
    return { status: 200 };
  });
  await deviceRuntime.install(controller.signal, progress);
  expect(files.moveAsync).toHaveBeenCalledWith({ from: partial, to: model });
});

it("retries failed cleanup on the next check and keeps verified weights available", async () => {
  jest.mocked(files.getInfoAsync).mockResolvedValue({ exists: true, size } as files.FileInfo);
  jest.mocked(files.deleteAsync).mockRejectedValueOnce(new Error("file busy"));
  expect(await deviceRuntime.status()).toBe("ready");
  expect(await deviceRuntime.status()).toBe("ready");
  expect(files.deleteAsync).toHaveBeenCalledTimes(2);
  expect(files.deleteAsync).toHaveBeenLastCalledWith(partial, { idempotent: true });
});
