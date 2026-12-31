import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import BrandButton from "@/components/brand/BrandButton";
import BrandInput from "@/components/brand/BrandInput";
import { BRAND, TYPE } from "@/constants/ThemePalettes";
import { OPENAI_PRIVACY_URL } from "@/features/buddy/config";
import type { useBuddy } from "@/features/buddy/use-buddy";
import { KEY_PROVIDERS, type BuddyMode, type KeyProvider } from "@/features/buddy/types";
import { useTheme } from "@/hooks/useRedux";
import { BuddyAction } from "./BuddyFeedback";

const claudePrivacy = "https://www.anthropic.com/legal/privacy";
export const PROVIDERS = {
  device: { label: "On device" },
  chatgpt: { label: "ChatGPT", privacy: OPENAI_PRIVACY_URL },
  anthropic: { label: "Anthropic (Claude)", privacy: claudePrivacy, keys: "https://platform.claude.com/settings/keys" },
  openai: { label: "OpenAI (ChatGPT)", privacy: OPENAI_PRIVACY_URL, keys: "https://platform.openai.com/api-keys" },
  mistral: { label: "Mistral", privacy: "https://mistral.ai/terms/#privacy-policy", keys: "https://console.mistral.ai/api-keys" },
};

type Buddy = ReturnType<typeof useBuddy>;

export function ProviderPicker({ buddy, close }: { buddy: Buddy; close: () => void }) {
  const { THEME } = useTheme();
  function option(mode: BuddyMode, detail?: string) {
    const checked = !!buddy.connection && mode === buddy.mode;
    const disabled = !buddy.actions.switchMode;
    return (
      <Pressable key={mode} accessibilityRole="radio" accessibilityLabel={PROVIDERS[mode].label}
        accessibilityHint={detail} accessibilityState={{ checked, disabled }} disabled={disabled}
        onPress={() => { close(); void buddy.switchMode(mode); }}
        style={({ pressed }) => [styles.option, { backgroundColor: checked || pressed ? THEME.accentSurface : THEME.subtleSurface }]}>
        <View style={styles.copy}>
          <Text style={[TYPE.label, { color: THEME.textPrimary }]}>{PROVIDERS[mode].label}</Text>
          {detail && <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>{detail}</Text>}
        </View>
        {checked && <Feather name="check" size={18} color={THEME.primary} accessible={false} />}
      </Pressable>
    );
  }
  return (
    <View style={styles.group}>
      <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>
        Switching clears this chat and turns off sharing. Saved connections stay on this device.
      </Text>
      <Text style={[TYPE.label, styles.heading, { color: THEME.textPrimary }]}>No API key</Text>
      {option("chatgpt", "Sign in with an eligible plan for replies here.")}
      {option("device", "Gemma 4 E2B · Runs on your phone without an API key.")}
      <Text style={[TYPE.label, styles.heading, { color: THEME.textPrimary }]}>API key</Text>
      <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>API usage is billed separately from chat subscriptions.</Text>
      {KEY_PROVIDERS.map(id => option(id))}
    </View>
  );
}

export function DeviceControls({ buddy }: { buddy: Buddy }) {
  const { THEME } = useTheme();
  const state = buddy.connection?.device;
  const installing = buddy.operation === "installing";
  const percent = buddy.progress;
  return (
    <View style={styles.group}>
      <Text style={[TYPE.label, { color: THEME.textPrimary }]}>{state === "ready" ? "Gemma 4 E2B · Ready" : "Gemma 4 E2B"}</Text>
      <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>
        {state === "unsupported" ? "Requires a compatible 64-bit native build and at least 5 GB of memory."
          : "Your questions and summary stay on this device during inference. Fundleaf still needs internet to load your report."}
      </Text>
      {state === "missing" && (installing ? <>
        <View accessibilityRole="progressbar" accessibilityLabel="Model download"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={[styles.track, { backgroundColor: THEME.border }]}>
          <View style={[styles.track, { backgroundColor: THEME.primary, width: `${percent}%` }]} />
        </View>
        <Text accessibilityLiveRegion="polite" style={[TYPE.caption, { color: THEME.textSecondary }]}>
          {percent === 100 ? "Verifying download…" : "Downloading · " + percent + "%"}
        </Text>
        {percent < 100 && <BuddyAction label="Cancel download" onPress={buddy.cancel} />}
      </> : <>
        <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>
          Wi-Fi recommended. Keep Fundleaf open until the model is ready.
        </Text>
        <BrandButton label="Download Gemma · 3.1 GB" disabled={!buddy.actions.connect} onPress={() => void buddy.install()} />
      </>)}
      {state === "ready" && (
        <BuddyAction label="Remove model · 3.1 GB" disabled={!buddy.actions.disconnect} onPress={() =>
          Alert.alert("Remove Gemma from this device?", "This clears the chat. You can download the model again.", [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => void buddy.disconnect() },
          ])} />
      )}
    </View>
  );
}

export function KeyControls({ buddy, mode, openLink }: {
  buddy: Buddy; mode: KeyProvider; openLink: (url: string) => void;
}) {
  const { THEME } = useTheme();
  const [key, setKey] = useState("");
  const { label, keys } = PROVIDERS[mode];
  const connected = buddy.connection?.status === "connected";
  return (
    <View style={styles.group}>
      <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
        {connected ? "Key saved on this device. Removing it here leaves it active with your provider."
          : "Fundleaf checks available models directly with " + label + " and saves your key encrypted on this device."}
      </Text>
      {mode === "anthropic" && !connected && (
        <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>
          Use a Claude Console API key. Eligible plans can use linked API credits. Additional usage may be billed separately.
        </Text>
      )}
      {connected ? (
        <BrandButton label="Remove key from device" disabled={!buddy.actions.disconnect}
          loading={buddy.operation === "disconnecting"} onPress={() => void buddy.disconnect()} />
      ) : (
        <>
          <BrandInput label={label + " API key"} secureTextEntry autoComplete="off" textContentType="none"
            importantForAutofill="no" spellCheck={false} editable={buddy.actions.connect} value={key} onChangeText={setKey} />
          <BrandButton label="Verify and save key" disabled={!buddy.actions.connect || !key.trim()}
            loading={buddy.operation === "connecting"} loadingLabel="Checking key."
            onPress={() => { void buddy.saveKey(key); setKey(""); }} />
        </>
      )}
      <BuddyAction label={"Manage keys at " + label} link onPress={() => openLink(keys)} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3 },
  group: { gap: BRAND.spacing.sm },
  heading: { marginTop: BRAND.spacing.sm },
  copy: { flex: 1, gap: BRAND.spacing.xs },
  option: {
    flexDirection: "row", alignItems: "center", minHeight: BRAND.touchTarget, gap: BRAND.spacing.sm,
    paddingVertical: BRAND.spacing.sm, paddingHorizontal: BRAND.spacing.md, borderRadius: BRAND.radius.input,
  },
});
