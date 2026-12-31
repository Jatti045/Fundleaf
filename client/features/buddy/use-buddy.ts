import { useCallback, useEffect, useRef, useState } from "react";
import { api as financialApi } from "@/store/api/apiSlice";
import { sessionGeneration } from "@/utils/session";
import { buildBuddyContext } from "./month-context";
import {
  BuddyError, MAX_MESSAGES, MAX_QUESTION_LENGTH,
  type BuddyConnection, type BuddyMode, type BuddyMessage, type BuddyModel, type BuddyProvider,
} from "./types";

export function currentBuddyMonth() {
  const now = new Date();
  return { currentMonth: now.getUTCMonth(), currentYear: now.getUTCFullYear() };
}

type Operation = "installing" | "loading" | "connecting" | "disconnecting" | "models" | "selectingModel" | "replying";
type Feedback = BuddyError["code"] | "financial_report" | "remote_revocation" | "model_save";
type PreferenceChange = { accountId: string; target: boolean; phase: "saving" | "failed" };
const authorizationChanged = (code: Feedback) => code === "connect" || code === "authorization" || code === "plan";
const feedbackCode = (error: unknown) => error instanceof BuddyError ? error.code : "temporary";

export function useBuddy(provider: BuddyProvider, generation: number, period: ReturnType<typeof currentBuddyMonth>) {
  const [fetchReport] = financialApi.useLazyGetFinancialReportQuery();
  const [connection, setConnection] = useState<BuddyConnection | null>(null);
  const [progress, setProgress] = useState(0);
  const [operation, setOperation] = useState<Operation | null>("loading");
  const [diagnostic, setDiagnostic] = useState<BuddyError["diagnostic"]>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [sharingChange, setSharingChange] = useState<PreferenceChange | null>(null);
  const preference = useRef({ revision: 0, pending: false, blockRestore: false });
  const [messages, setMessages] = useState<BuddyMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [preview, setPreview] = useState("");
  const [models, setModels] = useState<BuddyModel[]>([]);
  const active = useRef<{ controller: AbortController; kind: Operation } | null>(null);
  const mounted = useRef(false);
  const isCurrent = () => mounted.current && sessionGeneration() === generation;

  const clearChat = useCallback(() => {
    if (active.current?.kind === "replying") active.current.controller.abort();
    setMessages([]);
    setDraft("");
    setPendingQuestion("");
    setPreview("");
    setFeedback(null);
    setDiagnostic(undefined);
  }, []);

  const applyConnection = useCallback((value: BuddyConnection | null, revision: number) => {
    setConnection(previous => {
      if (!value || value.status !== "connected") return value;
      const { blockRestore, revision: current } = preference.current;
      if (blockRestore) return { ...value, sharing: false };
      if (current !== revision) return { ...value, sharing: previous?.accountId === value.accountId && !!previous?.sharing };
      return value;
    });
  }, []);

  const showError = useCallback((error: unknown) => {
    const code = feedbackCode(error);
    if (code === "cancelled") return;
    setDiagnostic(error instanceof BuddyError ? error.diagnostic : undefined);
    setFeedback(code);
  }, []);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    const live = () => !controller.signal.aborted && sessionGeneration() === generation;
    const revision = preference.current.revision;
    active.current = { controller, kind: "loading" };
    void (async () => {
      try {
        const value = await provider.connection();
        if (!live()) return;
        applyConnection(value, revision);
        if (value.status !== "connected") return;

        // Publish the restored preference before making a potentially slow catalog request.
        active.current = { controller, kind: "models" };
        setOperation("models");
        try {
          const available = await provider.models(controller.signal);
          if (live()) setModels(available);
        } catch (error) {
          if (!live()) return;
          if (authorizationChanged(feedbackCode(error))) {
            const latest = await provider.connection().catch(() => null);
            if (!live()) return;
            applyConnection(latest, revision);
          }
          showError(error);
        }
      } catch (error) {
        if (live()) showError(error);
      } finally {
        if (active.current?.controller === controller) active.current = null;
        if (live()) setOperation(null);
      }
    })();
    return () => {
      controller.abort();
      mounted.current = false;
      active.current?.controller.abort();
    };
  }, [applyConnection, generation, provider, showError]);

  useEffect(clearChat, [clearChat, period.currentMonth, period.currentYear]);

  const mode = connection?.mode ?? "chatgpt";
  const accountId = connection?.accountId;
  const connected = connection?.status === "connected" && !!accountId;
  const sharing = connected && !!connection.sharing;
  const model = models.find(({ id }) => id === connection?.preferredModel)?.id
    ?? (models.length === 1 ? models[0].id : undefined);
  const sharingPending = sharingChange?.phase === "saving";
  const sharingFailure = sharingChange?.phase === "failed" && sharingChange.accountId === accountId ? sharingChange : null;
  const idle = !operation && !sharingPending;
  const canEnable = connected && !sharingPending && (!operation || operation === "models");
  const canWithdraw = connected && !sharingPending;
  const actions = {
    switchMode: idle && !!provider.switchMode,
    send: connected && idle && sharing && !!model && !!draft.trim() && draft.trim().length <= MAX_QUESTION_LENGTH && feedback !== "limit",
    editDraft: connected && idle,
    connect: idle && !!connection,
    switchAccount: idle && !!connection,
    disconnect: idle && !!accountId && connection?.status !== "disconnected",
    refreshModels: connected && idle,
    selectModel: connected && idle,
    newChat: connected && idle && messages.length > 0,
    retryConnection: idle && !connection,
    changeSharing: sharing ? canWithdraw : canEnable,
    retryWithdrawal: canWithdraw && !!sharingFailure && !sharingFailure.target,
  };

  function syncConnection(value: BuddyConnection | null, revision: number) {
    const changed = (value?.mode ?? "chatgpt") !== mode || value?.accountId !== accountId || value?.status !== "connected";
    if (changed) {
      clearChat();
      setModels([]);
    } else if (sharing && !value.sharing && revision === preference.current.revision) {
      clearChat();
    }
    applyConnection(value, revision);
  }

  async function setDisclosure(allowed: boolean) {
    if (!isCurrent() || !accountId || !connected || preference.current.pending
      || (allowed && active.current && active.current.kind !== "models")) return;
    const revision = ++preference.current.revision;
    preference.current.pending = true;
    preference.current.blockRestore = true;
    setSharingChange({ accountId, target: allowed, phase: "saving" });
    if (!allowed) {
      setConnection(previous => previous && { ...previous, sharing: false });
      clearChat();
    }
    try {
      await provider.setSharing(accountId, allowed);
      if (!isCurrent() || revision !== preference.current.revision) return;
      preference.current.blockRestore = false;
      setConnection(previous => previous?.accountId === accountId && previous.status === "connected"
        ? { ...previous, sharing: allowed } : previous);
      setSharingChange(null);
    } catch {
      if (isCurrent() && revision === preference.current.revision) {
        setConnection(previous => previous?.accountId === accountId ? { ...previous, sharing: false } : previous);
        setSharingChange({ accountId, target: allowed, phase: "failed" });
      }
    } finally {
      if (revision === preference.current.revision) preference.current.pending = false;
    }
  }

  async function run(kind: Operation, action: (signal: AbortSignal, revision: number) => Promise<void>) {
    if (active.current || preference.current.pending || !isCurrent() || operation === "loading") return;
    const controller = new AbortController();
    const revision = preference.current.revision;
    active.current = { controller, kind };
    setOperation(kind);
    setFeedback(null);
    setDiagnostic(undefined);
    try {
      await action(controller.signal, revision);
    } catch (error) {
      if (!isCurrent() || controller.signal.aborted) return;
      const code = feedbackCode(error);
      if (authorizationChanged(code) || kind === "connecting" || kind === "disconnecting" || kind === "installing" || code === "device") {
        const latest = await provider.connection().catch(() => null);
        if (!isCurrent() || controller.signal.aborted) return;
        syncConnection(latest, revision);
      }
      if (code === "sharing_required") {
        setConnection(previous => previous && { ...previous, sharing: false });
        clearChat();
      }
      // Availability gates each turn. The installed model has no remote catalog to refresh.
      if ((code === "disabled" && mode !== "device") || code === "model" || active.current?.kind === "models") {
        setModels([]);
      }
      showError(error);
    } finally {
      if (active.current?.controller === controller) active.current = null;
      if (isCurrent()) {
        setPendingQuestion("");
        setPreview("");
        setOperation(null);
      }
    }
  }

  async function discoverModels(signal: AbortSignal) {
    setModels([]);
    const available = await provider.models(signal);
    if (isCurrent() && !signal.aborted) setModels(available);
  }

  async function loadConnection(value: BuddyConnection, signal: AbortSignal, revision: number) {
    if (!isCurrent() || signal.aborted) return;
    syncConnection(value, revision);
    if (value.status !== "connected") return;
    if (active.current) active.current.kind = "models";
    setOperation("models");
    await discoverModels(signal);
  }

  function send() {
    if (!actions.send || !accountId || !model || preference.current.blockRestore) return;
    const text = draft.trim();
    return run("replying", async (signal, revision) => {
      const allowed = () => isCurrent() && !signal.aborted && !preference.current.blockRestore
        && preference.current.revision === revision;
      setPendingQuestion(text);
      const request = fetchReport(period, false);
      // Cancel this turn's wait. Other screens can share the report query.
      const report = await new Promise<Awaited<ReturnType<typeof request.unwrap>> | null>((resolve) => {
        const cancel = () => resolve(null);
        signal.addEventListener("abort", cancel);
        void request.unwrap().then(resolve, cancel).finally(() => signal.removeEventListener("abort", cancel));
      });
      if (!allowed()) return;
      const latest = currentBuddyMonth();
      if (!report || report.month !== latest.currentMonth || report.year !== latest.currentYear
        || report.month !== period.currentMonth || report.year !== period.currentYear) {
        setFeedback("financial_report");
        return;
      }
      const question: BuddyMessage = { role: "user", content: text };
      const history = [...messages.slice(-(MAX_MESSAGES - 1)), question];
      const reply = await provider.reply({
        accountId, model, messages: history, context: buildBuddyContext(report), signal,
        onPreview: output => { if (allowed()) setPreview(output); },
      });
      if (!allowed()) return;
      setMessages(current => [
        ...current.slice(-38), question, { role: "assistant", content: reply.text, truncated: reply.truncated },
      ]);
      setDraft("");
    });
  }

  return {
    connection, mode, progress, operation, feedback, diagnostic, actions, sharing, sharingPending,
    sharingSaveError: sharingFailure ? sharingFailure.target ? "enable" : "disable" : null,
    messages, draft, pendingQuestion, preview, models, model,
    setDraft,
    switchMode: (next: BuddyMode) => actions.switchMode && (next !== mode || !connection)
      && run("connecting", async (signal, revision) => {
        if (!provider.switchMode) return;
        clearChat();
        setModels([]);
        setSharingChange(null);
        preference.current.blockRestore = false;
        setConnection(null);
        await loadConnection(await provider.switchMode(next), signal, revision);
      }),
    install: () => actions.connect && connection?.device === "missing"
      && run("installing", async (signal, revision) => {
        if (!provider.install) return;
        setProgress(0);
        const result = await provider.install(signal, value => {
          if (isCurrent() && !signal.aborted) setProgress(value);
        });
        await loadConnection(result, signal, revision);
      }),
    saveKey: (key: string) => actions.connect && run("connecting", async (signal, revision) => {
      if (!provider.saveKey) return;
      const saved = await provider.saveKey(key, signal);
      if (!isCurrent() || signal.aborted) return;
      syncConnection(saved.connection, revision);
      setModels(saved.models);
    }),
    setSharing: setDisclosure, send, clearChat,
    resetFeedback: () => setFeedback(null),
    cancel: () => active.current?.controller.abort(),
    connect: (add = false) => actions.connect && run("connecting", async (signal, revision) =>
      loadConnection(await provider.connect(signal, add), signal, revision)),
    selectAccount: (account: string) => actions.switchAccount && account !== accountId
      && run("connecting", async (signal, revision) =>
        loadConnection(await provider.selectAccount(account), signal, revision)),
    disconnect: () => actions.disconnect && run("disconnecting", async (signal, revision) => {
      clearChat();
      setConnection(previous => previous && { ...previous, sharing: false });
      const result = await provider.disconnect();
      if (!isCurrent()) return;
      await loadConnection(await provider.connection(), signal, revision);
      if (isCurrent() && !result.revoked) setFeedback("remote_revocation");
    }),
    setModel: (id: string) => actions.selectModel && accountId && models.some(option => option.id === id)
      ? run("selectingModel", async (signal) => {
        try {
          await provider.setModel(accountId, id);
          if (isCurrent() && !signal.aborted) setConnection(previous => previous && { ...previous, preferredModel: id });
        } catch {
          if (isCurrent() && !signal.aborted) setFeedback("model_save");
        }
      }) : undefined,
    refreshModels: () => actions.refreshModels && run("models", discoverModels),
    reload: () => actions.retryConnection && run("loading", async (signal, revision) =>
      loadConnection(await provider.connection(), signal, revision)),
  };
}
