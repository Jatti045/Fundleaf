import React from "react";
import renderer, { act } from "react-test-renderer";
import BuddyScreen from "@/components/buddy/BuddyScreen";
import BuddyProfileSettings from "@/components/buddy/BuddyProfileSettings";
import BuddySessionProvider from "@/features/buddy/BuddySession";
import { router } from "expo-router";
import { deviceRuntime } from "@/features/buddy/device-runtime";
import { fetch } from "expo/fetch";
import { clearEncryptedCache } from "@/utils/encryptedStorage";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput } from "react-native";
import { THEME_PALETTES } from "@/constants/ThemePalettes";
import { requireBuddyAvailability } from "@/features/buddy/availability";
import { BuddyError, type BuddyProvider } from "@/features/buddy/types";
import { currentBuddyMonth } from "@/features/buddy/use-buddy";

let enabled = true;
const fetchReport = jest.fn();
const provider: jest.Mocked<BuddyProvider> = {
  connection: jest.fn(), connect: jest.fn(), selectAccount: jest.fn(),
  disconnect: jest.fn(), models: jest.fn(), reply: jest.fn(), setSharing: jest.fn(), setModel: jest.fn(),
};

jest.mock("react-native", () => ({
  ...jest.requireActual("../../__mocks__/react-native"),
  Pressable: (props: unknown) => require("react").createElement("Pressable", props),
  Linking: { openURL: jest.fn(async () => undefined) },
}));
jest.mock("@/hooks/useRedux", () => ({
  useTheme: () => ({ THEME: THEME_PALETTES.LIGHT }),
  useUser: () => ({ id: "fundleaf-user" }),
}));
jest.mock("@/features/buddy/device-runtime", () => ({ deviceRuntime: {
  status: jest.fn(), install: jest.fn(), remove: jest.fn(), generate: jest.fn(),
} }));
jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
jest.mock("@/features/buddy/availability", () => ({ requireBuddyAvailability: jest.fn() }));
jest.mock("@/utils/session", () => ({
  sessionGeneration: () => 1, withSessionGeneration: (_generation: number, action: () => Promise<void>) => action(),
}));
jest.mock("@/features/buddy/native-auth", () => ({ nativeBuddyAuth: {} }));
jest.mock("expo-router", () => ({ router: { navigate: jest.fn() } }));
jest.mock("@/features/buddy/config", () => ({
  ...jest.requireActual("@/features/buddy/config"),
  get isBuddyTabEnabled() { return enabled; },
}));
jest.mock("@/features/buddy/chatgpt-provider", () => ({ createChatGptProvider: () => provider }));
jest.mock("@/store/api/apiSlice", () => ({
  api: { useLazyGetFinancialReportQuery: () => [fetchReport] },
}));

let tree: renderer.ReactTestRenderer;
const byLabel = (label: string) => tree.root.findAll(node =>
  typeof node.type === "string" && node.props.accessibilityLabel === label)[0];
const renderTab = (tab: "buddy" | "profile") => (
  <BuddySessionProvider>
    {tab === "buddy" ? <BuddyScreen /> : <BuddyProfileSettings />}
  </BuddySessionProvider>
);

beforeEach(async () => {
  await clearEncryptedCache();
  jest.clearAllMocks();
  enabled = true;
  provider.connection.mockResolvedValue({ status: "connected", accountId: "one", email: "buddy@example.com",
    accounts: [{ id: "one", status: "connected", email: "buddy@example.com" }], sharing: false });
  provider.setSharing.mockResolvedValue(undefined);
  provider.setModel.mockResolvedValue(undefined);
  provider.models.mockResolvedValue([{ id: "first", label: "First" }, { id: "second", label: "Second" }]);
  const period = currentBuddyMonth();
  fetchReport.mockReturnValue({ unwrap: async () => ({
    year: period.currentYear, month: period.currentMonth, generatedAt: new Date().toISOString(),
    currency: "CAD", summary: { actualIncome: 50, netSpent: 5 }, categories: [], budgets: [],
  }) });
});

