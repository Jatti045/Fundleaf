/**
 * Notification onboarding and Profile preference tests.
 *
 * Covers the one-time, optional notification prompt shown after account
 * creation: it appears only when the signup flag is pending, enabling requests
 * permission and schedules reminders on grant, declining leaves reminders off
 * with a friendly message, and the flag is always cleared so the prompt is
 * never shown again.
 */

/// <reference types="jest" />

import React from "react";
import renderer from "react-test-renderer";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AlertProvider, useThemedAlert } from "@/utils/themedAlert";
import { Switch, Text, TouchableOpacity } from "react-native";
import NotificationOnboardingModal from "@/components/onboarding/NotificationOnboardingModal";
import NotificationsCard from "@/components/profile/NotificationsCard";
import { useProfileNotifications } from "@/hooks/profile/useProfileNotifications";
import { useNotificationOnboarding } from "@/hooks/useNotificationOnboarding";
import notificationReducer, {
  setBillRemindersEnabled,
  setPurchaseRemindersEnabled,
} from "@/store/slices/notificationSlice";
import userReducer from "@/store/slices/userSlice";
import themeReducer from "@/store/slices/themeSlice";
import {
  NOTIFICATION_ONBOARDING_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
} from "@/constants/notifications";
import {
  __getScheduled,
  __resetNotifications,
  __setPermissions,
} from "../../__mocks__/expo-notifications";

let tree: renderer.ReactTestRenderer;

function setup({ remindersEnabled = true } = {}) {
  const store = configureStore({
    reducer: {
      user: userReducer,
      notifications: notificationReducer,
      theme: themeReducer,
    },
    preloadedState: {
      user: {
        ...(userReducer(undefined, { type: "__init" }) as unknown as object),
        isAuthenticated: true,
      } as never,
      notifications: notificationReducer(undefined, {
        type: "__init",
      }) as never,
      theme: themeReducer(undefined, { type: "__init" }) as never,
    },
  });
  store.dispatch(setPurchaseRemindersEnabled(remindersEnabled));
  store.dispatch(setBillRemindersEnabled(remindersEnabled));

  function Harness() {
    const onboarding = useNotificationOnboarding();
    const { showAlert } = useThemedAlert();
    const settings = useProfileNotifications(showAlert);
    return (
      <>
        <NotificationOnboardingModal
          visible={onboarding.visible}
          onEnable={onboarding.handleEnable}
          onDecline={onboarding.handleDecline}
        />
        <NotificationsCard
          purchaseRemindersEnabled={settings.purchaseRemindersEnabled}
          billRemindersEnabled={settings.billRemindersEnabled}
          notificationPermissionDenied={settings.notificationPermissionDenied}
          onTogglePurchaseReminders={settings.handleTogglePurchaseReminders}
          onToggleBillReminders={settings.handleToggleBillReminders}
          onOpenSettings={settings.openNotificationSettings}
        />
      </>
    );
  }

  renderer.act(() => {
    tree = renderer.create(
      <Provider store={store}>
        <AlertProvider>
          <Harness />
        </AlertProvider>
      </Provider>,
    );
  });

  return store;
}

/** Lets pending microtasks (async flag reads) settle. */
const flush = async () => {
  await renderer.act(async () => {});
};

function onboardingButton(label: string) {
  return tree.root.findAllByType(TouchableOpacity).find((button) =>
    button.findAllByType(Text).some((text) => text.props.children === label),
  );
}

function reminderSwitch(label: string) {
  return tree.root.findAllByType(Switch).find(
    (control) => control.props.accessibilityLabel === label,
  )!;
}

async function savedPreferences() {
  const raw = await AsyncStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
  return JSON.parse(raw ?? "{}");
}

function renderedText(matches: string) {
  return (Text as jest.Mock).mock.calls.some((call) => {
    const children = call[0]?.children;
    const text = Array.isArray(children)
      ? children.join("")
      : String(children ?? "");
    return text.includes(matches);
  });
}

beforeEach(async () => {
  __resetNotifications();
  (Text as jest.Mock).mockClear();
  await AsyncStorage.clear();
});

afterEach(() => {
  renderer.act(() => tree.unmount());
});

describe("Notification onboarding", () => {
  it("shows the prompt when the signup flag is pending", async () => {
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    setup();
    await flush();
    expect(onboardingButton("Not now")).toBeDefined();
  });

  it("does not show the prompt without the pending flag", async () => {
    setup();
    await flush();
    expect(onboardingButton("Not now")).toBeUndefined();
  });

  it("enables both reminders and clears the flag when permission is granted", async () => {
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    setup({ remindersEnabled: false });
    await flush();

    await renderer.act(async () => {
      await onboardingButton("Enable notifications")!.props.onPress();
    });

    expect(reminderSwitch("Purchase reminders").props.value).toBe(true);
    expect(reminderSwitch("Upcoming bill reminders").props.value).toBe(true);
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: true,
      billRemindersEnabled: true,
    });
    expect(
      await AsyncStorage.getItem(NOTIFICATION_ONBOARDING_STORAGE_KEY),
    ).toBeNull();
    expect(onboardingButton("Not now")).toBeUndefined();
    expect(__getScheduled().length).toBeGreaterThan(0);
  });

  it("keeps both reminders off when the device denies permission", async () => {
    __setPermissions({ granted: false, status: "denied", canAskAgain: false });
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    const store = setup();
    await flush();

    await renderer.act(async () => {
      await onboardingButton("Enable notifications")!.props.onPress();
    });

    expect(store.getState().notifications).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: false,
      permissionStatus: "denied",
    });
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: false,
    });
    expect(
      await AsyncStorage.getItem(NOTIFICATION_ONBOARDING_STORAGE_KEY),
    ).toBeNull();
    expect(onboardingButton("Not now")).toBeUndefined();
    expect(__getScheduled()).toHaveLength(0);
  });

  it("shows both reminders off after declining and preserves the bill choice when changing purchases", async () => {
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    setup();
    await flush();

    await renderer.act(async () => {
      await onboardingButton("Not now")!.props.onPress();
    });

    expect(reminderSwitch("Purchase reminders").props.value).toBe(false);
    expect(reminderSwitch("Upcoming bill reminders").props.value).toBe(false);
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: false,
    });
    expect(
      await AsyncStorage.getItem(NOTIFICATION_ONBOARDING_STORAGE_KEY),
    ).toBeNull();
    expect(onboardingButton("Not now")).toBeUndefined();
    expect(renderedText("No problem")).toBe(true);
    expect(__getScheduled()).toHaveLength(0);

    await renderer.act(async () => {
      await reminderSwitch("Purchase reminders").props.onValueChange(true);
    });

    expect(reminderSwitch("Purchase reminders").props.value).toBe(true);
    expect(reminderSwitch("Upcoming bill reminders").props.value).toBe(false);
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: true,
      billRemindersEnabled: false,
    });
  });
});
