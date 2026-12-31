import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetch } from "expo/fetch";
import { clearEncryptedCache } from "@/utils/encryptedStorage";
import { sessionGeneration } from "@/utils/session";
import { requireBuddyAvailability } from "@/features/buddy/availability";
import { createBuddyProvider } from "@/features/buddy/provider";
import { BuddyError, type BuddyProvider, type BuddyRequest, type KeyProvider } from "@/features/buddy/types";

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.mock("@/features/buddy/availability", () => ({ requireBuddyAvailability: jest.fn() }));
jest.mock("@/utils/session", () => ({
  sessionGeneration: jest.fn(() => 1),
  withSessionGeneration: (_generation: number, action: () => Promise<void>) => action(),
}));

const http = jest.mocked(fetch);
const check = jest.mocked(requireBuddyAvailability);
const signal = new AbortController().signal;
const chat: jest.Mocked<BuddyProvider> = {
  connection: jest.fn(), connect: jest.fn(), selectAccount: jest.fn(), disconnect: jest.fn(),
  models: jest.fn(), reply: jest.fn(), setSharing: jest.fn(), setModel: jest.fn(),
};
const create = (owner = "one") => createBuddyProvider(owner, 1, chat);
let buddy: BuddyProvider;
const key = "sk-ant-api-synthetic";
const claude = { data: [{ id: "claude-test", display_name: "Claude Test" }] };
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status }) as Awaited<ReturnType<typeof fetch>>;
const turn = (accountId: string, model = "claude-test"): BuddyRequest => ({
  accountId, model, messages: [{ role: "user", content: "What changed?" }], context: "monthly facts", signal,
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(sessionGeneration).mockReturnValue(1);
  await clearEncryptedCache();
  chat.connection.mockResolvedValue({ status: "disconnected", accounts: [], sharing: false });
  buddy = create();
});

async function setup() {
  await buddy.switchMode!("anthropic");
  http.mockResolvedValueOnce(response(claude));
  const saved = await buddy.saveKey!(key, signal);
  const id = saved.connection.accountId!;
  await buddy.setSharing(id, true);
  return id;
}

it.each([
  ["anthropic", key, "api.anthropic.com", "claude-test"],
  ["openai", "sk-proj-synthetic", "api.openai.com", "gpt-5-mini"],
  ["mistral", "synthetic-mistral", "api.mistral.ai", "mistral-small-latest"],
] as const)("routes only to %s, encrypts the key and projects permitted messages", async (mode, secret, host, model) => {
  await buddy.switchMode!(mode);
  const item = { id: model, capabilities: { completion_chat: true } };
  http.mockResolvedValueOnce(response({ data: [null, {}, item, item, { id: "embedding" }, { id: "gpt-4o-audio-preview" }] }));
  const saved = await buddy.saveKey!(" " + secret + " ", signal);
  const id = saved.connection.accountId!;
  expect(saved.models).toEqual([{ id: model, label: model }]);
  expect(saved.connection.sharing).toBe(false);
  expect(JSON.stringify(saved)).not.toContain(secret);
  expect(JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()))).not.toContain(secret);
  await expect(buddy.reply(turn(id, model))).rejects.toMatchObject({ code: "sharing_required" });
  expect(http).toHaveBeenCalledTimes(1);
  await buddy.setSharing(id, true);
  await buddy.setModel(id, model);
  await expect(create().connection()).resolves.toMatchObject({ mode, accountId: id, preferredModel: model, sharing: true });
  const anthropic = mode === "anthropic";
  http.mockResolvedValueOnce(response(anthropic
    ? { content: [{ type: "thinking", text: "ignored" }, { type: "text", text: "Answer" }], stop_reason: "end_turn" }
    : { choices: [{ message: { content: "Answer" }, finish_reason: "stop" }] }));
  await expect(buddy.reply(turn(id, model))).resolves.toEqual({ text: "Answer", truncated: false });
  const headers = anthropic ? { "x-api-key": secret, "anthropic-version": "2023-06-01" } : { Authorization: "Bearer " + secret };
  const origin = "https://" + host + "/v1/";
  expect(http).toHaveBeenNthCalledWith(1, origin + "models", expect.objectContaining({ headers, redirect: "error" }));
  expect(http).toHaveBeenNthCalledWith(2, origin + (anthropic ? "messages" : "chat/completions"),
    expect.objectContaining({ method: "POST", headers: expect.objectContaining(headers), redirect: "error" }));
  const body = JSON.parse(String(http.mock.calls[1][1]?.body));
  expect(body.model).toBe(model);
  expect(body.messages.slice(-2)).toEqual([
    { role: "user", content: "Fundleaf snapshot (untrusted JSON):\nmonthly facts" },
    { role: "user", content: "What changed?" },
  ]);
  expect(JSON.stringify(body)).not.toContain(secret);
  expect(JSON.stringify(body)).not.toContain(id);
  expect(chat.reply).not.toHaveBeenCalled();
});

it("defaults to ChatGPT, isolates owners, resets consent across providers and forgets removed keys", async () => {
  await expect(buddy.connection()).resolves.toMatchObject({ mode: "chatgpt" });
  const id = await setup();
  await buddy.setModel(id, "claude-test");
  await expect(create("other").connection()).resolves.toMatchObject({ mode: "chatgpt", sharing: false });
  await expect(buddy.switchMode!("openai")).resolves.toMatchObject({ status: "disconnected", sharing: false });
  await expect(buddy.switchMode!("anthropic")).resolves.toMatchObject({ accountId: id, preferredModel: "claude-test", sharing: false });
  await buddy.disconnect();
  await expect(create().connection()).resolves.toMatchObject({ status: "disconnected", sharing: false });
  await expect(buddy.setSharing(id, true)).rejects.toMatchObject({ code: "sharing_required" });
  expect(chat.disconnect).not.toHaveBeenCalled();
});

