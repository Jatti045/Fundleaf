import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import BrandButton from "@/components/brand/BrandButton";
import FundleafLoader from "@/components/brand/FundleafLoader";
import ThemedSwitch from "@/components/global/ThemedSwitch";
import ProfileSectionHeader from "@/components/profile/ProfileSectionHeader";
import FundleafSheet from "@/components/sheets/FundleafSheet";
import { BRAND, TYPE } from "@/constants/ThemePalettes";
import { useBuddySession } from "@/features/buddy/BuddySession";
import { CHATGPT_USAGE_URL } from "@/features/buddy/config";
import { useTheme } from "@/hooks/useRedux";
import { BuddyAction, BuddyFeedback, useBuddyLinks } from "./BuddyFeedback";

import { DeviceControls, KeyControls, ProviderPicker, PROVIDERS } from "./BuddyProviders";

type Icon = React.ComponentProps<typeof Feather>["name"];
const STATUS = {
  connected: "Connected",
  disconnected: "Not connected",
  plan_required: "Permission needed",
  reconnect: "Reconnect required",
  ineligible: "Check eligibility",
} as const;

function SettingRow({ title, icon, detail, expanded, onPress, trailing }: {
  title: string;
  icon: Icon;
  detail?: string;
  expanded?: boolean;
  onPress?: () => void;
  trailing?: React.ReactNode;
}) {
  const { THEME } = useTheme();
  const contents = (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: THEME.subtleSurface }]}>
        <Feather name={icon} size={18} color={THEME.primary} accessible={false} />
      </View>
      <View style={styles.copy}>
        <Text style={[TYPE.label, { color: THEME.textPrimary }]}>{title}</Text>
        {detail && <Text style={[TYPE.caption, { color: THEME.textSecondary }]}>{detail}</Text>}
      </View>
      {trailing}
      {onPress && <Feather name={expanded === undefined ? "chevron-right" : expanded ? "chevron-up" : "chevron-down"}
        size={17} color={THEME.textSecondary} accessible={false} />}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail}
      accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? THEME.surfaceHover : "transparent" })}>
      {contents}
    </Pressable>
  ) : contents;
}

type Buddy = NonNullable<ReturnType<typeof useBuddySession>>;

function AccountControls({ buddy, openLink }: { buddy: Buddy; openLink: (url: string) => void }) {
  const { THEME } = useTheme();
  const { connection, actions, operation } = buddy;
  const connected = connection?.status === "connected";
  return (
    <View style={styles.details}>
      {connection?.email && (
        <Text selectable style={[TYPE.body, { color: THEME.textPrimary }]}>{connection.email}</Text>
      )}
      {!connected && (connection ? (
        <BrandButton label={connection.status === "disconnected" ? "Continue with ChatGPT" : "Restore ChatGPT connection"}
          disabled={!actions.connect} loading={operation === "connecting"} loadingLabel="Waiting for ChatGPT…"
          onPress={() => void buddy.connect()} />
      ) : operation === "loading" ? (
        <FundleafLoader color={THEME.primary} accessibilityLabel="Checking ChatGPT connection" />
      ) : <BuddyAction label="Retry connection check" disabled={!actions.retryConnection} onPress={() => void buddy.reload()} />)}
      {!!connection?.accounts.length && (
        <>
          {connection.accounts.length > 1 && <Text style={[TYPE.label, { color: THEME.textPrimary }]}>Switch account</Text>}
          {connection.accounts.length > 1 && connection.accounts.map((account, index) => (
            <BuddyAction key={account.id} label={`${account.email ?? "ChatGPT account"} · Connection ${index + 1}`}
              disabled={!actions.switchAccount || account.id === connection.accountId}
              onPress={() => void buddy.selectAccount(account.id)} />
          ))}
          <BuddyAction label="Add ChatGPT account" disabled={!actions.connect} onPress={() => void buddy.connect(true)} />
          <BuddyAction label="Manage ChatGPT usage" link onPress={() => openLink(CHATGPT_USAGE_URL)} />
          {connection.status !== "disconnected" && (
            <BuddyAction label="Disconnect" disabled={!actions.disconnect} onPress={() => void buddy.disconnect()} />
          )}
        </>
      )}
      {operation === "connecting" && <BuddyAction label="Cancel connection" onPress={buddy.cancel} />}
    </View>
  );
}