afterEach(() => act(() => tree.unmount()));

it("does not load credentials or models when the direct screen route is disabled", async () => {
  enabled = false;
  await act(async () => { tree = renderer.create(renderTab("buddy")); });
  expect(tree.toJSON()).toBeNull();
  expect(provider.connection).not.toHaveBeenCalled();
});

it("shares a draft, consent, and model across tabs and supports withdrawal during a reply", async () => {
  let complete!: () => void;
  provider.reply.mockImplementation(({ onPreview, signal }) => new Promise((resolve) => {
    onPreview?.("Provisional answer");
    complete = () => {
      expect(signal.aborted).toBe(true);
      resolve({ text: "Completed after withdrawal", truncated: false });
    };
  }));
  await act(async () => { tree = renderer.create(renderTab("buddy")); });
  act(() => byLabel("Question for Finance Buddy").props.onChangeText("How much?"));
  expect(byLabel("Send question").props.disabled).toBe(true);
  act(() => byLabel("Finance Buddy settings").props.onPress());
  expect(router.navigate).toHaveBeenCalledWith({ pathname: "/(tabs)/profile", params: { section: "finance-buddy" } });
  expect(byLabel("Share monthly summary")).toBeUndefined();
  act(() => tree.update(renderTab("profile")));
  await act(async () => { byLabel("Share monthly summary").props.onValueChange(true); });
  act(() => byLabel("AI model").props.onPress());
  await act(async () => { byLabel("Second").props.onPress(); });
  act(() => tree.update(renderTab("buddy")));
  expect(byLabel("Question for Finance Buddy").props.value).toBe("How much?");
  expect(byLabel("Send question").props.disabled).toBe(false);
  await act(async () => { byLabel("Send question").props.onPress(); });
  expect(JSON.stringify(tree.toJSON())).toContain("Provisional answer");
  expect(provider.reply).toHaveBeenCalledWith(expect.objectContaining({ model: "second" }));
  act(() => tree.update(renderTab("profile")));
  expect(byLabel("Share monthly summary").props.disabled).toBe(false);
  await act(async () => { byLabel("Share monthly summary").props.onValueChange(false); });
  act(() => tree.update(renderTab("buddy")));
  expect(JSON.stringify(tree.toJSON())).not.toContain("Provisional answer");
  await act(async () => { complete(); });
  expect(JSON.stringify(tree.toJSON())).not.toContain("Completed after withdrawal");
  expect(byLabel("Send question").props.disabled).toBe(true);
  expect(provider.connection).toHaveBeenCalledTimes(1);
});

it("opens focused account and model sheets and keeps privacy closed by default", async () => {
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  expect(byLabel("Privacy and data sharing").props.accessibilityState.expanded).toBe(false);
  expect(byLabel("Disconnect")).toBeUndefined();
  expect(byLabel("Refresh models")).toBeUndefined();

  act(() => byLabel("ChatGPT account").props.onPress());
  expect(byLabel("Disconnect")).toBeDefined();
  act(() => byLabel("Dismiss Manage ChatGPT account").props.onPress());

  act(() => byLabel("AI model").props.onPress());
  provider.models.mockResolvedValueOnce([{ id: "new", label: "New model" }]);
  await act(async () => { byLabel("Refresh models").props.onPress(); });
  expect(byLabel("New model").props.accessibilityState.checked).toBe(true);
  expect(byLabel("Refresh models").props.disabled).toBe(false);
});

it("waits for restoration before showing the sharing switch on app launch", async () => {
  let restore!: (value: Awaited<ReturnType<BuddyProvider["connection"]>>) => void;
  provider.connection.mockImplementationOnce(() => new Promise(resolve => { restore = resolve; }));
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  expect(byLabel("Share monthly summary")).toBeUndefined();

  await act(async () => {
    restore({ status: "connected", accountId: "one", accounts: [], sharing: true });
  });
  expect(byLabel("Share monthly summary").props.value).toBe(true);
  expect(byLabel("Share monthly summary").props.disabled).toBe(false);
  expect(provider.setSharing).not.toHaveBeenCalled();
});

