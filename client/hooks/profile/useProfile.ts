import type { ThemePreference } from "@/types/theme/types";
// ─── useProfile Hook ────────────────────────────────────────────────────────
// Single source of truth for all profile-screen state, side-effects, and
// handler logic.  The profile screen composes dumb sub-components that
// receive slices of this hook's return value as props.

import { useState, useEffect, useCallback, useRef } from "react";
import { Linking } from "react-native";
import { router } from "expo-router";

import {
  useAppDispatch,
  useCalendar,
  useTheme,
  useUser,
} from "@/hooks/useRedux";
import {
  deleteUserAccount,
  logoutUser,
  uploadProfilePicture,
  deleteProfilePicture,
  changePassword,
  updateUserCurrency,
  updateUserMonthlyIncome,
} from "@/store/slices/userSlice";
import { setTheme } from "@/store/slices/themeSlice";
import { userAPI } from "@/api/user";
import { api } from "@/store/api/apiSlice";
import { useBankConnections } from "@/hooks/plaid/useBankConnections";
import { useProfileNotifications } from "./useProfileNotifications";

import { useThemedAlert } from "@/utils/themedAlert";
import { extractErrorMessage } from "@/utils/extractErrorMessage";
import { logger } from "@/utils/logger";
import { clearRatesCache } from "@/utils/currencyConverter";
import { DEFAULT_CURRENCY } from "@/constants/Currencies";
import { pickProfileImage, persistTheme } from "@/utils/profile/profileService";

import { CHATGPT_CONNECTIONS_URL } from "@/features/buddy/config";
import type { SettingsItem } from "@/types/profile/types";
import type { IPlaidItem } from "@/types/plaid/types";

// ─── Return type (explicit so consumers get autocomplete) ───────────────────

export interface UseProfileReturn {
  /** Redux user object */
  user: ReturnType<typeof useUser>;
  /** Theme colours & selected theme name */
  THEME: ReturnType<typeof useTheme>["THEME"];
  selectedTheme: ThemePreference;

  /** Loading / overlay flags */
  uploading: boolean;
  deleting: boolean;
  refreshing: boolean;

  /** Pull-to-refresh callback */
  onRefresh: () => Promise<void>;

  /** Avatar handlers */
  handlePickImage: () => Promise<void>;
  handleDeleteImage: () => void;

  /** Theme handler */
  handleThemeSelect: (name: ThemePreference) => Promise<void>;

  /** Currency picker state & handler */
  currencyPickerOpen: boolean;
  setCurrencyPickerOpen: (open: boolean) => void;
  handleCurrencySelect: (code: string) => void;

  /** Selected calendar context */
  selectedMonthLabel: string;

  /** Monthly income input + save */
  monthlyIncomeInput: string;
  setMonthlyIncomeInput: (value: string) => void;
  handleSaveMonthlyIncome: () => Promise<void>;
  monthlyIncomeSaving: boolean;
  /** Actual inflow (sum of income transactions) for the selected month. */
  actualMonthlyIncome: number | null;
  monthlyIncomeLoading: boolean;
  monthlyIncomeError: boolean;

  /** Change-password modal state & handler */
  changeOpen: boolean;
  closeChangeModal: () => void;
  openChangeModal: () => void;
  handleChangePassword: (
    current: string,
    next: string,
    confirm: string,
  ) => Promise<void>;
  pwSaving: boolean;

  /** Settings list items (log out, change pw, delete) */
  settingsItems: SettingsItem[];

  /** Bank connection (Plaid Link) state + handler */
  canConnectBank: boolean;
  linking: boolean;
  handleLinkBank: () => Promise<void>;

  /** Active bank connections + loading/disconnect state */
  plaidItems: IPlaidItem[];
  loadingItems: boolean;
  itemsError: boolean;
  retryItems: () => Promise<void>;
  disconnectingId: string | null;
  /** Confirmation-gated disconnect flow for a connected bank item */
  handleDisconnectBank: (item: IPlaidItem) => void;

  /** The item just connected via Plaid Link, or null when no dialog is shown. */
  connectedItem: IPlaidItem | null;
  setConnectedItem: (item: IPlaidItem | null) => void;

  /** Purchase-reminder preference state + toggle handler */
  purchaseRemindersEnabled: boolean;
  /** Upcoming-bill reminder preference state + toggle handler */
  billRemindersEnabled: boolean;
  /** True when notifications are not permitted on this device */
  notificationPermissionDenied: boolean;
  handleTogglePurchaseReminders: (enabled: boolean) => void;
  handleToggleBillReminders: (enabled: boolean) => void;
  /** Opens the device settings where notification permission can be changed. */
  openNotificationSettings: () => void;
}

