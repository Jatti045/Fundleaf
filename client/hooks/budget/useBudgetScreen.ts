import { useCallback, useMemo, useState } from "react";
import { useCalendar, useUser } from "@/hooks/useRedux";
import { useFinancialReport } from "@/hooks/reporting/useFinancialReport";
import { useRefresh } from "@/hooks/useRefresh";
import { useBudgetOperations } from "./useBudgetOperation";
import type { IBudget } from "@/types/budget/types";

export const useBudgetScreen = () => {
  const user = useUser();
  const calendar = useCalendar();
  const reporting = useFinancialReport(calendar.month, calendar.year);
  const { report } = reporting;
  const activeCurrency = report?.currency || user?.currency || "USD";

  // Only the delete handler is needed at screen level;
  // create + update are fully managed inside BudgetModal.
  const { handleDeleteBudget } = useBudgetOperations();

  // ── Screen-level state ────────────────────────────────────────────────
  const [openSheet, setOpenSheet] = useState(false);
  /** Smart Month Setup modal (empty + unbudgeted states). */
  const [openSetup, setOpenSetup] = useState(false);
  const [editingBudget, setEditingBudget] = useState<IBudget | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const isSearching = searchQuery.trim().length > 0;

  const { refreshing, onRefresh } = useRefresh(async () => {
    await reporting.refetch();
  });

  // ── Derived data ──────────────────────────────────────────────────────

  const monthLabel = useMemo(
    () =>
      new Date(calendar.year, calendar.month, 1).toLocaleString(undefined, {
        month: "long",
      }),
    [calendar.year, calendar.month],
  );

  // ── Stable callbacks ──────────────────────────────────────────────────

  const handleToggle = useCallback((budget: IBudget) => {
    setSelectedId((current) => (current === budget.id ? null : budget.id));
  }, []);

  const handleEditPress = useCallback((budget: IBudget) => {
    setEditingBudget(budget);
    setOpenSheet(true);
  }, []);

  const handleModalClose = useCallback(() => {
    setOpenSheet(false);
    setEditingBudget(null);
  }, []);

  const handleNewBudget = useCallback(() => {
    setOpenSheet(true);
  }, []);

  const handleOpenSetup = useCallback(() => {
    setOpenSetup(true);
  }, []);

  const handleCloseSetup = useCallback(() => {
    setOpenSetup(false);
  }, []);

  return {
    searchQuery,
    setSearchQuery,
    isSearching,
    selectedId,
    hasSetLimits:
      report?.budgets.some(({ limit }) => Math.round(limit * 100) > 0) ?? false,
    refreshing,
    monthLabel,
    activeCurrency,
    openSheet,
    setOpenSheet,
    openSetup,
    editingBudget,
    reporting,
    month: calendar.month,
    year: calendar.year,
    handleToggle,
    handleEditPress,
    handleNewBudget,
    handleModalClose,
    handleOpenSetup,
    handleCloseSetup,
    handleDeleteBudget,
    onRefresh,
  };
};