it.each(["android", "ios"] as const)("avoids the %s keyboard with the composer outside the message scroll", async os => {
  const previous = Platform.OS;
  Object.assign(Platform, { OS: os });
  try {
    await act(async () => { tree = renderer.create(renderTab("buddy")); });
    const avoiding = tree.root.findByType(KeyboardAvoidingView);
    expect(avoiding.props.behavior).toBe(os === "ios" ? "padding" : undefined);
    expect(avoiding.findAllByType(TextInput)).toHaveLength(1);
    expect(avoiding.findByType(ScrollView).findAllByType(TextInput)).toHaveLength(0);
  } finally {
    Object.assign(Platform, { OS: previous });
  }
});

it("offers privacy withdrawal and shows catalog progress independently", async () => {
  let finish!: (models: { id: string; label: string }[]) => void;
  provider.connection.mockResolvedValueOnce({ status: "connected", accountId: "one", accounts: [], sharing: true });
  provider.models.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  expect(byLabel("Share monthly summary").props.value).toBe(true);
  expect(byLabel("Share monthly summary").props.disabled).toBe(false);
  await act(async () => { byLabel("Share monthly summary").props.onValueChange(false); });
  expect(byLabel("Share monthly summary").props.value).toBe(false);
  await act(async () => { finish([{ id: "first", label: "First" }]); });
  expect(byLabel("Privacy and data sharing").props.accessibilityState.expanded).toBe(false);
});

it("shows one masked provider form, then requires consent and a model before sending", async () => {
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  act(() => byLabel("AI provider").props.onPress());
  await act(async () => { byLabel("Anthropic (Claude)").props.onPress(); });
  expect(byLabel("ChatGPT account")).toBeUndefined();
  act(() => byLabel("Anthropic (Claude) API key").props.onPress());
  const field = tree.root.findByType(TextInput);
  expect(field.props.secureTextEntry).toBe(true);
  const key = "sk-ant-api-synthetic";
  act(() => field.props.onChangeText(key));
  jest.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
    data: [{ id: "claude-one" }, { id: "claude-two" }],
  })) as Awaited<ReturnType<typeof fetch>>);
  await act(async () => { byLabel("Verify and save key").props.onPress(); });
  expect(JSON.stringify(tree.toJSON())).not.toContain(key);
  expect(byLabel("Remove key from device")).toBeDefined();
  act(() => byLabel("Dismiss Manage Anthropic (Claude) API key").props.onPress());
  expect(byLabel("Share monthly summary").props.value).toBe(false);
  act(() => byLabel("AI model").props.onPress());
  await act(async () => { byLabel("claude-two").props.onPress(); });
  act(() => tree.update(renderTab("buddy")));
  act(() => byLabel("Question for Finance Buddy").props.onChangeText("Savings?"));
  expect(byLabel("Send question").props.disabled).toBe(true);
  act(() => tree.update(renderTab("profile")));
  await act(async () => { byLabel("Share monthly summary").props.onValueChange(true); });
  act(() => tree.update(renderTab("buddy")));
  expect(byLabel("Send question").props.disabled).toBe(false);
});

