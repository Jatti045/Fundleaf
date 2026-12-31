import { fetch } from "expo/fetch";
import { RESPONSES_RESOURCE } from "./chatgpt-oidc";
import { responseError } from "./chatgpt-response";
import { readJson, withTimeout } from "./http";
import { BuddyError, type BuddyModel } from "./types";

export async function listChatGptModels(access: string, signal: AbortSignal) {
  return withTimeout(signal, 12_000, async (timeoutSignal) => {
    const response = await fetch(`${RESPONSES_RESOURCE}/models`, {
      redirect: "error",
      headers: { Authorization: `Bearer ${access}` },
      signal: timeoutSignal,
    });
    const requestId = response.headers.get("x-request-id");
    const diagnostic = {
      status: response.status,
      requestId: requestId && /^[A-Za-z0-9_-]{1,100}$/.test(requestId) ? requestId : undefined,
    };
    if (!response.ok) {
      const body = await readJson<{ error?: { code?: string } }>(response).catch(() => null);
      const { code } = responseError(response.status, body?.error?.code);
      throw new BuddyError(code === "response" ? "models_unavailable" : code, diagnostic);
    }

    // Catalog entries can contain substantial provider metadata beyond the picker fields.
    const data = await readJson<{ models?: unknown }>(response, 2_000_000).catch(() => null);
    if (!Array.isArray(data?.models)) throw new BuddyError("models_unavailable", diagnostic);
    const result = new Map<string, BuddyModel>();
    for (const model of data.models) {
      if (model?.visibility !== "list" || typeof model.slug !== "string"
        || !/^[A-Za-z0-9._-]{1,100}$/.test(model.slug)) continue;
      const label = typeof model.display_name === "string"
        ? model.display_name.replace(/[\p{C}]/gu, "").trim().slice(0, 80)
        : "";
      result.set(model.slug, { id: model.slug, label: label || model.slug });
    }
    if (!result.size) throw new BuddyError("models_empty", diagnostic);
    return [...result.values()];
  });
}
