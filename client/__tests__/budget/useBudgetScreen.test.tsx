/**
 * useBudgetScreen hook tests.
 *
 * Covers month labels, modal state and report refresh. BudgetScreen.test.tsx
 * verifies the displayed rows, search and selection through the route.
 */

/// <reference types="jest" />

import React from "react";
import renderer from "react-test-renderer";
import { Provider } from "react-redux";
import { configureTestStore as configureStore } from "@/testUtils/configureTestStore";
import { AlertProvider } from "@/utils/themedAlert";
import transactionApi from "@/api/transaction";
import { useBudgetScreen } from "@/hooks/budget/useBudgetScreen";
import userReducer from "@/store/slices/userSlice";
import calendarReducer from "@/store/slices/calendarSlice";
import themeReducer from "@/store/slices/themeSlice";
import api from "@/store/api/apiSlice";
import type { IBudget } from "@/types/budget/types";

jest.mock("@/api/budget", () => ({
  __esModule: true,
  default: {
    fetchAll: jest.fn(),
    fetchSuggestions: jest.fn(),
    applySuggestions: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("@/api/transaction", () => ({
  __esModule: true,
  default: {
    fetchAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedFetchAll = jest.fn();
jest.mock("@/api/financialSummary", () => ({
  __esModule: true,
  default: {
    fetchReport: async (args: {currentMonth: number; currentYear: number}) => {
      const {data, success} = await mockedFetchAll(args);
      return {success, data: {budgets: data, month: args.currentMonth, year: args.currentYear, currency: "CAD"}};
    },
  },
}));

type Screen = ReturnType<typeof useBudgetScreen>;

const makeBudget = (overrides: Partial<IBudget> = {}): IBudget => ({
  id: "b-1",
  date: new Date("2026-02-01"),
  category: "Food",
  limit: 500,
  spent: 100,
  userId: "user-1",
  createdAt: "2026-02-01T00:00:00.000Z",
  updatedAt: "2026-02-01T00:00:00.000Z",
  ...overrides,
});

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Repeatedly act-flushes until the predicate holds (RTKQ fulfillment is async). */
async function until(pred: () => boolean, tries = 300) {
  for (let i = 0; i < tries; i++) {
    let ok = false;
    await renderer.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      ok = pred();
    });
    if (ok) return;
  }
  throw new Error("timed out waiting for expected store/hook state");
}

const budgetsSettled = (store: { getState(): unknown }) => {
  const list = Object.values((store.getState() as any).api.queries).filter(
    (q: any) => q.endpointName === "getFinancialReport",
  ) as any[];
  return list.length > 0 && list.every((q) => q.status === "fulfilled");
};

function makeStore() {
  return configureStore({
    reducer: {
      user: userReducer,
      calendar: calendarReducer,
      theme: themeReducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (gDM) => gDM().concat(api.middleware),
    enhancers: (defaults) => defaults({ autoBatch: false }),
  });
}

async function setup() {
  mockedFetchAll.mockResolvedValue({ success: true, data: [] });

  const store = makeStore();
  const captured: { current: Screen | null } = { current: null };

  function Harness() {
    captured.current = useBudgetScreen();
    return null;
  }

  renderer.act(() => {
    renderer.create(
      <Provider store={store}>
        <AlertProvider>
          <Harness />
        </AlertProvider>
      </Provider>,
    );
  });

  await until(() => budgetsSettled(store));

  return { captured, store };
}

beforeEach(() => {
  mockedFetchAll.mockReset();
  (transactionApi.fetchAll as jest.Mock).mockReset();
  // The screen hook also subscribes to transactions for display amounts.
  (transactionApi.fetchAll as jest.Mock).mockResolvedValue({
    success: true,
    data: { transaction: [] },
  });
});

describe("useBudgetScreen", () => {
  it("derives the month label from the calendar state", async () => {
    const { captured, store } = await setup();
    const { month, year } = store.getState().calendar;
    const expected = new Date(year, month, 1).toLocaleString(undefined, {
      month: "long",
    });

    expect(captured.current!.monthLabel).toBe(expected);
  });

  it("manages the create/edit modal state", async () => {
    const { captured } = await setup();

    renderer.act(() => {
      captured.current!.handleNewBudget();
    });
    expect(captured.current!.openSheet).toBe(true);
    expect(captured.current!.editingBudget).toBeNull();

    renderer.act(() => {
      captured.current!.handleEditPress(makeBudget({ id: "b" }));
    });
    expect(captured.current!.openSheet).toBe(true);
    expect(captured.current!.editingBudget?.id).toBe("b");

    renderer.act(() => {
      captured.current!.handleModalClose();
    });
    expect(captured.current!.openSheet).toBe(false);
    expect(captured.current!.editingBudget).toBeNull();
  });

  it("refetches budgets for the current calendar on refresh", async () => {
    const { captured, store } = await setup();
    const { month, year } = store.getState().calendar;
    mockedFetchAll.mockClear();

    await renderer.act(async () => {
      await captured.current!.onRefresh();
      await flush();
    });

    expect(mockedFetchAll).toHaveBeenCalledWith({
      currentMonth: month,
      currentYear: year,
    });
  });
});
