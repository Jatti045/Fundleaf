/**
 * Profile hook and route integration tests.
 *
 * Regression coverage for "refreshing Profile navigates back to Home": the
 * refresh handler must revalidate server-backed Profile data WITHOUT re-running
 * the boot-time session-restoration thunk, so the global auth loading flag
 * never flips and the authenticated session/route is never disturbed.
 */

/// <reference types="jest" />

import React from "react";
import { Modal, Text, TouchableOpacity } from "react-native";
import renderer from "react-test-renderer";
import { Provider } from "react-redux";
import { configureTestStore as configureStore } from "@/testUtils/configureTestStore";
import { AlertProvider } from "@/utils/themedAlert";
import { userAPI } from "@/api/user";
import { plaidAPI } from "@/api/plaid";
import { router } from "expo-router";
import { useProfile } from "@/hooks/profile/useProfile";
import ProfileScreen from "@/app/(tabs)/profile";
import { plaidNativeBankLink } from "@/features/banking/plaidNativeBankLink";
import userReducer, {
  loginUser,
  resetUserState,
  uploadProfilePicture,
} from "@/store/slices/userSlice";
import { pickProfileImage } from "@/utils/profile/profileService";
import themeReducer from "@/store/slices/themeSlice";
import calendarReducer, { setMonthYear } from "@/store/slices/calendarSlice";
import plaidReducer from "@/store/slices/plaidSlice";
import notificationReducer from "@/store/slices/notificationSlice";
import api from "@/store/api/apiSlice";
import { clearRatesCache } from "@/utils/currencyConverter";
import type { IUser } from "@/types/user/types";

jest.mock("@/api/user", () => ({
  userAPI: {
    login: jest.fn(),
    signup: jest.fn(),
    logout: jest.fn(),
    deleteAccount: jest.fn(),
    getStoredToken: jest.fn(),
    getStoredUser: jest.fn(),
    getMonthlyIncome: jest.fn(),
    uploadProfilePictureById: jest.fn(),
    deleteProfilePictureById: jest.fn(),
    changePassword: jest.fn(),
    hasAnyTransactions: jest.fn(),
    updateCurrency: jest.fn(),
    updateMonthlyIncome: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    googleAuth: jest.fn(),
  },
}));

jest.mock("@/api/plaid", () => {
  const plaidAPI = {
    fetchItems: jest.fn(),
    fetchConnectionCapability: jest.fn(),
    createLinkToken: jest.fn(),
    createUpdateLinkToken: jest.fn(),
    reauthComplete: jest.fn(),
    triggerManualSync: jest.fn(),
    exchangePublicToken: jest.fn(),
    disconnectItem: jest.fn(),
  };
  return {
    __esModule: true,
    plaidAPI,
    default: plaidAPI,
  };
});

jest.mock("@/features/banking/plaidNativeBankLink", () => ({
  plaidNativeBankLink: { prepare: jest.fn() },
}));

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
  },
}));

jest.mock("expo-constants", () => ({ expoConfig: {} }));
jest.mock("@/components/buddy/BuddyProfileSettings", () => () => null);
jest.mock("expo-image-picker", () => ({}));

jest.mock("@/utils/profile/profileService", () => ({
  ...jest.requireActual("@/utils/profile/profileService"),
  pickProfileImage: jest.fn(),
  persistTheme: jest.fn(),
}));

jest.mock("@/utils/notifications/permissions", () => ({
  getPermissionStatus: jest.fn(),
  requestPermission: jest.fn(),
  ensureAndroidChannel: jest.fn(),
}));

jest.mock("@/utils/currencyConverter", () => ({
  clearRatesCache: jest.fn(),
}));

const mockedGetMonthlyIncome = userAPI.getMonthlyIncome as jest.Mock;
const mockedFetchItems = (plaidAPI as any).fetchItems as jest.Mock;
const mockedCapability = jest.mocked(plaidAPI.fetchConnectionCapability);
const mockedCreateLink = jest.mocked(plaidAPI.createLinkToken);
const mockedExchange = jest.mocked(plaidAPI.exchangePublicToken);
const mockedRouterPush = router.push as jest.Mock;
const mockedRouterReplace = router.replace as jest.Mock;

