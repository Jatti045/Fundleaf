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
import { AppRoutes } from "@/app/_layout";
import { AlertProvider, useThemedAlert } from "@/utils/themedAlert";
import { AppState, Platform, Switch, Text, TouchableOpacity } from "react-native";
import * as Notifications from "expo-notifications";
import { userAPI } from "@/api/user";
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
  BILL_REMINDER_IDENTIFIER_PREFIX,
  NOTIFICATION_ONBOARDING_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
} from "@/constants/notifications";
import {
  __getScheduled,
  __resetNotifications,
  __setPermissions,
  __setScheduled,
  getPermissionsAsync as mockGetPermissionsAsync,
  requestPermissionsAsync as mockRequestPermissionsAsync,
} from "../../__mocks__/expo-notifications";

jest.mock("expo-router", () => ({
  Stack: Object.assign(
    ({ children }: React.PropsWithChildren) => <>{children}</>,
    { Screen: () => null },
  ),
}));

jest.mock("@/store/api/apiSlice", () => ({
  __esModule: true,
  ...jest.requireActual("@/store/api/apiSlice"),
  useGetRecurringPaymentsQuery: jest.fn(() => ({})),
}));

jest.mock("@/store/api/cachePersistence", () => ({
  apiCachePersistenceMiddleware: {
    middleware: () => (next: (action: unknown) => unknown) => next,
  },
  hydrateApiCache: jest.fn(),
}));

jest.mock("@/api/user", () => ({
  userAPI: {
    getStoredToken: jest.fn(),
    getStoredUser: jest.fn(),
  },
}));

let tree: renderer.ReactTestRenderer;

function setup({ remindersEnabled = true, appEntry = false } = {}) {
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
          {appEntry && <AppRoutes />}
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
  mockGetPermissionsAsync.mockClear();
  mockRequestPermissionsAsync.mockClear();
  jest.mocked(AppState.addEventListener).mockClear();
  (Text as jest.Mock).mockClear();
  await AsyncStorage.clear();
});

afterEach(() => {
  renderer.act(() => tree.unmount());
  jest.restoreAllMocks();
});

describe("Android app-entry reminder sync", () => {
  const undetermined = {
    granted: false,
    status: "undetermined",
    canAskAgain: true,
  };

  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "android");
    jest.mocked(userAPI.getStoredToken).mockResolvedValue("test-token");
    jest.mocked(userAPI.getStoredUser).mockResolvedValue({
      id: "test-user",
      username: "Test User",
      email: "test@example.invalid",
      setupComplete: true,
    });
    __setPermissions(undetermined);
  });

  function saveReminders(billRemindersEnabled: boolean) {
    return AsyncStorage.setItem(
      NOTIFICATION_PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        purchaseRemindersEnabled: false,
        billRemindersEnabled,
        timezone: null,
      }),
    );
  }

  async function returnToForeground() {
    const listener = jest.mocked(AppState.addEventListener).mock.lastCall![1];
    await renderer.act(async () => {
      listener("background");
      listener("active");
    });
  }

  it("honors Not now on foreground sync and still allows enabling purchases", async () => {
    await saveReminders(false);
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    setup({ appEntry: true });
    await flush();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    await renderer.act(async () => {
      await onboardingButton("Not now")!.props.onPress();
    });
    await returnToForeground();

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: false,
    });

    mockRequestPermissionsAsync.mockImplementationOnce(async () => {
      const granted = { ...undetermined, status: "granted", granted: true };
      __setPermissions(granted);
      return granted;
    });
    await renderer.act(async () => {
      await reminderSwitch("Purchase reminders").props.onValueChange(true);
    });

    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: true,
      billRemindersEnabled: false,
    });
    expect(__getScheduled().length).toBeGreaterThan(0);
  });

  it("honors previously saved disabled preferences at entry and refreshes OS status on foreground", async () => {
    await saveReminders(false);
    const store = setup({ appEntry: true });
    await flush();

    expect(Notifications.getPermissionsAsync).toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    __setPermissions({ status: "denied", granted: false });
    const bill = { identifier: `${BILL_REMINDER_IDENTIFIER_PREFIX}stale` };
    __setScheduled([bill]);
    await returnToForeground();

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(__getScheduled()).toHaveLength(0);
    expect(store.getState().notifications.permissionStatus).toBe("denied");
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: false,
    });
  });

  it("honors Not now while a sync that began with reminders on is still reading permission", async () => {
    await saveReminders(true);
    await AsyncStorage.setItem(NOTIFICATION_ONBOARDING_STORAGE_KEY, "1");
    let finishPermissionRead!: (response: typeof undetermined) => void;
    const readingPermission = new Promise<typeof undetermined>((resolve) => {
      finishPermissionRead = resolve;
    });
    mockGetPermissionsAsync.mockReturnValueOnce(readingPermission);
    setup({ appEntry: true });
    await flush();
    expect(Notifications.getPermissionsAsync).toHaveBeenCalled();

    await renderer.act(async () => {
      await onboardingButton("Not now")!.props.onPress();
      finishPermissionRead(undetermined);
    });

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("retains the permission request when an existing bill reminder preference is on", async () => {
    await saveReminders(true);
    setup({ appEntry: true });
    await flush();

    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await savedPreferences()).toMatchObject({
      purchaseRemindersEnabled: false,
      billRemindersEnabled: true,
    });
  });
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