it("installs Gemma on request, keeps local use separate and clears the conversation when switching", async () => {
  const device = jest.mocked(deviceRuntime!);
  device.status.mockResolvedValue("missing");
  let finish!: () => void;
  device.install.mockImplementation(async (_signal, progress) => {
    progress(45);
    await new Promise<void>(resolve => { finish = resolve; });
    device.status.mockResolvedValue("ready");
  });
  device.generate.mockResolvedValue({ text: "Local answer", truncated: false });
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  act(() => byLabel("AI provider").props.onPress());
  expect(byLabel("OpenAI (ChatGPT)")).toBeDefined();
  expect(byLabel("Anthropic (Claude)")).toBeDefined();
  expect(byLabel("Claude")).toBeUndefined();
  await act(async () => { byLabel("On device").props.onPress(); });
  expect(device.install).not.toHaveBeenCalled();
  expect(byLabel("Share monthly summary")).toBeUndefined();
  await act(async () => { byLabel("Download Gemma · 3.1 GB").props.onPress(); });
  expect(byLabel("Model download").props.accessibilityValue.now).toBe(45);
  expect(byLabel("Cancel download")).toBeDefined();
  await act(async () => finish());
  expect(byLabel("Download Gemma · 3.1 GB")).toBeUndefined();
  await act(async () => { byLabel("Use monthly summary").props.onValueChange(true); });
  act(() => tree.update(renderTab("buddy")));
  act(() => byLabel("Question for Finance Buddy").props.onChangeText("What did I spend?"));
  await act(async () => { byLabel("Send question").props.onPress(); });
  expect(JSON.stringify(tree.toJSON())).toContain("Local answer");
  expect(device.generate).toHaveBeenCalledWith(expect.objectContaining({ context: expect.stringContaining("netSpent") }));
  expect(provider.reply).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  act(() => tree.update(renderTab("profile")));
  act(() => byLabel("AI provider").props.onPress());
  await act(async () => { byLabel("ChatGPT").props.onPress(); });
  expect(byLabel("Share monthly summary").props.value).toBe(false);
  act(() => tree.update(renderTab("buddy")));
  expect(JSON.stringify(tree.toJSON())).not.toContain("Local answer");
});

it("offers no download on an unsupported phone", async () => {
  jest.mocked(deviceRuntime!).status.mockResolvedValue("unsupported");
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  act(() => byLabel("AI provider").props.onPress());
  await act(async () => { byLabel("On device").props.onPress(); });
  expect(JSON.stringify(tree.toJSON())).toContain("64-bit");
  expect(byLabel("Download Gemma · 3.1 GB")).toBeUndefined();
});

async function prepareLocalQuestion() {
  jest.mocked(deviceRuntime!).status.mockResolvedValue("ready");
  await act(async () => { tree = renderer.create(renderTab("profile")); });
  act(() => byLabel("AI provider").props.onPress());
  await act(async () => { byLabel("On device").props.onPress(); });
  await act(async () => { byLabel("Use monthly summary").props.onValueChange(true); });
  act(() => tree.update(renderTab("buddy")));
  act(() => byLabel("Question for Finance Buddy").props.onChangeText("What did I spend?"));
}

it("keeps Gemma selected and checks availability again when retrying a blocked turn", async () => {
  await prepareLocalQuestion();
  jest.mocked(requireBuddyAvailability).mockRejectedValueOnce(new BuddyError("disabled"));
  await act(async () => { byLabel("Send question").props.onPress(); });
  expect(deviceRuntime!.generate).not.toHaveBeenCalled();
  expect(byLabel("Question for Finance Buddy").props.value).toBe("What did I spend?");
  expect(byLabel("Send question").props.disabled).toBe(false);
  expect(byLabel("Choose a model in Profile")).toBeUndefined();

  jest.mocked(deviceRuntime!).generate.mockResolvedValueOnce({ text: "Local retry", truncated: false });
  await act(async () => { byLabel("Send question").props.onPress(); });
  expect(requireBuddyAvailability).toHaveBeenCalledTimes(2);
  expect(fetchReport).toHaveBeenCalledTimes(2);
  expect(deviceRuntime!.generate).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tree.toJSON())).toContain("Local retry");
});

it("reports a failed local reply without suggesting a cloud provider was used", async () => {
  await prepareLocalQuestion();
  jest.mocked(deviceRuntime!).generate.mockRejectedValueOnce(new BuddyError("response"));
  await act(async () => { byLabel("Send question").props.onPress(); });
  expect(provider.reply).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain("Buddy couldn’t finish that reply. Please try again.");
});