// ─── Hook Implementation ────────────────────────────────────────────────────

export function useProfile(): UseProfileReturn {
  const dispatch = useAppDispatch();
  const user = useUser();
  const calendar = useCalendar();
  const { THEME, selectedTheme } = useTheme();
  const { showAlert } = useThemedAlert();

  // ── local state ──────────────────────────────────────────────────────────
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [monthlyIncomeSaving, setMonthlyIncomeSaving] = useState(false);
  const [monthlyIncomeInput, setMonthlyIncomeInput] = useState("");
  const [actualMonthlyIncome, setActualMonthlyIncome] = useState<number | null>(null);
  const [monthlyIncomeLoading, setMonthlyIncomeLoading] = useState(false);
  const [monthlyIncomeError, setMonthlyIncomeError] = useState(false);
  const [loadedIncomeKey, setLoadedIncomeKey] = useState<string | null>(null);
  const incomeRequest = useRef(0);
  const incomeKey = `${user?.id}:${calendar.year}-${calendar.month}`;
  const selectedMonthLabel = `${calendar.year}-${String(calendar.month + 1).padStart(2, "0")}`;

  const { refreshBankConnections, ...bankConnections } = useBankConnections(
    user?.id, calendar, dispatch, showAlert,
  );

  const notificationSettings = useProfileNotifications(showAlert);

  const loadMonthlyIncomeForSelectedMonth = useCallback(async () => {
    if (!user?.id) {
      setMonthlyIncomeInput("");
      return;
    }

    const request = ++incomeRequest.current;
    setMonthlyIncomeLoading(true); setMonthlyIncomeError(false);
    try {
      const response = await userAPI.getMonthlyIncome({ month: calendar.month, year: calendar.year });
      if (request !== incomeRequest.current) return;
      if (!Number.isFinite(response?.data?.monthlyIncome) || !Number.isFinite(response?.data?.actualMonthlyIncome)) throw new Error("Income unavailable");
      setMonthlyIncomeInput(String(response.data.monthlyIncome));
      setActualMonthlyIncome(response.data.actualMonthlyIncome!);
      setLoadedIncomeKey(incomeKey);
    } catch {
      if (request === incomeRequest.current) setMonthlyIncomeError(true);
    } finally {
      if (request === incomeRequest.current) setMonthlyIncomeLoading(false);
    }
  }, [user?.id, calendar.month, calendar.year, incomeKey]);

  useEffect(() => {
    void loadMonthlyIncomeForSelectedMonth();
    return () => { incomeRequest.current++; };
  }, [loadMonthlyIncomeForSelectedMonth]);

  // ── pull-to-refresh ──────────────────────────────────────────────────────
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Revalidate the Profile's server-backed data only. Do NOT re-run
      // the boot-time session restoration (loadUserFromStorage): that
      // thunk flips the global auth `isLoading` flag, which the root
      // layout otherwise treats as an app-restore moment and swaps the
      // navigator for the splash screen — remounting the tab stack
      // lands the user back on Home. The stored session is already in
      // Redux; a refresh only re-fetches data that can go stale.
      await Promise.all([
        loadMonthlyIncomeForSelectedMonth(),
        refreshBankConnections(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [loadMonthlyIncomeForSelectedMonth, refreshBankConnections]);

  // ── avatar ───────────────────────────────────────────────────────────────
  const handlePickImage = useCallback(async () => {
    const picked = await pickProfileImage();
    if (!picked) {
      // null means permission denied OR user cancelled
      // only alert when it was a permission issue (URI is absent)
      if (picked === null) {
        // We can't distinguish cancel vs denied from the service return,
        // but the native picker already shows nothing on cancel.
      }
      return;
    }
    if (!user?.id) return;

    try {
      setUploading(true);
      const result = await dispatch(
        uploadProfilePicture({ userId: user.id, imageFile: picked }),
      );
      if (uploadProfilePicture.fulfilled.match(result)) {
        router.push("/(tabs)/profile");
      } else if (uploadProfilePicture.rejected.match(result)) {
        showAlert({
          title: "Upload Failed",
          message:
            (result.payload as string) || "Failed to upload profile picture",
        });
      }
    } catch {
      showAlert({
        title: "Upload Failed",
        message: "An unexpected error occurred",
      });
    } finally {
      setUploading(false);
    }
  }, [dispatch, user?.id, showAlert]);

  const handleDeleteImage = useCallback(() => {
    showAlert({
      title: "Delete Profile Picture",
      message: "Are you sure you want to delete your profile picture?",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!user?.id) return;
            try {
              setDeleting(true);
              const res: any = await dispatch(deleteProfilePicture(user.id));
              if (deleteProfilePicture.fulfilled.match(res)) {
                showAlert({
                  title: "Deleted",
                  message: "Profile picture deleted.",
                });
              } else {
                showAlert({
                  title: "Deletion Failed",
                  message:
                    (res.payload as string) ||
                    "Failed to delete profile picture",
                });
              }
            } catch (e: any) {
              showAlert({
                title: "Deletion Failed",
                message: e?.message || "Failed to delete profile picture",
              });
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    });
  }, [dispatch, user?.id, showAlert]);

  // ── theme ────────────────────────────────────────────────────────────────
  const handleThemeSelect = useCallback(
    async (themeName: ThemePreference) => {
      dispatch(setTheme(themeName));
      try {
        await persistTheme(themeName);
      } catch (error) {
        logger.warn("useProfile", "Failed to save appearance", error);
      }
    },
    [dispatch],
  );

  // ── currency ─────────────────────────────────────────────────────────────
  const handleCurrencySelect = useCallback(
    (code: string) => {
      const isSelected = code === (user?.currency || DEFAULT_CURRENCY);
      setCurrencyPickerOpen(false);
      if (isSelected) return;

      (async () => {
        try {
          const hasTransactions = await userAPI.hasAnyTransactions();
          if (hasTransactions) {
            showAlert({
              title: "Currency Locked",
              message:
                "You cannot change your default currency because transactions already exist.",
            });
            return;
          }

          const result = await dispatch(updateUserCurrency(code));
          if (updateUserCurrency.fulfilled.match(result)) {
            clearRatesCache();
            dispatch(api.util.resetApiState());
            dispatch(
              api.util.invalidateTags([
                { type: "Transactions" },
                { type: "Budgets" },
                { type: "Summary" },
                { type: "Suggestions" },
                { type: "Recurring" },
              ]),
            );
            showAlert({
              title: "Currency Updated",
              message: `Default currency changed to ${code}`,
            });
          } else {
            showAlert({
              title: "Error",
              message:
                (result.payload as string) || "Failed to update currency",
            });
          }
        } catch (e: any) {
          showAlert({
            title: "Error",
            message: e?.message || "Failed to update currency",
          });
        }
      })();
    },
    [dispatch, user?.currency, showAlert],
  );

  const handleSaveMonthlyIncome = useCallback(async () => {
    const parsed = Number(monthlyIncomeInput);
    if (!monthlyIncomeInput.trim() || !Number.isFinite(parsed) || parsed < 0) {
      showAlert({
        title: "Invalid monthly income",
        message: "Please enter a non-negative number.",
      });
      return;
    }

    setMonthlyIncomeSaving(true);
    try {
      const result = await dispatch(
        updateUserMonthlyIncome({
          monthlyIncome: parsed,
          month: calendar.month,
          year: calendar.year,
        }),
      );
      if (updateUserMonthlyIncome.fulfilled.match(result)) {
        await loadMonthlyIncomeForSelectedMonth();
        // The expected income feeds the month's financial summary; invalidate
        // the tag so Home/Transaction headers reflect the new baseline.
        dispatch(
          api.util.invalidateTags([
            {
              type: "Summary",
            },
          ]),
        );
        showAlert({
          title: "Monthly income updated",
          message: `Your monthly income is now ${parsed.toFixed(2)} ${user?.currency || DEFAULT_CURRENCY}.`,
        });
      } else {
        showAlert({
          title: "Error",
          message:
            (result.payload as string) || "Failed to update monthly income",
        });
      }
    } catch (e: any) {
      showAlert({
        title: "Error",
        message: e?.message || "Failed to update monthly income",
      });
    } finally {
      setMonthlyIncomeSaving(false);
    }
  }, [
    dispatch,
    monthlyIncomeInput,
    showAlert,
    user?.currency,
    calendar.month,
    calendar.year,
    loadMonthlyIncomeForSelectedMonth,
  ]);

  // ── change password ──────────────────────────────────────────────────────
  const openChangeModal = useCallback(() => setChangeOpen(true), []);
  const closeChangeModal = useCallback(() => setChangeOpen(false), []);

  const handleChangePassword = useCallback(
    async (current: string, next: string, confirm: string) => {
      if (!current || !next || !confirm) {
        showAlert({ title: "Please fill all fields" });
        return;
      }
      if (next !== confirm) {
        showAlert({ title: "New passwords do not match" });
        return;
      }
      setPwSaving(true);
      try {
        const response: any = await dispatch(
          changePassword({
            currentPassword: current,
            newPassword: next,
            confirmPassword: confirm,
          }),
        );
        if (changePassword.fulfilled.match(response)) {
          showAlert({
            title: "Success",
            message: response.payload?.message || "Password changed",
          });
          setChangeOpen(false);
        } else {
          const err =
            response.payload ||
            response.error?.message ||
            "Failed to change password";
          showAlert({ title: "Error", message: err });
        }
      } catch (e: any) {
        showAlert({
          title: "Error",
          message: e?.message || "Failed to change password",
        });
      } finally {
        setPwSaving(false);
      }
    },
    [dispatch, showAlert],
  );

  // ── logout & delete account ──────────────────────────────────────────────
  const handleLogout = useCallback(() => {
    showAlert({
      title: "Confirm Logout",
      message: "Are you sure you want to log out?",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log Out",
          style: "destructive",
          onPress: async () => {
            const result = await dispatch(logoutUser());
            if (logoutUser.rejected.match(result)) {
              showAlert({
                title: "Error",
                message: extractErrorMessage(result.payload, "Logout failed"),
              });
            } else if (result.payload?.buddyRevocationUnconfirmed) {
              showAlert({
                title: "Signed out",
                message: "ChatGPT revocation could not be confirmed. You can remove Fundleaf in ChatGPT settings.",
                buttons: [
                  { text: "Done" },
                  { text: "Open ChatGPT settings", onPress: () => Linking.openURL(CHATGPT_CONNECTIONS_URL).catch(() => undefined) },
                ],
              });
            }
          },
        },
      ],
    });
  }, [dispatch, showAlert]);

  const handleDeleteAccount = useCallback(() => {
    showAlert({
      title: "Confirm Delete Account",
      message: "Are you sure you want to delete your account?",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setTimeout(() => {
              showAlert({
                title: "Delete Account",
                message:
                  "This action is permanent. Once you delete your account, all your data will be lost and cannot be recovered. Are you absolutely sure you want to continue?",
                buttons: [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                      if (!user?.id) return;
                      const response = await dispatch(
                        deleteUserAccount(user.id),
                      );
                      if (deleteUserAccount.fulfilled.match(response) && response.payload.success) {
                        const unconfirmed = response.payload.buddyRevocationUnconfirmed;
                        showAlert({
                          title: "Account Deleted",
                          message: unconfirmed
                            ? "Your Fundleaf account is deleted. ChatGPT revocation could not be confirmed. You can remove Fundleaf in ChatGPT settings."
                            : "Your account has been deleted successfully.",
                          buttons: unconfirmed ? [
                            { text: "Done" },
                            { text: "Open ChatGPT settings", onPress: () => Linking.openURL(CHATGPT_CONNECTIONS_URL).catch(() => undefined) },
                          ] : undefined,
                        });
                        router.push("/login");
                      } else {
                        const message = deleteUserAccount.fulfilled.match(response)
                          ? response.payload.message
                          : response.payload;
                        showAlert({
                          title: "Deletion Failed",
                          message: typeof message === "string" ? message : "Failed to delete account.",
                        });
                      }
                    },
                  },
                ],
              });
            }, 400);
          },
        },
      ],
    });
  }, [dispatch, user?.id, showAlert]);

  // ── settings list ────────────────────────────────────────────────────────
  const settingsItems: SettingsItem[] = [
    { title: "Log Out", icon: "log-out-outline", onPress: handleLogout },
    {
      title: "Change Password",
      icon: "key-outline",
      onPress: openChangeModal,
    },
    {
      title: "Delete Account",
      icon: "chevron-forward",
      onPress: handleDeleteAccount,
      isDestructive: true,
    },
  ];

  // ── public API ───────────────────────────────────────────────────────────
  return {
    user,
    THEME,
    selectedTheme,
    uploading,
    deleting,
    refreshing,
    onRefresh,
    handlePickImage,
    handleDeleteImage,
    handleThemeSelect,
    currencyPickerOpen,
    setCurrencyPickerOpen,
    handleCurrencySelect,
    selectedMonthLabel,
    monthlyIncomeInput: loadedIncomeKey === incomeKey ? monthlyIncomeInput : "",
    setMonthlyIncomeInput,
    handleSaveMonthlyIncome,
    monthlyIncomeSaving,
    actualMonthlyIncome: loadedIncomeKey === incomeKey ? actualMonthlyIncome : null,
    monthlyIncomeLoading: monthlyIncomeLoading || (!monthlyIncomeError && loadedIncomeKey !== incomeKey),
    monthlyIncomeError,
    changeOpen,
    closeChangeModal,
    openChangeModal,
    handleChangePassword,
    pwSaving,
    settingsItems,
    ...notificationSettings,
    ...bankConnections,
  };
}
