import React, { useRef } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import BrandButton from "@/components/brand/BrandButton";
import FundleafLoader from "@/components/brand/FundleafLoader";
import ScreenHeading from "@/components/global/ScreenHeading";
import { router } from "expo-router";
import { BuddyAction, BuddyFeedback, useBuddyLinks } from "./BuddyFeedback";
import { useBuddySession } from "@/features/buddy/BuddySession";
import { BRAND, TYPE } from "@/constants/ThemePalettes";
import { BUDDY_PROFILE_SECTION, isBuddyTabEnabled } from "@/features/buddy/config";
import { MAX_QUESTION_LENGTH } from "@/features/buddy/types";
import { useTheme } from "@/hooks/useRedux";

import { DeviceControls, PROVIDERS } from "./BuddyProviders";

const PROMPTS = [
  "Where did most of my money go?",
  "Which budgets need my attention?",
  "Where could I cut back this month?",
];

function openBuddySettings() {
  Keyboard.dismiss();
  router.navigate({ pathname: "/(tabs)/profile", params: { section: BUDDY_PROFILE_SECTION } });
}

function BuddyConversation({ buddy }: { buddy: NonNullable<ReturnType<typeof useBuddySession>> }) {
  const { THEME } = useTheme();
  const links = useBuddyLinks();
  const scroll = useRef<ScrollView>(null);
  const input = useRef<TextInput>(null);
  const connected = buddy.connection?.status === "connected";
  const provider = PROVIDERS[buddy.mode].label;
  const followLatest = useRef(true);
  const { actions } = buddy;
  const canSend = actions.send;
  const recovery = buddy.connection?.status === "reconnect" || buddy.connection?.status === "ineligible";

  return (
    <View style={styles.flex}>
      <View style={[styles.page, styles.header, { borderBottomColor: THEME.border }]}>
        <ScreenHeading title="Finance Buddy" accessory={
          <View style={styles.actions}>
            {connected && buddy.messages.length > 0 && <BuddyAction label="New chat" disabled={!actions.newChat} onPress={() => { followLatest.current = true; buddy.clearChat(); }} />}
            <Pressable accessibilityRole="button" accessibilityLabel="Finance Buddy settings" onPress={openBuddySettings}
              style={[styles.settingsButton, { backgroundColor: THEME.subtleSurface }]}>
              <Feather name="settings" size={19} color={THEME.textPrimary} accessible={false} />
            </Pressable>
          </View>
        } />
        <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>{buddy.monthLabel} · {provider}</Text>
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={styles.flex}
        keyboardDismissMode="on-drag" contentInsetAdjustmentBehavior="never" contentContainerStyle={styles.scroll}
        scrollEventThrottle={64}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          followLatest.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 72;
        }}
        onContentSizeChange={() => {
          if (followLatest.current && (buddy.pendingQuestion || buddy.messages.length)) {
            scroll.current?.scrollToEnd({ animated: false });
          }
        }}>
        <View style={styles.page}>
          {!buddy.connection && (
            <View style={styles.group}>
              {buddy.operation === "loading" ? (
                <FundleafLoader color={THEME.primary} size="small" />
              ) : (
                <BrandButton label="Try again" disabled={!actions.retryConnection} onPress={() => void buddy.reload()} />
              )}
            </View>
          )}
          {buddy.connection && !connected && (
            <View style={[styles.intro, { backgroundColor: THEME.surface }]}>
              <View style={[styles.icon, { backgroundColor: THEME.accentSurface }]}>
                <Feather name="message-circle" size={23} color={THEME.primary} accessible={false} />
              </View>
              <Text accessibilityRole="header" style={[TYPE.section, { color: THEME.textPrimary }]}>
                Ask about your month
              </Text>
              <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
                Get help understanding your spending, finding room to save, and staying within your budgets.
              </Text>
              {buddy.mode === "chatgpt" && <>
                <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
                  {buddy.connection.status === "plan_required"
                    ? "Allow plan usage in ChatGPT to start asking questions."
                    : recovery ? "Check this account’s eligibility again or switch to another ChatGPT account."
                      : "Connect an eligible ChatGPT plan to power your replies. The connection is saved on this device."}
                </Text>
                <BrandButton label={recovery ? "Restore ChatGPT connection" : "Continue with ChatGPT"}
                  loading={buddy.operation === "connecting"} loadingLabel="Waiting for ChatGPT…" disabled={!actions.connect}
                  onPress={() => void buddy.connect()} />
                {buddy.operation === "connecting" && <BuddyAction label="Cancel connection" onPress={buddy.cancel} />}
              </>}
              {buddy.mode === "device" ? <DeviceControls buddy={buddy} /> : (
                <BuddyAction label={buddy.mode === "chatgpt" ? "Use an API key or on-device model" : "Set up " + provider + " in Profile"}
                  onPress={openBuddySettings} />
              )}
            </View>
          )}
          {connected && (
            <>
              {!buddy.messages.length && !buddy.pendingQuestion && (
                <View style={styles.group}>
                  <Text accessibilityRole="header" style={[TYPE.label, { color: THEME.textPrimary }]}>Try asking</Text>
                  {PROMPTS.map((prompt) => (
                    <Pressable key={prompt} accessibilityRole="button" accessibilityState={{ disabled: !actions.editDraft }} disabled={!actions.editDraft}
                      style={[styles.prompt, { borderColor: THEME.border, backgroundColor: THEME.surface }]}
                      onPress={() => { buddy.setDraft(prompt); input.current?.focus(); }}>
                      <Text style={[TYPE.body, styles.flex, { color: THEME.textPrimary }]}>{prompt}</Text>
                      <Feather name="arrow-up-right" size={16} color={THEME.primary} accessible={false} />
                    </Pressable>
                  ))}
                </View>
              )}
              {buddy.messages.map((message, index) => (
                <View key={`${index}-${message.role}`} style={[
                  styles.message,
                  message.role === "user" ? { alignSelf: "flex-end", backgroundColor: THEME.accentSurface } : { backgroundColor: THEME.surface },
                ]}>
                  <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>
                    {message.role === "user" ? "You" : "Finance Buddy"}
                  </Text>
                  <Text selectable style={[TYPE.body, { color: THEME.textPrimary }]}>{message.content}</Text>
                  {message.truncated && (
                    <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>Reply shortened at the display limit.</Text>
                  )}
                </View>
              ))}
              {!!buddy.pendingQuestion && (
                <>
                  <View style={[styles.message, { alignSelf: "flex-end", backgroundColor: THEME.accentSurface }]}>
                    <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>You</Text>
                    <Text selectable style={[TYPE.body, { color: THEME.textPrimary }]}>{buddy.pendingQuestion}</Text>
                  </View>
                  <View style={styles.thinking}>
                    <FundleafLoader color={THEME.primary} size="small" />
                    <Text accessibilityLiveRegion="polite" style={[TYPE.caption, { color: THEME.textSecondary }]}>
                      Preparing your reply…
                    </Text>
                    <BuddyAction label="Cancel reply" onPress={buddy.cancel} />
                  </View>
                  {!!buddy.preview && (
                    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
                      style={[styles.message, { backgroundColor: THEME.surface }]}>
                      <Text style={[TYPE.body, { color: THEME.textPrimary }]}>{buddy.preview}</Text>
                    </View>
                  )}
                </>
              )}
            </>
          )}
          <BuddyFeedback buddy={buddy} {...links} />
        </View>
      </ScrollView>

      {connected && (
        <View style={[styles.page, styles.composer, { borderTopColor: THEME.border }]}>
          <View style={styles.composerRow}>
            <TextInput ref={input} accessibilityLabel="Question for Finance Buddy" value={buddy.draft}
              onChangeText={buddy.setDraft} maxLength={MAX_QUESTION_LENGTH} multiline editable={actions.editDraft}
              placeholder="Ask about this month…" placeholderTextColor={THEME.placeholderText}
              style={[TYPE.body, styles.input, { color: THEME.textPrimary,
                borderColor: THEME.border, backgroundColor: THEME.inputBackground }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send question"
              accessibilityState={{ disabled: !canSend }} disabled={!canSend}
              onPress={() => { followLatest.current = true; void buddy.send(); }} style={[styles.send, {
                backgroundColor: canSend ? THEME.primary : THEME.disabledBackground,
              }]}>
              <Feather name="arrow-up" size={22} color={canSend ? THEME.onPrimary : THEME.textDisabled} accessible={false} />
            </Pressable>
          </View>
          {!buddy.operation && !buddy.sharingPending && (!buddy.sharing || !buddy.model) && (
            <BuddyAction label={buddy.sharing ? "Choose a model in Profile" : buddy.mode === "device" ? "Enable monthly summary in Profile" : "Enable summary sharing in Profile"}
              onPress={openBuddySettings} />
          )}
        </View>
      )}
    </View>
  );
}

