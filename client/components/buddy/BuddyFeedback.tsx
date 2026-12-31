import React, { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND, TYPE } from "@/constants/ThemePalettes";
import { CHATGPT_CONNECTIONS_URL, CHATGPT_USAGE_URL } from "@/features/buddy/config";
import type { useBuddy } from "@/features/buddy/use-buddy";
import { useTheme } from "@/hooks/useRedux";

const FEEDBACK = {
  cancelled: "",
  storage: "Free up at least 3.7 GB on this device and try again.",
  download: "The model download couldn't be verified. Check your connection and try again.",
  device: "The on-device model isn't available. Check storage or close other apps and try again.",
  context_size: "The summary and question are too long for this model. Try a shorter question.",
  api_key: "Check the API key and its permissions for this provider.",
  connect: "ChatGPT couldn’t connect. Try signing in again.",
  authorization: "ChatGPT couldn’t use this connection. Try restoring it.",
  policy: "ChatGPT blocked this request. Review your workspace settings.",
  disabled: "Finance Buddy is unavailable right now. Check your connection and try again.",
  model: "This model is unavailable. Refresh your models to see current options.",
  models_unavailable: "Available models couldn’t load. Try refreshing.",
  model_save: "Your model choice couldn’t be saved. Choose it again.",
  models_empty: "No supported chat models are available for this connection.",
  sharing_required: "Review monthly summary sharing in Profile before sending another question.",
  plan: "This ChatGPT account or workspace can’t use plan sharing right now.",
  limit: "You reached a ChatGPT usage limit. Review it in ChatGPT settings.",
  busy: "Wait a moment and try again.",
  temporary: "Buddy couldn’t complete that request. Please try again.",
  response: "ChatGPT couldn’t finish that reply. Please try again.",
  financial_report: "Your current month’s report couldn’t load. Try again when you’re online.",
  remote_revocation: "This device is disconnected. To confirm remote access was removed, check your ChatGPT settings.",
};

export function BuddyAction({ label, onPress, disabled, link }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  link?: boolean;
}) {
  const { THEME } = useTheme();
  return (
    <Pressable accessibilityRole={link ? "link" : "button"} accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={styles.action}>
      <Text style={[TYPE.caption, { color: disabled ? THEME.textDisabled : THEME.primary, fontWeight: "700" }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function useBuddyLinks() {
  const [linkFailed, setLinkFailed] = useState(false);

  function openLink(url: string) {
    setLinkFailed(false);
    void Linking.openURL(url).catch(() => setLinkFailed(true));
  }

  return { linkFailed, openLink };
}

export function BuddyFeedback({ buddy, linkFailed, openLink }: {
  buddy: ReturnType<typeof useBuddy>;
  linkFailed: boolean;
  openLink: (url: string) => void;
}) {
  const { THEME } = useTheme();
  const plan = buddy.mode === "chatgpt";
  const message = buddy.feedback === "limit" && !plan ? "Provider limit reached. Check your quota or try again later."
    : buddy.feedback && FEEDBACK[buddy.feedback];
  if (!buddy.feedback && !linkFailed) return null;

  return (
    <View accessibilityRole="alert" style={[styles.feedback, { backgroundColor: THEME.errorSurface }]}>
      <Text selectable accessibilityLiveRegion="polite" style={[TYPE.body, { color: THEME.danger }]}>
        {linkFailed ? "Couldn’t open that link." : message}
      </Text>
      {!linkFailed && buddy.diagnostic && (
        <Text selectable style={[TYPE.caption, { color: THEME.textSecondary }]}>
          {buddy.diagnostic.status === 200 ? "Model catalog" : `HTTP ${buddy.diagnostic.status}`}
          {buddy.diagnostic.requestId ? ` · Request ${buddy.diagnostic.requestId}` : ""}
        </Text>
      )}
      {plan && (buddy.feedback === "limit" || buddy.feedback === "remote_revocation") && (
        <BuddyAction label={buddy.feedback === "limit" ? "Open ChatGPT usage" : "Open ChatGPT settings"} link
          onPress={() => openLink(buddy.feedback === "limit" ? CHATGPT_USAGE_URL : CHATGPT_CONNECTIONS_URL)} />
      )}
      {buddy.feedback === "limit" && <BuddyAction label={plan ? "I’ve reviewed my usage" : "Dismiss"} onPress={buddy.resetFeedback} />}
    </View>
  );
}

const styles = StyleSheet.create({
  action: { minHeight: BRAND.touchTarget, justifyContent: "center", alignSelf: "flex-start" },
  feedback: { borderRadius: BRAND.radius.input, padding: BRAND.spacing.md, gap: BRAND.spacing.xs },
});