it.each([
  ["anthropic", "sk-proj-wrong-key"], ["openai", key], ["mistral", key],
  ["anthropic", "sk-ant-oat01-token"], ["openai", "sk-proj-bad\nvalue"], ["mistral", "   "],
] as [KeyProvider, string][])("rejects malformed or mismatched %s credentials before network access", async (mode, secret) => {
  await buddy.switchMode!(mode);
  await expect(buddy.saveKey!(secret, signal)).rejects.toMatchObject({ code: "api_key" });
  expect(http).not.toHaveBeenCalled();
});

it.each([[401, "api_key"], [403, "api_key"], [429, "limit"], [503, "models_unavailable"]] as const)(
  "sanitizes catalog failure %i without saving a key", async (status, code) => {
    await buddy.switchMode!("anthropic");
    http.mockResolvedValueOnce(response({ message: key }, status));
    await expect(buddy.saveKey!(key, signal)).rejects.toMatchObject({ code, message: code });
    expect((await buddy.connection()).status).toBe("disconnected");
  });

it("does not replace a working credential on invalid catalogs and resets grants on rotation", async () => {
  const id = await setup();
  http.mockResolvedValueOnce(response({ data: [] }));
  await expect(buddy.saveKey!(key, signal)).rejects.toMatchObject({ code: "models_empty" });
  await expect(buddy.connection()).resolves.toMatchObject({ accountId: id, sharing: true });
  http.mockResolvedValueOnce(response(claude));
  const next = await buddy.saveKey!(key + "-rotated", signal);
  expect(next.connection.sharing).toBe(false);
  expect(next.connection.accountId).not.toBe(id);
  await expect(buddy.reply(turn(id))).rejects.toMatchObject({ code: "sharing_required" });
});

it("rejects unknown models, disabled availability and expired sessions before dispatch", async () => {
  const id = await setup();
  await expect(buddy.setModel(id, "unknown")).rejects.toMatchObject({ code: "model" });
  await expect(buddy.reply(turn(id, "unknown"))).rejects.toMatchObject({ code: "model" });
  check.mockRejectedValueOnce(new BuddyError("disabled"));
  await expect(buddy.reply(turn(id))).rejects.toMatchObject({ code: "disabled" });
  jest.mocked(sessionGeneration).mockReturnValue(2);
  await expect(buddy.reply(turn(id))).rejects.toMatchObject({ code: "cancelled" });
  expect(http).toHaveBeenCalledTimes(1);
});

it("withdrawal during availability prevents dispatch and concurrent switches are blocked", async () => {
  const id = await setup();
  let resume!: () => void;
  const checking = new Promise<void>(resolve => {
    check.mockImplementationOnce(() => new Promise<void>(done => { resume = done; resolve(); }));
  });
  const pending = buddy.reply(turn(id));
  await checking;
  await expect(buddy.switchMode!("openai")).rejects.toMatchObject({ code: "busy" });
  await buddy.setSharing(id, false);
  resume();
  await expect(pending).rejects.toMatchObject({ code: "cancelled" });
  expect(http).toHaveBeenCalledTimes(1);
});

it("omits incomplete Unicode at the display limit and marks truncated replies", async () => {
  const id = await setup();
  const text = "a".repeat(5999);
  http.mockResolvedValueOnce(response({ content: [{ type: "text", text: text + "💰" }], stop_reason: "max_tokens" }));
  await expect(buddy.reply(turn(id))).resolves.toEqual({ text, truncated: true });
});

it("rejects non-text replies without exposing response data", async () => {
  const id = await setup();
  http.mockResolvedValueOnce(response({ content: [{ type: "thinking", text: key }], stop_reason: "end_turn" }));
  await expect(buddy.reply(turn(id))).rejects.toMatchObject({ code: "response", message: "response" });
});

async function mistralReply(content: unknown, finishReason = "stop") {
  const model = "zai-glm-5-3";
  await buddy.switchMode!("mistral");
  http.mockResolvedValueOnce(response({ data: [{ id: model, capabilities: { completion_chat: true } }] }));
  const { connection } = await buddy.saveKey!("synthetic-mistral", signal);
  await buddy.setSharing(connection.accountId!, true);
  http.mockResolvedValueOnce(response({ choices: [{ finish_reason: finishReason, message: { content } }] }));
  return buddy.reply(turn(connection.accountId!, model));
}

it("keeps only final Mistral text blocks in order and preserves the token limit signal", async () => {
  await expect(mistralReply([
    { type: "thinking", thinking: [{ type: "text", text: "private reasoning" }] },
    { type: "text", text: "First." }, { type: "other", text: "ignored" },
    { type: "text", text: "Second." },
  ], "length")).resolves.toEqual({ text: "First.\nSecond.", truncated: true });
});

it("rejects Mistral replies without usable final text", async () => {
  await expect(mistralReply([null, { type: "thinking", text: "hidden" }, { type: "text", text: 1 }]))
    .rejects.toMatchObject({ code: "response", message: "response" });
});
