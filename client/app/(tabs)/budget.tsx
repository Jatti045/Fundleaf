import React from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BRAND } from "@/constants/ThemePalettes";
import { useTheme } from "@/hooks/useRedux";
import { useBudgetScreen } from "@/hooks/budget/useBudgetScreen";
import {
  BudgetContent,
  BudgetHeader,
  BudgetModal,
  NewBudgetButton,
  MonthSetupModal,
} from "@/components/budget";

/**
 * BudgetScreen is a composition/orchestration layer only:
 *
 *  - `useBudgetScreen` owns the report subscription, screen state, and refresh
 *  - `BudgetContent` derives the displayed list from the report
 *  - `NewBudgetButton` is the create action
 *  - `BudgetModal` is self-contained (create/update via useBudgetOperations)
 */
export default function BudgetScreen() {
  const { THEME } = useTheme();

  const {
    searchQuery,
    setSearchQuery,
    isSearching,
    hasSetLimits,
    refreshing,
    monthLabel,
    activeCurrency,
    openSheet,
    setOpenSheet,
    openSetup,
    editingBudget,
    month,
    year,
    selectedId,
    reporting,
    handleToggle,
    handleEditPress,
    handleNewBudget,
    handleModalClose,
    handleOpenSetup,
    handleCloseSetup,
    handleDeleteBudget,
    onRefresh,
  } = useBudgetScreen();

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      className="flex-1"
      style={{ flex: 1, backgroundColor: THEME.background }}
    >
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingBottom: BRAND.spacing.xl,
          paddingHorizontal: BRAND.gutter,
          paddingTop: BRAND.spacing.sm,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isSearching ? false : refreshing}
            onRefresh={onRefresh}
            progressBackgroundColor="transparent"
            colors={["transparent"]}
            tintColor="transparent"
          />
        }
      >
        <View
          style={{
            width: "100%",
            maxWidth: BRAND.pageWidth,
            alignSelf: "center",
          }}
        >
          <BudgetHeader
            month={month} year={year}
            onSetup={hasSetLimits ? handleOpenSetup : undefined}
            createAction={<NewBudgetButton onPress={handleNewBudget} />}
          />
          <BudgetContent
            key={`${year}-${month}`}
            refreshing={refreshing}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedId={selectedId}
            reporting={reporting}
            onToggle={handleToggle}
            onEdit={handleEditPress}
            onDelete={handleDeleteBudget}
            onSetLimit={handleEditPress}
            onSetup={handleOpenSetup}
          />
        </View>
      </ScrollView>

      {/* Create / Edit modal — self-contained via useBudgetOperations */}
      <BudgetModal
        openSheet={openSheet}
        setOpenSheet={setOpenSheet}
        editingBudget={editingBudget}
        onClose={handleModalClose}
      />

      {/* Smart Month Setup — shared flow for empty + unbudgeted states */}
      <MonthSetupModal
        open={openSetup}
        onOpenChange={handleCloseSetup}
        onCreateBudget={() => {
          handleCloseSetup();
          handleNewBudget();
        }}
        month={month}
        year={year}
        currencyCode={activeCurrency}
        monthLabel={monthLabel}
      />
    </SafeAreaView>
  );
}
