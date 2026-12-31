import { fetch } from "expo/fetch";
import { readJson, withTimeout } from "./http";
import { BUDDY_INSTRUCTIONS } from "./month-context";
import {
  BuddyError, MAX_MESSAGES, MAX_REPLY_LENGTH, type BuddyModel, type BuddyRequest, type KeyProvider,
} from "./types";

const origins = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com",
  mistral: "https://api.mistral.ai",
};

function headers(provider: KeyProvider, key: string): Record<string, string> {
  return provider === "anthropic"
    ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
    : { Authorization: 'Bearer ' + key };
}

function failure(status: number, catalog: boolean) {
  if (status === 401 || status === 403) return new BuddyError("api_key");
  if (status === 429) return new BuddyError("limit");
  if (status === 404 && !catalog) return new BuddyError("model");
  return new BuddyError(catalog ? "models_unavailable" : "temporary");
}

type ListedModel = { id?: unknown; display_name?: unknown; capabilities?: { completion_chat?: boolean } };

function compatible(provider: KeyProvider, model: ListedModel): model is ListedModel & { id: string } {
  if (typeof model?.id !== "string" || !/^[\w.:-]{1,100}$/.test(model.id)) return false;
  switch (provider) {
    case "anthropic": return model.id.startsWith("claude-");
    case "mistral": return model.capabilities?.completion_chat === true;
    // OpenAI's catalog includes image, audio, embedding and Responses-only models.
    case "openai": return /^gpt-(?:4o|[4-9](?:\.\d+)?)(?:-mini|-nano)?$/.test(model.id);
  }
}

export function listKeyModels(provider: KeyProvider, key: string, signal: AbortSignal) {
  return withTimeout(signal, 12_000, async active => {
    const response = await fetch(origins[provider] + "/v1/models", {
      redirect: "error", headers: headers(provider, key), signal: active,
    });
    if (!response.ok) throw failure(response.status, true);
    const result = await readJson<{ data?: ListedModel[] }>(response, 1_000_000);
    if (!Array.isArray(result?.data)) throw new BuddyError("models_unavailable");
    const models = new Map<string, BuddyModel>();
    for (const item of result.data) {
      if (!compatible(provider, item)) continue;
      const label = typeof item.display_name === "string" && /^[\w .()/-]{1,80}$/.test(item.display_name)
        ? item.display_name : item.id;
      models.set(item.id, { id: item.id, label });
    }
    if (!models.size) throw new BuddyError("models_empty");
    return [...models.values()].sort((a, b) => a.label.localeCompare(b.label));
  });
}

type Completion = {
  content?: { type: string; text?: unknown }[];
  stop_reason?: string;
  choices?: { message?: { content?: unknown }; finish_reason?: string }[];
};

function finalText(blocks: unknown) {
  if (!Array.isArray(blocks)) return undefined;
  return blocks.flatMap(block =>
    block?.type === "text" && typeof block.text === "string" ? [block.text] : []).join("\n");
}

function parseCompletion(provider: KeyProvider, result: Completion) {
  const claude = provider === "anthropic";
  const choice = result?.choices?.[0];
  const reason = claude ? result?.stop_reason : choice?.finish_reason;
  const limited = reason === (claude ? "max_tokens" : "length");
  if (!limited && reason !== (claude ? "end_turn" : "stop")) throw new BuddyError("response");
  const content = choice?.message?.content;
  const answer = claude ? finalText(result.content)
    : provider === "mistral" && Array.isArray(content) ? finalText(content) : content;
  if (typeof answer !== "string" || !answer.trim()) throw new BuddyError("response");
  return {
    text: answer.slice(0, MAX_REPLY_LENGTH).replace(/[\uD800-\uDBFF]$/, "").trim(),
    truncated: limited || answer.length > MAX_REPLY_LENGTH,
  };
}

export function requestKeyReply(provider: KeyProvider, key: string, request: BuddyRequest) {
  const { model, context, signal } = request;
  const messages = request.messages.slice(-MAX_MESSAGES).map(({ role, content }) => ({ role, content }));
  messages.splice(-1, 0, { role: "user", content: "Fundleaf snapshot (untrusted JSON):\n" + context });
  const claude = provider === "anthropic";
  const body = claude ? { model, messages, system: BUDDY_INSTRUCTIONS, max_tokens: 2048 } : {
    model, messages: [{ role: "system", content: BUDDY_INSTRUCTIONS }, ...messages],
    ...(provider === "openai" ? { max_completion_tokens: 4096, store: false } : { max_tokens: 2048 }),
  };
  return withTimeout(signal, 60_000, async active => {
    const response = await fetch(origins[provider] + (claude ? "/v1/messages" : "/v1/chat/completions"), {
      method: "POST", redirect: "error", signal: active,
      headers: { ...headers(provider, key), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw failure(response.status, false);
    return parseCompletion(provider, await readJson<Completion>(response));
  });
}
