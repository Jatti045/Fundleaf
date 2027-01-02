import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "@/hooks/useRedux";
import { formatCurrency } from "@/utils/helper";
import { mapReportBudgets } from "@/hooks/budget/mapReportBudgets";
import type { useFinancialReport } from "@/hooks/reporting/useFinancialReport";
import { BRAND, TYPE } from "@/constants/ThemePalettes";
import { compareBudgetUrgency } from "@/utils/budget/summarizeBudgetLimits";
import SearchBar from "@/components/global/SearchBar";
import HomeReportStatus from "@/components/home/HomeReportStatus";
import BudgetHalo from "./BudgetHalo";
import BudgetReservoirRow from "./BudgetReservoirRow";
import UnbudgetedBudgetSection from "./UnbudgetedBudgetSection";
import EmptyBudgetState from "./EmptyBudgetState";
import type { IBudget } from "@/types/budget/types";

export interface BudgetContentProps {
  refreshing: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedId?: string | null;
  reporting: ReturnType<typeof useFinancialReport>;
  onToggle: (budget: IBudget) => void;
  onEdit: (budget: IBudget) => void;
  onDelete: (id: string) => void;
  onSetLimit: (budget: IBudget) => void;
  onSetup: () => void;
}

export default function BudgetContent({
  refreshing,
  searchQuery,
  onSearchChange,
  selectedId,
  reporting,
  onToggle,
  onEdit,
  onDelete,
  onSetLimit,
  onSetup,
}: BudgetContentProps) {
  const [showAllCategories, setShowAllCategories] = useState(false);
  const report = reporting.report;
  const { THEME } = useTheme();
  const status = (
    <HomeReportStatus
      screen="Budgets"
      reporting={reporting}
      refreshing={refreshing}
    />
  );
  if (!report) return status;

  const searchBar = (
    <SearchBar
      placeholder="Search budgets"
      clearLabel="Clear budget search"
      searchQuery={searchQuery}
      setSearchQuery={onSearchChange}
    />
  );
  const allBudgets = mapReportBudgets(report);
  if (allBudgets.length === 0) {
    const hasSpendingActivity =
      report.summary.netSpent !== 0 ||
      report.grossExpenses > 0 ||
      report.expenseCredits > 0;
    return (
      <>
        {status}
        {!!searchQuery && (
          <View style={styles.emptySearch}>{searchBar}</View>
        )}
        {hasSpendingActivity ? (
          <BudgetHalo report={report} onSetup={onSetup} />
        ) : (
          <EmptyBudgetState onSetup={onSetup} />
        )}
      </>
    );
  }

  const search = searchQuery.trim().toLowerCase();
  const matching = allBudgets.filter(({ category }) =>
    category.toLowerCase().includes(search),
  );
  const limited = matching
    .filter(({ limit }) => Math.round(limit * 100) > 0)
    .sort(compareBudgetUrgency);
  const withoutLimits = matching.filter(
    ({ limit }) => Math.round(limit * 100) <= 0,
  );
  const overspent = limited.filter(({ remaining }) => remaining < 0).length;
  const defaultCount = Math.max(6, overspent);
  const canShowMore = limited.length > defaultCount && !search;
  const visible =
    showAllCategories || search ? limited : limited.slice(0, defaultCount);
  const attention = visible.filter(
    (budget) =>
      budget.remaining < 0 || (budget.utilizationPercentage ?? 0) >= 80,
  );
  const regular = visible.slice(attention.length);
  const matchTotal =
    matching.reduce((cents, row) => cents + Math.round(row.spent * 100), 0) /
    100;
  const showGroups = !search && attention.length > 0;
  const groups = showGroups
    ? [
        { label: "Needs attention", rows: attention },
        { label: "Other categories", rows: regular },
      ]
    : [{ label: "", rows: visible }];

  return (
    <>
      {status}
      <BudgetHalo report={report} onSetup={onSetup} />
      <View style={styles.categories}>
        <Text
          accessibilityRole="header"
          style={[TYPE.section, { color: THEME.textPrimary }]}
        >
          Categories
        </Text>
        {searchBar}
        {search && matching.length > 0 && (
          <Text
            accessibilityLiveRegion="polite"
            style={[TYPE.caption, { color: THEME.textSecondary }]}
          >
            {matching.length} {matching.length === 1 ? "match" : "matches"} ·{" "}
            {formatCurrency(Math.abs(matchTotal), report.currency)}{" "}
            {matchTotal < 0 ? "net credits" : "net spending"}
          </Text>
        )}
        {matching.length === 0 && (
          <Text
            accessibilityLiveRegion="polite"
            style={[TYPE.body, { color: THEME.textSecondary }]}
          >
            No budgets match “{searchQuery.trim()}”
          </Text>
        )}
        {groups.map(
          ({ label, rows }) =>
            rows.length > 0 && (
              <View key={label} style={styles.group}>
                {label && (
                  <Text
                    accessibilityRole="header"
                    style={[TYPE.label, { color: THEME.textSecondary }]}
                  >
                    {label}
                  </Text>
                )}
                <View style={styles.rows}>
                  {rows.map((budget) => (
                    <BudgetReservoirRow
                      key={budget.id}
                      budget={budget}
                      displayLimit={budget.displayLimit}
                      displaySpent={budget.displaySpent}
                      remaining={budget.remaining}
                      utilizationPercentage={budget.utilizationPercentage}
                      currencyCode={report.currency}
                      expanded={selectedId === budget.id}
                      onToggle={onToggle}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  ))}
                </View>
              </View>
            ),
        )}
        {canShowMore && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              showAllCategories
                ? "Show fewer categories"
                : "Show all categories"
            }
            accessibilityState={{ expanded: showAllCategories }}
            onPress={() => setShowAllCategories((value) => !value)}
            style={styles.link}
          >
            <Text style={[TYPE.label, { color: THEME.primary }]}>
              {showAllCategories
                ? "Show fewer categories"
                : `Show all ${limited.length} categories with limits`}
            </Text>
          </TouchableOpacity>
        )}
        <UnbudgetedBudgetSection
          budgets={withoutLimits}
          onSetLimit={onSetLimit}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  categories: { gap: BRAND.spacing.sm },
  emptySearch: { marginBottom: BRAND.spacing.md },
  group: { gap: BRAND.spacing.xs },
  rows: { borderRadius: BRAND.radius.input, overflow: "hidden" },
  link: {
    minHeight: BRAND.touchTarget,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
});