function ModelControls({ buddy }: { buddy: Buddy }) {
  const { THEME } = useTheme();
  if (buddy.connection?.status !== "connected") {
    return <Text style={[TYPE.body, { color: THEME.textSecondary }]}>Connect a provider to see available models.</Text>;
  }
  if (buddy.operation === "models") {
    return <FundleafLoader color={THEME.primary} accessibilityLabel="Checking available models" />;
  }
  return (
    <View style={styles.details}>
      {buddy.models.map(option => {
        const checked = option.id === buddy.model;
        return (
          <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.label}
            accessibilityState={{ checked, disabled: !buddy.actions.selectModel }} disabled={!buddy.actions.selectModel}
            onPress={() => void buddy.setModel(option.id)}
            style={({ pressed }) => [styles.model, { backgroundColor: checked || pressed ? THEME.accentSurface : THEME.subtleSurface }]}>
            <Text style={[TYPE.body, styles.copy, { color: THEME.textPrimary }]}>{option.label}</Text>
            {checked && <Feather name="check" size={17} color={THEME.primary} accessible={false} />}
          </Pressable>
        );
      })}
      {!buddy.models.length && (
        <Text style={[TYPE.body, { color: THEME.textSecondary }]}>No models are available. Refresh to check again.</Text>
      )}
      <BuddyAction label="Refresh models" disabled={!buddy.actions.refreshModels} onPress={() => void buddy.refreshModels()} />
    </View>
  );
}

