import { BuddyError } from "./types";

export async function withTimeout<T>(
  signal: AbortSignal | undefined,
  ms: number,
  action: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (signal?.aborted) throw new BuddyError("cancelled");
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  const timeout = setTimeout(abort, ms);
  try {
    return await action(controller.signal);
  } catch (error) {
    if (signal?.aborted) throw new BuddyError("cancelled");
    if (error instanceof BuddyError) throw error;
    throw new BuddyError("temporary");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export async function readJson<T>(response: { text(): Promise<string> }, maxLength = 120_000): Promise<T> {
  const text = await response.text();
  try {
    if (text.length > maxLength) throw new Error();
    return JSON.parse(text) as T;
  } catch {
    throw new BuddyError("response");
  }
}
