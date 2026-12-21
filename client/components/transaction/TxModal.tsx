import FundleafLoader from "@/components/brand/FundleafLoader";
import { ScrollView } from "react-native-gesture-handler";
import FundleafSheet from "@/components/sheets/FundleafSheet";
import { useSheetDismiss } from "@/components/sheets/useSheetDismiss";
import { api } from "@/store/api/apiSlice";
import {
  useAppDispatch,
  useBudgets,
  useTheme,
  useTransactionMutationStatus,
} from "@/hooks/useRedux";
import { useThemedAlert } from "@/utils/themedAlert";
import { Ionicons } from "@expo/vector-icons";
import { BRAND } from "@/constants/ThemePalettes";
import BrandInput from "@/components/brand/BrandInput";
import {
  Platform,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import React, { useState } from "react";
import { capitalizeFirst } from "@/utils/helper";
import { sumAmountsCents } from "@/utils/transaction/helpers";
import { useTransactionDraft } from "@/hooks/transaction/useTransactionDraft";
import {
  CURRENCIES,
  getCurrencyByCode,
  getCurrencySymbol,
} from "@/constants/Currencies";
import { TransactionType } from "@/types/transaction/types";

function TransactionModal({
  openSheet,
  setOpenSheet,
  editingTransaction,
  onClose,
}: {
  openSheet: boolean;
  setOpenSheet: (val: boolean) => void;
  editingTransaction?: any;
  onClose?: () => void;
}) {
  const dispatch = useAppDispatch();
  const [resettingClassification, setResettingClassification] = useState(false);
  const budgets = useBudgets();
  const { THEME } = useTheme();
  const { isAdding, isEditing } = useTransactionMutationStatus();
  const saving = isAdding || isEditing;
  const { showAlert } = useThemedAlert();
  const {
    txName,
    setTxName,
    txAmount,
    setTxAmount,
    txDate,
    setTxDate,
    txSelectedCategoryAndId,
    setTxSelectedCategoryAndId,
    txCurrency,
    setTxCurrency,
    userCurrency,
    type,
    setType,
    currentMonth,
    currentYear,
    monthStartDate,
    monthEndDate,
    handleCreateTransaction,
    dirty, setDirty, showPicker, setShowPicker, showCurrencyPicker, setShowCurrencyPicker, conversionPreview, isCalculatingConversion, convertedAmountForPreview,
    handleUpdateTransaction,
  } = useTransactionDraft(openSheet, editingTransaction, onClose);
  const { currentData: financialSummary } = api.useGetFinancialSummaryQuery({
    currentMonth,
    currentYear,
  });

  const monthlyIncome = Number(financialSummary?.monthlyIncome ?? 0);
  const isMovement = Boolean(editingTransaction?.isTransfer);
  const isBudgetedExpense = !isMovement && type === TransactionType.EXPENSE;
  const isSelectedMonth = (date: Date) =>
    date.getUTCMonth() === currentMonth && date.getUTCFullYear() === currentYear;
  const savedAmount = Number(editingTransaction?.amount ?? 0);
  const isSavedExpense = editingTransaction != null &&
    (editingTransaction.type ?? TransactionType.EXPENSE).toUpperCase() === TransactionType.EXPENSE;
  const isExpenseCredit = isSavedExpense && savedAmount < 0;
  const replacesSavedExpense = isSavedExpense &&
    isSelectedMonth(new Date(editingTransaction.date));
  const keepsSavedValuation = editingTransaction != null &&
    Number(editingTransaction.originalAmount ?? savedAmount) === Number(txAmount) &&
    (editingTransaction.originalCurrency || editingTransaction.baseCurrency || userCurrency) === txCurrency &&
    (editingTransaction.baseCurrency || userCurrency) === userCurrency;

  const draftAmount = keepsSavedValuation ? savedAmount : convertedAmountForPreview;
  const hasDraftAmount = Number.isFinite(draftAmount) && draftAmount > 0;
  const showSpendingPreview = isBudgetedExpense && financialSummary &&
    isSelectedMonth(txDate) && !isExpenseCredit &&
    (!editingTransaction || monthlyIncome <= 0 || hasDraftAmount);

  const currentMonthSpent = Number(financialSummary?.totalAmount ?? 0);
  // The summary already includes the saved expense's reporting amount.
  const spendingChange =
    (hasDraftAmount ? draftAmount : 0) - (replacesSavedExpense ? savedAmount : 0);
  const projectedSpent = sumAmountsCents([
    { amount: currentMonthSpent },
    { amount: spendingChange },
  ]);
  const projectedRemaining = monthlyIncome - projectedSpent;
  const projectedPercent =
    monthlyIncome > 0 ? (projectedSpent / monthlyIncome) * 100 : 0;

  const clampDate = (d: Date) => {
    if (d < monthStartDate) return new Date(monthStartDate);
    if (d > monthEndDate) return new Date(monthEndDate);
    return d;
  };

  const formatShortDate = (d: Date) => {
    try {
      return d.toLocaleDateString(undefined, {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return d.toDateString();
    }
  };

  // New drafts are disposable. Only edits to an existing transaction require
  // confirmation; use the same policy for gestures, Back, backdrop and Cancel.
  const protectedDirty = Boolean(editingTransaction) && dirty;
  const close = useSheetDismiss(
    () => setOpenSheet(false),
    protectedDirty,
    saving,
  );
  return (
    <FundleafSheet
      visible={openSheet}
      onDismiss={close}
      title={editingTransaction ? "Edit Transaction" : "Add New Transaction"}
      dirty={protectedDirty}
      busy={saving}
    >
      {isMovement ? (
        <View style={{ gap: BRAND.spacing.xs, marginBottom: BRAND.spacing.sm }}>
          <Text style={{ color: THEME.textPrimary, fontWeight: "700" }}>
            {editingTransaction.isCreditCardPayment ? "Credit card payment" : "Transfer"}
          </Text>
          <Text style={{ color: THEME.textSecondary }}>
            {editingTransaction.isCreditCardPayment
              ? "Spending includes recorded purchases. Purchases on an unconnected card may be missing."
              : "Transfers stay in your transaction history and are excluded from spending and income."}
          </Text>
        </View>
      ) : isExpenseCredit ? (
        <View style={{ gap: BRAND.spacing.xs, marginBottom: BRAND.spacing.sm }}>
          <Text style={{ color: THEME.textPrimary, fontWeight: "700" }}>
            Expense credit
          </Text>
          <Text style={{ color: THEME.textSecondary }}>
            This amount reduces your spending.
          </Text>
        </View>
      ) : (
        <View
          style={{
            flexDirection: "row",
            backgroundColor: THEME.inputBackground,
            borderRadius: BRAND.radius.input,
            padding: 4,
            marginBottom: 6,
          }}
        >
          {[
            { key: TransactionType.EXPENSE, label: "Expense" },
            { key: TransactionType.INCOME, label: "Income" },
          ].map((opt) => {
            const active = type === opt.key;
            const activeColor = THEME.primary;
            return (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  setDirty(true);
                  setType(opt.key);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`${opt.label} transaction`}
                accessibilityState={{
                  selected: active,
                  disabled: saving,
                }}
                disabled={saving}
                style={{
                  flex: 1,
                  minHeight: BRAND.touchTarget,
                  justifyContent: "center",
                  paddingVertical: 10,
                  borderRadius: 9,
                  alignItems: "center",
                  backgroundColor: active ? activeColor : "transparent",
                }}
              >
                <Text
                  style={{
                    color: active ? THEME.onPrimary : THEME.textSecondary,
                    fontWeight: "700",
                    fontSize: 14,
                  }}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <View style={{ gap: BRAND.spacing.md }}>
        {/* Name Input (simplified + example) */}
        <View>
          <BrandInput
            label="Name"
            placeholder="Merchant or description"
            value={txName}
            onChangeText={(v) => {
              setDirty(true);
              setTxName(v);
            }}
            accessibilityLabel="Transaction name"
            editable={!saving}
            autoCapitalize="sentences"
          />
        </View>
        {/* Amount Input (simplified + example) */}
        <View>
          <BrandInput
            label="Amount"
            placeholder="0.00"
            value={txAmount}
            onChangeText={(v) => {
              setDirty(true);
              setTxAmount(v);
            }}
            accessibilityLabel="Transaction amount"
            editable={!saving}
            keyboardType="decimal-pad"
          />

          {showSpendingPreview && (
            <View
              style={{
                marginTop: 10,
                backgroundColor: THEME.surface,
                borderColor: THEME.border,
                borderWidth: 1,
                borderRadius: BRAND.radius.input,
                padding: 10,
              }}
            >
              {monthlyIncome > 0 ? (
                <>
                  <Text
                    style={{
                      color: THEME.textPrimary,
                      fontWeight: "600",
                    }}
                  >
                    Net spending preview
                  </Text>
                  <Text style={{ color: THEME.textSecondary, marginTop: 4 }}>
                    {editingTransaction ? "After this edit: " : "After this purchase: "}
                    {getCurrencySymbol(userCurrency)}
                    {projectedSpent.toFixed(2)} spent of{" "}
                    {getCurrencySymbol(userCurrency)}
                    {monthlyIncome.toFixed(2)} ({projectedPercent.toFixed(1)}%).
                  </Text>
                  <Text
                    style={{
                      marginTop: 4,
                      color:
                        projectedRemaining >= 0 ? THEME.primary : THEME.danger,
                    }}
                  >
                    Remaining: {getCurrencySymbol(userCurrency)}
                    {projectedRemaining.toFixed(2)}
                  </Text>
                </>
              ) : (
                <Text style={{ color: THEME.textSecondary }}>
                  Set your monthly income in Profile to see net spending vs
                  income.
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Currency Selector */}
        <View>
          <Text style={{ color: THEME.textPrimary }} className="mb-2">
            Currency
          </Text>
          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Transaction currency"
            disabled={saving}
            onPress={() => setShowCurrencyPicker(true)}
            style={{
              backgroundColor: THEME.inputBackground,
              borderColor: THEME.border,
              borderRadius: BRAND.radius.input,
              borderWidth: 1,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flex: 1,
                flexWrap: "wrap",
              }}
            >
              <Text style={{ color: THEME.textPrimary, fontWeight: "600" }}>
                {txCurrency}
              </Text>
              <Text style={{ color: THEME.textSecondary }}>
                — {getCurrencyByCode(txCurrency)?.name}
              </Text>
            </View>
            <Ionicons
              name="chevron-down"
              size={18}
              color={THEME.textSecondary}
            />
          </TouchableOpacity>

          {/* Conversion preview */}
          {isCalculatingConversion ? (
            <View
              style={{
                marginTop: 8,
                backgroundColor: THEME.surface,
                borderRadius: BRAND.radius.input,
                padding: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <FundleafLoader size="small" color={THEME.primary} />
              <Text
                style={{
                  color: THEME.primary,
                  fontSize: 13,
                  fontWeight: "500",
                }}
              >
                Calculating conversion rate...
              </Text>
            </View>
          ) : null}

          {conversionPreview && !isCalculatingConversion && (
            <View
              style={{
                marginTop: 8,
                backgroundColor: THEME.surface,
                borderRadius: BRAND.radius.input,
                padding: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Ionicons
                name="swap-horizontal"
                size={16}
                color={THEME.primary}
              />
              <Text
                style={{
                  color: THEME.primary,
                  fontSize: 13,
                  fontWeight: "500",
                }}
              >
                {conversionPreview}
              </Text>
            </View>
          )}

          {txCurrency !== userCurrency && (
            <Text
              style={{ color: THEME.textSecondary, marginTop: 6 }}
              className="text-sm"
            >
              Amount will be converted to {userCurrency} before saving.
            </Text>
          )}
        </View>

        {/* Category Selector (expenses only — income has no budget) */}
        {isBudgetedExpense && (
          <View>
            <Text style={{ color: THEME.textPrimary }} className="mb-4">
              Category
            </Text>
            {budgets.length === 0 && (
              <Text
                style={{
                  color: THEME.textSecondary,
                  fontSize: 14,
                  lineHeight: 21,
                }}
              >
                No categories available for this month. Set up a budget category
                in Budgets to add an expense.
              </Text>
            )}
            {budgets.map((budget) => {
              const selected = txSelectedCategoryAndId.id === budget.id;
              return (
                <TouchableOpacity
                  key={budget.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Category ${budget.category}`}
                  accessibilityState={{ selected, disabled: saving }}
                  disabled={saving}
                  onPress={() => {
                    setDirty(true);
                    setTxSelectedCategoryAndId({
                      id: budget.id,
                      name: budget.category,
                    });
                  }}
                  style={{
                    minHeight: BRAND.touchTarget,
                    padding: BRAND.spacing.md,
                    marginBottom: BRAND.spacing.sm,
                    flexDirection: "row",
                    gap: BRAND.spacing.sm,
                    alignItems: "center",
                    backgroundColor: selected
                      ? THEME.subtleSurface
                      : THEME.surface,
                    borderWidth: 1,
                    borderColor: selected ? THEME.primary : THEME.border,
                    borderRadius: BRAND.radius.input,
                  }}
                >
                  <Text
                    style={{
                      color: selected ? THEME.primary : THEME.textPrimary,
                      flex: 1,
                      fontWeight: selected ? "600" : "400",
                    }}
                  >
                    {capitalizeFirst(budget.category)}
                  </Text>
                  {selected && (
                    <Ionicons
                      name="checkmark"
                      size={20}
                      color={THEME.primary}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {/* Date Picker (compact) */}
        <View className="mx-auto w-full">
          <Text className="mb-2" style={{ color: THEME.textPrimary }}>
            Date
          </Text>
          <ScrollView
            horizontal
            contentContainerStyle={{
              alignItems: "center",
              paddingHorizontal: 4,
              gap: 8,
            }}
            showsHorizontalScrollIndicator={false}
          >
            <View
              style={{
                backgroundColor: THEME.inputBackground,
                borderColor: THEME.border,
                borderRadius: BRAND.radius.input,
                borderWidth: 1,
                padding: 8,
                minWidth: 220,
              }}
              className="flex-row items-center justify-between"
            >
              <View className="flex-row items-center gap-2">
                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Previous day"
                  onPress={() => {
                    const prev = new Date(txDate);
                    prev.setUTCDate(prev.getUTCDate() - 1);
                    setDirty(true);
                    setTxDate(clampDate(prev));
                  }}
                  style={{
                    minHeight: BRAND.touchTarget,
                    minWidth: BRAND.touchTarget,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons
                    name="chevron-back"
                    size={20}
                    color={THEME.textPrimary}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Open date picker"
                  onPress={() => setShowPicker((s) => !s)}
                  className="py-2 px-3"
                >
                  <Text style={{ color: THEME.textPrimary }}>
                    {formatShortDate(txDate)}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Next day"
                  activeOpacity={0.7}
                  onPress={() => {
                    const next = new Date(txDate);
                    next.setUTCDate(next.getUTCDate() + 1);
                    setDirty(true);
                    setTxDate(clampDate(next));
                  }}
                  style={{
                    minHeight: BRAND.touchTarget,
                    minWidth: BRAND.touchTarget,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={20}
                    color={THEME.textPrimary}
                  />
                </TouchableOpacity>
              </View>
            </View>

            <View
              style={{
                justifyContent: "center",
                paddingHorizontal: 8,
              }}
            >
              <Text style={{ color: THEME.textSecondary }} className="text-sm">
                {formatShortDate(monthStartDate)} —{" "}
                {formatShortDate(monthEndDate)}
              </Text>
            </View>
          </ScrollView>

          {showPicker && (
            <DateTimePicker
              minimumDate={monthStartDate}
              maximumDate={monthEndDate}
              value={txDate}
              mode="date"
              timeZoneName="UTC"
              textColor={THEME.textPrimary}
              display={Platform.OS === "ios" ? "spinner" : "calendar"}
              onChange={(event: any, selectedDate?: Date | undefined) => {
                // On Android the event.type can be 'dismissed' — only set when a date provided
                if (selectedDate) {
                  setDirty(true);
                  setTxDate(clampDate(selectedDate));
                }
                // Close the picker on Android after selection
                if (Platform.OS !== "ios") setShowPicker(false);
              }}
            />
          )}
          <Text
            style={{ color: THEME.textSecondary, marginTop: 6 }}
            className="text-sm"
          >
            Tip: Tap the date to open the picker. Use the arrows for quick day
            changes.
          </Text>
        </View>

        {editingTransaction && (
          <View style={{ paddingVertical: 12 }}>
            <Text style={{ color: THEME.textSecondary }}>
              Classification:{" "}
              {(
                {
                  USER: "Your choice",
                  RULE: "Matching rule",
                  PROVIDER: "Bank category",
                  LEGACY_UNKNOWN: "Preserved historical category",
                  FALLBACK: "Uncategorized",
                } as Record<string, string>
              )[editingTransaction.classification?.categorySource] ||
                "Existing classification"}
              {editingTransaction.classification?.ruleTitle
                ? ` · ${editingTransaction.classification.ruleTitle}`
                : ""}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Reset classification to bank data"
              disabled={resettingClassification}
              style={{ paddingVertical: 12 }}
              onPress={async () => {
                setResettingClassification(true);
                try {
                  await dispatch(
                    api.endpoints.resetTransactionClassification.initiate(
                      editingTransaction.id,
                    ),
                  ).unwrap();
                  setOpenSheet(false);
                } catch (error) {
                  showAlert({
                    title: "Could not reset classification",
                    message:
                      error instanceof Error
                        ? error.message
                        : "Please try again.",
                  });
                } finally {
                  setResettingClassification(false);
                }
              }}
            >
              <Text style={{ color: THEME.primary }}>
                {resettingClassification
                  ? "Resetting…"
                  : "Reset classification to bank data"}
              </Text>
            </TouchableOpacity>
            <Text style={{ color: THEME.textSecondary }}>
              Reset removes name, category and budget overrides and bypasses
              rules for this transaction. If bank metadata is unavailable, the
              category becomes Uncategorized.
            </Text>
          </View>
        )}
        <View className="mb-12">
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              editingTransaction ? "Update Transaction" : "Save Transaction"
            }
            accessibilityState={{ disabled: saving, busy: saving }}
            disabled={saving}
            onPress={async () => {
              if (saving) return;
              // Basic front-end validation. Income requires only
              // name + amount (currency and date always have
              // defaults); expenses additionally require a
              // category/budget selection.
              if (!txName || txAmount === "") {
                showAlert({ title: "Please fill all fields" });
                return;
              }
              if (
                isBudgetedExpense &&
                !txSelectedCategoryAndId?.name
              ) {
                showAlert({
                  title: "Please select a category",
                });
                return;
              }

              // If editing, call update handler, otherwise create
              if (editingTransaction) {
                handleUpdateTransaction(editingTransaction, setOpenSheet);
              } else {
                handleCreateTransaction(setOpenSheet);
              }
            }}
          >
            <View
              style={{
                minHeight: 54,
                backgroundColor: saving
                  ? THEME.disabledBackground
                  : THEME.primary,
                borderRadius: BRAND.radius.button,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {saving && <FundleafLoader color={THEME.textDisabled} />}
              <Text
                style={{
                  color: saving ? THEME.textDisabled : THEME.onPrimary,
                }}
                className="font-bold text-center py-4"
              >
                {editingTransaction ? "Update Transaction" : "Save Transaction"}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cancel transaction"
            disabled={saving}
            onPress={close}
            style={{
              minHeight: BRAND.touchTarget,
              alignItems: "center",
              justifyContent: "center",
              marginTop: BRAND.spacing.sm,
            }}
          >
            <Text style={{ color: THEME.primary, fontWeight: "600" }}>
              Cancel
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      <FundleafSheet
        visible={showCurrencyPicker}
        onDismiss={() => setShowCurrencyPicker(false)}
        title="Select Currency"
      >
        {CURRENCIES.map((item) => (
          <TouchableOpacity
            key={item.code}
            accessibilityRole="button"
            accessibilityLabel={`Currency ${item.code}`}
            accessibilityState={{
              selected: item.code === txCurrency,
            }}
            onPress={() => {
              setDirty(true);
              setTxCurrency(item.code);
              setShowCurrencyPicker(false);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              padding: 14,
              paddingHorizontal: 20,
              backgroundColor:
                item.code === txCurrency ? THEME.subtleSurface : "transparent",
              borderBottomWidth: 0.5,
              borderBottomColor: THEME.border,
            }}
          >
            <Text style={{ fontSize: 22, marginRight: 12 }}>{item.flag}</Text>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: THEME.textPrimary,
                  fontWeight: item.code === txCurrency ? "700" : "500",
                  fontSize: 15,
                }}
              >
                {item.code}{" "}
                <Text
                  style={{
                    color: THEME.textSecondary,
                    fontWeight: "400",
                  }}
                >
                  — {item.name}
                </Text>
              </Text>
            </View>
            <Text
              style={{
                color: THEME.textSecondary,
                fontSize: 16,
                fontWeight: "600",
              }}
            >
              {item.symbol}
            </Text>
            {item.code === txCurrency && (
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={THEME.primary}
                style={{ marginLeft: 8 }}
              />
            )}
          </TouchableOpacity>
        ))}
      </FundleafSheet>
    </FundleafSheet>
  );
}
export default TransactionModal;