export default function BuddyProfileSettings() {
  const { THEME } = useTheme();
  const buddy = useBuddySession();
  const links = useBuddyLinks();
  const [privacy, setPrivacy] = useState(false);
  const [sheet, setSheet] = useState<"provider" | "account" | "model" | null>(null);
  const closeSheet = () => setSheet(null);

  if (!buddy) return (
    <View style={styles.container}>
      <ProfileSectionHeader title="Finance Buddy" />
      <Text style={[TYPE.body, { color: THEME.textSecondary }]}>Use a native Fundleaf build to use Finance Buddy.</Text>
    </View>
  );

  const { mode } = buddy;
  const local = mode === "device";
  const { label } = PROVIDERS[mode];
  const policy = local ? undefined : PROVIDERS[mode].privacy;
  const account = mode === "chatgpt" ? "ChatGPT account" : label + " API key";
  const status = buddy.connection?.status;
  const checkingConnection = buddy.operation === "loading";
  const modelLabel = buddy.models.find(({ id }) => id === buddy.model)?.label;
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.border };
  return (
    <View style={styles.container}>
      <ProfileSectionHeader title="Finance Buddy" />
      <View style={[styles.panel, { backgroundColor: THEME.surface, borderColor: THEME.border }]}>
        <SettingRow title="AI provider" icon="layers" onPress={() => setSheet("provider")}
          detail={!buddy.connection ? "Choose a provider" : local ? "On device · Gemma 4 E2B" : mode === "chatgpt" ? "ChatGPT · Plan" : label + " · API key"} />
        {local ? (
          <View style={[divider, styles.device]}>
            <DeviceControls buddy={buddy} />
          </View>
        ) : <>
          <View style={divider}>
            <SettingRow title={account} icon={mode === "chatgpt" ? "user" : "key"} onPress={() => setSheet("account")}
              detail={checkingConnection ? "Checking connection…" : status === "connected" && buddy.connection?.email
                ? `Connected · ${buddy.connection.email}` : status ? STATUS[status] : "Connection unavailable"} />
          </View>
          <View style={divider}>
            <SettingRow title="AI model" icon="cpu" onPress={() => setSheet("model")}
              detail={buddy.operation === "models" ? "Checking models…" : modelLabel
                ?? (status === "connected" ? buddy.models.length ? "Choose a model" : "Models unavailable" : "Connect " + label + " first")} />
          </View>
        </>}
        {(!local || status === "connected") && <View style={divider}>
          <SettingRow title={local ? "Use monthly summary" : "Share monthly summary"} icon="shield"
            detail={buddy.sharingPending ? "Saving…" : local ? "Only used on this device" : status === "connected" ? "Sent to " + label + " with each question" : "Connect " + label + " first"}
            trailing={checkingConnection ? <FundleafLoader color={THEME.primary} size="small" /> : (
              <ThemedSwitch accessibilityLabel={local ? "Use monthly summary" : "Share monthly summary"}
                accessibilityHint="Include the current month’s financial summary when sending a question."
                value={buddy.sharing} disabled={!buddy.actions.changeSharing}
                onValueChange={value => void buddy.setSharing(value)} />
            )} />
          {buddy.sharingSaveError && (
            <View style={styles.inline}>
              <Text accessibilityRole="alert" style={[TYPE.caption, { color: THEME.danger }]}>
                {buddy.sharingSaveError === "disable"
                  ? "Your opt-out couldn’t be saved. Sharing is blocked for now, but your previous setting may return after a restart."
                  : "Sharing stayed off because your choice couldn’t be saved. Try again."}
              </Text>
              {buddy.sharingSaveError === "disable" && (
                <BuddyAction label="Retry saving sharing off" disabled={!buddy.actions.retryWithdrawal}
                  onPress={() => void buddy.setSharing(false)} />
              )}
            </View>
          )}
        </View>}
        {policy && <View style={divider}>
          <SettingRow title="Privacy and data sharing" icon="lock" expanded={privacy} onPress={() => setPrivacy(value => !value)} />
          {privacy && <View style={styles.inline}>
            <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
              When you send a question, {label} receives your recent chat and this month’s income, spending, category names,
              and budget totals. Keep account numbers and other private details out of questions.
            </Text>
            <Text style={[TYPE.body, { color: THEME.textSecondary }]}>
              Fundleaf saves your choice on this device for this connection. Turning sharing off stops the current reply
              and clears the chat. {label} may already have received the request.
            </Text>
            <BuddyAction label={(mode === "chatgpt" ? "OpenAI" : label) + " privacy policy"} link onPress={() => links.openLink(policy)} />
          </View>}
        </View>}
      </View>
      {!sheet && <BuddyFeedback buddy={buddy} {...links} />}
      <FundleafSheet visible={sheet === "provider"} onDismiss={closeSheet} title="Choose an AI provider">
        <ProviderPicker buddy={buddy} close={closeSheet} />
      </FundleafSheet>
      <FundleafSheet visible={sheet === "account"} onDismiss={closeSheet} title={"Manage " + account}>
        {mode === "chatgpt" ? <AccountControls buddy={buddy} openLink={links.openLink} />
          : !local && sheet === "account" && <KeyControls key={mode} mode={mode} buddy={buddy} openLink={links.openLink} />}
        <BuddyFeedback buddy={buddy} {...links} />
      </FundleafSheet>
      <FundleafSheet visible={sheet === "model"} onDismiss={closeSheet} title="Choose an AI model">
        <ModelControls buddy={buddy} />
        <BuddyFeedback buddy={buddy} {...links} />
      </FundleafSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: BRAND.spacing.sm },
  manual: { padding: BRAND.spacing.md },
  device: { padding: BRAND.spacing.md },
  panel: { borderRadius: BRAND.radius.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, minWidth: 0, gap: BRAND.spacing.xs },
  row: {
    minHeight: BRAND.touchTarget, flexDirection: "row", alignItems: "center",
    gap: BRAND.spacing.sm + BRAND.spacing.xs, paddingHorizontal: BRAND.spacing.md, paddingVertical: BRAND.spacing.sm,
  },
  icon: { width: 36, height: 36, borderRadius: BRAND.radius.input, alignItems: "center", justifyContent: "center" },
  details: { gap: BRAND.spacing.sm },
  inline: { paddingHorizontal: BRAND.spacing.md, paddingBottom: BRAND.spacing.sm, gap: BRAND.spacing.xs },
  model: {
    minHeight: BRAND.touchTarget, paddingHorizontal: BRAND.spacing.md, paddingVertical: BRAND.spacing.sm,
    borderRadius: BRAND.radius.input, flexDirection: "row", alignItems: "center", gap: BRAND.spacing.sm,
  },
});