export default function BuddyScreen() {
  const { THEME } = useTheme();
  const buddy = useBuddySession();

  if (!isBuddyTabEnabled) return null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.flex, { backgroundColor: THEME.background }]}>
      <SafeAreaView edges={["top", "left", "right"]} style={styles.flex}>
        {buddy ? <BuddyConversation buddy={buddy} /> : (
          <View style={[styles.page, styles.header]}>
            <ScreenHeading title="Finance Buddy" />
            <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
              Use the latest Fundleaf Android or iOS build to use Finance Buddy.
            </Text>
          </View>
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { width: "100%", maxWidth: BRAND.pageWidth, alignSelf: "center", paddingHorizontal: BRAND.gutter },
  header: { paddingTop: BRAND.spacing.sm, paddingBottom: BRAND.spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  scroll: { paddingVertical: BRAND.spacing.md },
  group: { gap: BRAND.spacing.sm, marginBottom: BRAND.spacing.md },
  intro: { borderRadius: BRAND.radius.card, padding: BRAND.spacing.lg, gap: BRAND.spacing.md, marginBottom: BRAND.spacing.md },
  icon: {
    width: 46, height: 46, borderRadius: 16, alignItems: "center", justifyContent: "center",
  },
  settingsButton: {
    width: BRAND.touchTarget, height: BRAND.touchTarget, borderRadius: BRAND.radius.pill,
    alignItems: "center", justifyContent: "center",
  },
  actions: { flexDirection: "row", alignItems: "center", gap: BRAND.spacing.sm, marginLeft: "auto" },
  prompt: {
    minHeight: BRAND.touchTarget, borderWidth: 1, borderRadius: BRAND.radius.input,
    padding: BRAND.spacing.sm, paddingHorizontal: BRAND.spacing.md, gap: BRAND.spacing.sm,
    flexDirection: "row", alignItems: "center",
  },
  message: {
    maxWidth: "96%", padding: BRAND.spacing.md, borderRadius: BRAND.radius.input,
    gap: BRAND.spacing.xs, marginBottom: BRAND.spacing.sm,
  },
  thinking: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: BRAND.spacing.sm },
  composer: {
    paddingTop: BRAND.spacing.sm, paddingBottom: BRAND.spacing.sm,
    gap: BRAND.spacing.xs, borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: BRAND.spacing.sm },
  input: {
    flex: 1, minHeight: BRAND.touchTarget, maxHeight: 112,
    borderWidth: 1, borderRadius: BRAND.radius.input, paddingHorizontal: BRAND.spacing.md, paddingVertical: 10,
  },
  send: {
    width: BRAND.touchTarget, height: BRAND.touchTarget, borderRadius: BRAND.radius.input,
    alignItems: "center", justifyContent: "center",
  },
});