type Profile = ReturnType<typeof useProfile>;

const user: IUser = {
  id: "u1",
  username: "Test User",
  email: "user@test.com",
  currency: "USD",
};

function makeStore() {
  return configureStore({
    reducer: {
      user: userReducer,
      theme: themeReducer,
      calendar: calendarReducer,
      plaid: plaidReducer,
      notifications: notificationReducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (gDM) => gDM().concat(api.middleware),
  });
}

function setup(options?: { screen: true; previousError?: string }) {
  const store = makeStore();
  // Authenticate the session exactly as a completed login would.
  renderer.act(() => {
    store.dispatch(
      loginUser.fulfilled({ user, token: "tok" }, "req-1", {
        email: "user@test.com",
        password: "secret1",
      }),
    );
    if (options?.previousError) {
      store.dispatch(
        uploadProfilePicture.rejected(
          null,
          "previous-upload",
          { userId: user.id, imageFile: {} },
          options.previousError,
        ),
      );
    }
  });

  const captured: { current: Profile | null } = { current: null };
  function Harness() {
    captured.current = useProfile();
    return null;
  }

  let tree!: ReturnType<typeof renderer.create>;
  renderer.act(() => {
    tree = renderer.create(
      <Provider store={store}>
        <AlertProvider>
          {options?.screen ? <ProfileScreen /> : <Harness />}
        </AlertProvider>
      </Provider>,
    );
  });

  return { captured, store, tree };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Resolves on demand, with a safety timeout so an unresolved gate can never wedge the suite. */
function gatedResponse(value: any, safetyMs = 500) {
  let resolveNow!: (v: any) => void;
  const timer = setTimeout(() => resolveNow(value), safetyMs);
  const promise = new Promise<any>((res) => {
    resolveNow = (v: any) => {
      clearTimeout(timer);
      res(v);
    };
  });
  return { promise, resolve: resolveNow };
}

beforeEach(() => {
  mockedGetMonthlyIncome.mockReset();
  mockedFetchItems.mockReset();
  mockedCapability.mockReset().mockResolvedValue({ canConnectBank: false });
  mockedCreateLink.mockReset();
  mockedExchange.mockReset();
  jest.mocked(plaidNativeBankLink.prepare).mockReset().mockReturnValue({ open: jest.fn() });
  mockedRouterPush.mockReset();
  mockedRouterReplace.mockReset();
  (userAPI.getStoredToken as jest.Mock).mockReset();
  (userAPI.getStoredUser as jest.Mock).mockReset();
  (userAPI.hasAnyTransactions as jest.Mock).mockReset();
  (userAPI.updateCurrency as jest.Mock).mockReset();
  (clearRatesCache as jest.Mock).mockReset();
  // Mount effects default: some existing data so refresh deltas are visible.
  mockedGetMonthlyIncome.mockResolvedValue({
    data: { monthlyIncome: 3000, actualMonthlyIncome: 2900 },
  });
  mockedFetchItems.mockResolvedValue({ data: { items: [] } });
});

describe("Profile action alerts", () => {
  const visibleAlerts = (tree: renderer.ReactTestRenderer) =>
    tree.root.findAllByType(Modal).filter((modal) => modal.props.visible);

  const alertText = (tree: renderer.ReactTestRenderer) => {
    const alerts = visibleAlerts(tree);
    expect(alerts).toHaveLength(1);
    return alerts[0].findAllByType(Text).map((node) => node.props.children);
  };

  const button = (scope: renderer.ReactTestInstance, label: string) =>
    scope.findAllByType(TouchableOpacity).find(
      (node) => node.props.accessibilityLabel === label,
    )!;

  async function confirmAccountDeletion(tree: renderer.ReactTestRenderer) {
    await renderer.act(flush);
    jest.useFakeTimers();
    try {
      renderer.act(() => button(tree.root, "Delete Account").props.onPress());
      expect(alertText(tree)).toContain("Confirm Delete Account");
      expect(userAPI.deleteAccount).not.toHaveBeenCalled();

      renderer.act(() => {
        button(visibleAlerts(tree)[0], "Delete").props.onPress();
        jest.advanceTimersByTime(400);
      });
      expect(alertText(tree)).toContain("Delete Account");
      expect(userAPI.deleteAccount).not.toHaveBeenCalled();

      await renderer.act(async () =>
        button(visibleAlerts(tree)[0], "Delete").props.onPress(),
      );
      expect(userAPI.deleteAccount).toHaveBeenCalledTimes(1);
      expect(userAPI.deleteAccount).toHaveBeenCalledWith(user.id);
    } finally {
      jest.useRealTimers();
    }
  }

  it.each([false, true])(
    "leaves navigation to the root after deletion (revocation unconfirmed: %s)",
    async (buddyRevocationUnconfirmed) => {
      const { tree, store } = setup({ screen: true });
      jest.mocked(userAPI.deleteAccount).mockReset().mockImplementationOnce(async () => {
        // The API adapter resets the issuing session before returning success.
        store.dispatch(resetUserState());
        return { success: true, message: "", data: user, buddyRevocationUnconfirmed };
      });
      try {
        await confirmAccountDeletion(tree);
        expect(store.getState().user.isAuthenticated).toBe(false);
        expect(mockedRouterPush).not.toHaveBeenCalled();
        expect(mockedRouterReplace).not.toHaveBeenCalled();
        if (buddyRevocationUnconfirmed) {
          expect(alertText(tree)).toEqual([
            "Account Deleted",
            "Your Fundleaf account is deleted. ChatGPT revocation could not be confirmed. You can remove Fundleaf in ChatGPT settings.",
            "Done",
            "Open ChatGPT settings",
          ]);
        } else {
          expect(alertText(tree)).toEqual([
            "Account Deleted",
            "Your account has been deleted successfully.",
            "OK",
          ]);
        }
      } finally {
        renderer.act(() => tree.unmount());
      }
    },
  );

  it("keeps the session and displays the deletion error on rejection", async () => {
    const { tree, store } = setup({ screen: true });
    jest.mocked(userAPI.deleteAccount).mockReset()
      .mockRejectedValueOnce(new Error("Deletion unavailable"));
    try {
      await confirmAccountDeletion(tree);
      expect(store.getState().user.isAuthenticated).toBe(true);
      expect(alertText(tree)).toEqual(["Deletion Failed", "Deletion unavailable", "OK"]);
      expect(mockedRouterPush).not.toHaveBeenCalled();
      expect(mockedRouterReplace).not.toHaveBeenCalled();
    } finally {
      renderer.act(() => tree.unmount());
    }
  });

  it("opens without replaying an earlier user error", async () => {
    const { tree, store } = setup({
      screen: true,
      previousError: "Earlier upload failed",
    });
    try {
      await renderer.act(flush);
      expect(store.getState().user.error).toBe("Earlier upload failed");
      expect(visibleAlerts(tree)).toHaveLength(0);
    } finally {
      renderer.act(() => tree.unmount());
    }
  });

  it("keeps the upload failure alert contextual and dismissible", async () => {
    jest.mocked(pickProfileImage).mockResolvedValueOnce({
      uri: "file:///synthetic-avatar.jpg",
      type: "image/jpeg",
      name: "avatar.jpg",
    });
    jest.mocked(userAPI.uploadProfilePictureById)
      .mockRejectedValueOnce(new Error("Upload unavailable"));
    const { tree, store } = setup({ screen: true });
    try {
      await renderer.act(async () =>
        button(tree.root, "Change profile picture").props.onPress(),
      );
      expect(store.getState().user.error).toBe("Upload unavailable");
      expect(alertText(tree)).toEqual(["Upload Failed", "Upload unavailable", "OK"]);
      renderer.act(() => button(visibleAlerts(tree)[0], "OK").props.onPress());
      expect(visibleAlerts(tree)).toHaveLength(0);
    } finally {
      renderer.act(() => tree.unmount());
    }
  });

  it("shows an error when a confirmed sign-out fails", async () => {
    jest.mocked(userAPI.logout)
      .mockRejectedValueOnce(new Error("Sign-out unavailable"));
    const { tree } = setup({ screen: true });
    try {
      await renderer.act(flush);
      renderer.act(() => button(tree.root, "Log Out").props.onPress());
      await renderer.act(async () =>
        button(visibleAlerts(tree)[0], "Log Out").props.onPress(),
      );
      expect(alertText(tree)).toEqual(["Error", "Sign-out unavailable", "OK"]);
    } finally {
      renderer.act(() => tree.unmount());
    }
  });
});

describe("new bank linking capability", () => {
  it.each([false, true])("gates linking while loading and when the server returns %s", async (allowed) => {
    const gate = gatedResponse({ canConnectBank: allowed });
    mockedCapability.mockReturnValue(gate.promise);
    const { captured, tree } = setup();

    expect(captured.current!.canConnectBank).toBe(false);
    await captured.current!.handleLinkBank();
    expect(mockedCreateLink).not.toHaveBeenCalled();

    await renderer.act(async () => { gate.resolve({ canConnectBank: allowed }); });
    expect(captured.current!.canConnectBank).toBe(allowed);
    renderer.act(() => tree.unmount());
  });

  it("keeps linking unavailable when the capability request fails", async () => {
    mockedCapability.mockRejectedValueOnce(new Error("Offline"));
    const { captured, tree } = setup();
    await renderer.act(flush);
    expect(captured.current!.canConnectBank).toBe(false);
    await captured.current!.handleLinkBank();
    expect(mockedCreateLink).not.toHaveBeenCalled();
    renderer.act(() => tree.unmount());
  });

  it.each(["link token", "token exchange"])("shows the private-linking message after a 403 during %s", async (step) => {
    mockedCapability.mockResolvedValueOnce({ canConnectBank: true });
    const forbidden = Object.assign(new Error("Forbidden"), { status: 403 });
    if (step === "link token") {
      mockedCreateLink.mockRejectedValueOnce(forbidden);
    } else {
      mockedCreateLink.mockResolvedValueOnce({ success: true, message: "", data: { linkToken: "link-test" } });
      mockedExchange.mockRejectedValueOnce(forbidden);
      jest.mocked(plaidNativeBankLink.prepare).mockReturnValueOnce({
        open: async (_token, callbacks) => { await callbacks.success("public-test"); },
      });
    }

    const { captured, tree } = setup();
    await renderer.act(flush);
    expect(captured.current!.canConnectBank).toBe(true);
    await renderer.act(async () => { await captured.current!.handleLinkBank(); });
    expect(captured.current!.canConnectBank).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain("Bank linking is currently private.");
    renderer.act(() => tree.unmount());
  });
});

describe("useProfile refresh", () => {
  it("revalidates server-backed Profile data without touching the session store", async () => {
    const { captured, store } = setup();

    mockedGetMonthlyIncome.mockResolvedValue({
      data: { monthlyIncome: 5200, actualMonthlyIncome: 4980 },
    });
    mockedFetchItems.mockResolvedValue({
      data: { items: [{ id: "p-1", institutionName: "Acme Bank" }] },
    });

    await renderer.act(async () => {
      await captured.current!.onRefresh();
      await flush();
    });

    // The boot-time session restoration is never re-run by a refresh.
    expect(userAPI.getStoredToken).not.toHaveBeenCalled();
    expect(userAPI.getStoredUser).not.toHaveBeenCalled();

    // The authenticated session in Redux is untouched.
    expect(store.getState().user.isLoading).toBe(false);
    expect(store.getState().user.isAuthenticated).toBe(true);
    expect(store.getState().user.user?.id).toBe("u1");

    // Server-backed Profile data refreshed in place, with no navigation.
    expect(captured.current!.monthlyIncomeInput).toBe("5200");
    expect(captured.current!.actualMonthlyIncome).toBe(4980);
    expect(captured.current!.plaidItems).toEqual([
      { id: "p-1", institutionName: "Acme Bank" },
    ]);
    expect(captured.current!.refreshing).toBe(false);
    expect(mockedRouterPush).not.toHaveBeenCalled();
    expect(mockedRouterReplace).not.toHaveBeenCalled();
  });

  it("does not flip the global auth loading flag while a refresh is in flight", async () => {
    const { captured, store } = setup();

    const gate = gatedResponse({
      data: { monthlyIncome: 6400, actualMonthlyIncome: 6100 },
    });
    mockedGetMonthlyIncome.mockReturnValue(gate.promise);

    let inFlight: Promise<void> | undefined;
    renderer.act(() => {
      inFlight = captured.current!.onRefresh();
    });

    // While the refresh is pending, the session-restore flag used by the
    // root layout's splash gate must stay off — otherwise an authenticated
    // user would be bounced to Home.
    expect(store.getState().user.isLoading).toBe(false);
    expect(store.getState().user.isAuthenticated).toBe(true);

    await renderer.act(async () => {
      gate.resolve({
        data: { monthlyIncome: 6400, actualMonthlyIncome: 6100 },
      });
      await inFlight;
      await flush();
    });
    expect(store.getState().user.isLoading).toBe(false);
    expect(store.getState().user.isAuthenticated).toBe(true);
    expect(captured.current!.refreshing).toBe(false);
    expect(captured.current!.monthlyIncomeInput).toBe("6400");
    expect(mockedRouterPush).not.toHaveBeenCalled();
  });
});

describe("useProfile currency change", () => {
  it("locks currency change when user has existing transactions", async () => {
    const { captured, store } = setup();
    (userAPI.hasAnyTransactions as jest.Mock).mockResolvedValue(true);

    await renderer.act(async () => {
      captured.current!.handleCurrencySelect("EUR");
      await flush();
    });

    expect(userAPI.hasAnyTransactions).toHaveBeenCalled();
    expect(userAPI.updateCurrency).not.toHaveBeenCalled();
    expect(clearRatesCache).not.toHaveBeenCalled();
    expect(store.getState().user.user?.currency).toBe("USD");
  });

  it("allows currency change, updates user state, clears rates cache, and resets RTK Query state when user has no transactions", async () => {
    const { captured, store } = setup();
    (userAPI.hasAnyTransactions as jest.Mock).mockResolvedValue(false);
    (userAPI.updateCurrency as jest.Mock).mockResolvedValue({
      data: { currency: "EUR" },
    });

    // Seed RTK Query cache with query data
    renderer.act(() => {
      store.dispatch(
        api.util.upsertQueryData(
          "getTransactions",
          { currentMonth: 3, currentYear: 2026, limit: 20 },
          {
            data: [],
            page: 1,
            totalPages: 1,
            totalElements: 0,
          } as any,
        ),
      );
    });

    expect(Object.keys(store.getState().api.queries).length).toBeGreaterThan(0);

    await renderer.act(async () => {
      captured.current!.handleCurrencySelect("EUR");
      await flush();
    });

    expect(userAPI.hasAnyTransactions).toHaveBeenCalled();
    expect(userAPI.updateCurrency).toHaveBeenCalledWith("EUR");
    expect(clearRatesCache).toHaveBeenCalled();
    expect(store.getState().user.user?.currency).toBe("EUR");
    // resetApiState must have wiped the RTK Query cache
    expect(Object.keys(store.getState().api.queries).length).toBe(0);
  });

  it("ignores selection if same currency is selected", async () => {
    const { captured } = setup();

    await renderer.act(async () => {
      captured.current!.handleCurrencySelect("USD");
      await flush();
    });

    expect(userAPI.hasAnyTransactions).not.toHaveBeenCalled();
    expect(userAPI.updateCurrency).not.toHaveBeenCalled();
  });
});

describe("Profile financial reporting states", () => {
  it("failed initial income load is unavailable rather than recorded zero", async () => {
    mockedGetMonthlyIncome.mockRejectedValue(new Error("unavailable"));
    const { captured } = setup();
    await renderer.act(async () => { await flush(); });
    expect(captured.current!.actualMonthlyIncome).toBeNull();
    expect(captured.current!.monthlyIncomeError).toBe(true);
    mockedGetMonthlyIncome.mockResolvedValue({ data: { monthlyIncome: 0, actualMonthlyIncome: 0 } });
    await renderer.act(async () => { await captured.current!.onRefresh(); });
    expect(captured.current!.actualMonthlyIncome).toBe(0);
    expect(captured.current!.monthlyIncomeError).toBe(false);
  });
  it("failed refresh retains known income with an explicit error state", async () => {
    const { captured } = setup();
    await renderer.act(async () => { await flush(); });
    mockedGetMonthlyIncome.mockRejectedValue(new Error("unavailable"));
    await renderer.act(async () => { await captured.current!.onRefresh(); });
    expect(captured.current!.actualMonthlyIncome).toBe(2900);
    expect(captured.current!.monthlyIncomeError).toBe(true);
  });
  it("a late response cannot replace another selected month's income", async () => {
    const old = gatedResponse({ data: { monthlyIncome: 1000, actualMonthlyIncome: 1000 } });
    mockedGetMonthlyIncome.mockReturnValueOnce(old.promise);
    const { captured, store } = setup();
    mockedGetMonthlyIncome.mockResolvedValue({ data: { monthlyIncome: 5000, actualMonthlyIncome: 5000 } });
    await renderer.act(async () => { store.dispatch(setMonthYear({ month: 1, year: 2026 })); await flush(); });
    expect(captured.current!.actualMonthlyIncome).toBe(5000);
    await renderer.act(async () => { old.resolve({ data: { monthlyIncome: 1000, actualMonthlyIncome: 1000 } }); await flush(); });
    expect(captured.current!.actualMonthlyIncome).toBe(5000);
  });
});


it("persists all appearance preferences without showing a confirmation", async () => {
  const { captured, store, tree } = setup();
  await renderer.act(async () => { await flush(); });
  expect(captured.current!.selectedTheme).toBe("System");
  for (const name of ["Dark", "Light", "System"] as const) {
    await renderer.act(async () => { await captured.current!.handleThemeSelect(name); });
    expect(store.getState().theme.selectedTheme).toBe(name);
    expect(captured.current!.selectedTheme).toBe(name);
    expect(require("@/utils/profile/profileService").persistTheme).toHaveBeenLastCalledWith(name);
    expect(tree.root.findAllByType(Modal).some((modal) => modal.props.visible)).toBe(false);
  }
});

it("failed bank refresh keeps known connections and retry recovers", async () => {
  mockedFetchItems.mockResolvedValue({ data: { items: [{id:"bank-1",institutionName:"Test bank"}] } });
  const { captured } = setup();
  await renderer.act(async () => { await flush(); });
  mockedFetchItems.mockRejectedValueOnce(new Error("offline"));
  await renderer.act(async () => { await captured.current!.retryItems(); });
  expect(captured.current!.itemsError).toBe(true);
  expect(captured.current!.plaidItems[0].id).toBe("bank-1");
  mockedFetchItems.mockResolvedValue({data:{items:[]}});
  await renderer.act(async () => { await captured.current!.retryItems(); });
  expect(captured.current!.itemsError).toBe(false);
  expect(captured.current!.plaidItems).toEqual([]);
});
