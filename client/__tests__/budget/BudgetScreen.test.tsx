/**
 * BudgetScreen integration tests.
 *
 * Verifies the refactored screen composition: loading / empty / search /
 * main-content states, the create + edit modals, delete wiring, and
 * pull-to-refresh.
 *
 * Budgets arrive through the mocked budget API behind the RTK Query
 * `getFinancialReport` endpoint (the old budgetSlice seeding/dispatches are gone).
 */

/// <reference types="jest" />

import React from "react";
import renderer from "react-test-renderer";
import { Provider } from "react-redux";
import { configureTestStore as configureStore } from "@/testUtils/configureTestStore";
import { AlertProvider } from "@/utils/themedAlert";
import budgetApi from "@/api/budget";
import transactionApi from "@/api/transaction";
import BudgetScreen from "@/app/(tabs)/budget";
import userReducer from "@/store/slices/userSlice";
import calendarReducer from "@/store/slices/calendarSlice";
import themeReducer from "@/store/slices/themeSlice";
import api from "@/store/api/apiSlice";
import {
  View,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";
import type { IBudget } from "@/types/budget/types";
import { currentMonthIndex, monthAt } from "@/components/calendar/months";

const textMock = Text as unknown as jest.Mock;
const textInputMock = TextInput as unknown as jest.Mock;
const touchableOpacityMock = TouchableOpacity as unknown as jest.Mock;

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

jest.mock("@/api/financialSummary", () => ({
  __esModule: true,
  default: {
    fetchSummary: jest.fn(),
    fetchReport: jest.fn(async (args) => {
      await Promise.resolve();
      const result = await mockedFetchAll(args);
      return {
        success: true,
        data: {
          year: args.currentYear,
          month: args.currentMonth,
          currency: "USD",
          generatedAt: new Date().toISOString(),
          incomeBasis: "UNCONFIGURED",
          expectedIncomeConfigured: false,
          transactionCount: 1,
          summary: {
            monthlyIncome: 0,
            netSpent: result.data.reduce((s: number, b: any) => s + b.spent, 0),
          },
          daily: [],
          categories: [],
          budgets: result.data,
          previousPeriod: {},
        },
      };
    }),
  },
}));

const mockedFetchAll = jest.fn();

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
  throw new Error("timed out waiting for expected store state");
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

async function setup(
  initialBudgets: IBudget[] = [],
  options: { awaitData?: boolean } = {},
) {
  // Mounting subscribes to getFinancialReport; the mocked API delivers seed data.
  if (!mockedFetchAll.getMockImplementation()) {
    mockedFetchAll.mockResolvedValue({ success: true, data: initialBudgets });
  }

  const store = makeStore();

  let tree!: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <Provider store={store}>
        <AlertProvider>
          <BudgetScreen />
        </AlertProvider>
      </Provider>,
    );
  });

  if (options.awaitData !== false) {
    // Wait for the seeded budgets, then one extra turn for the display-
    // amounts effect.
    await until(() => budgetsSettled(store));
    await renderer.act(async () => {
      await flush();
    });
  }

  return { tree, store };
}

function lastProps(
  mock: jest.Mock,
  matcher: (props: Record<string, unknown>) => boolean,
): Record<string, any> | undefined {
  const calls = mock.mock.calls;
  for (let i = calls.length - 1; i >= 0; i--) {
    const props = calls[i]?.[0];
    if (props && matcher(props)) return props;
  }
  return undefined;
}

function renderedText(matches: string) {
  return textMock.mock.calls.some((call) => {
    const children = call[0]?.children;
    const text = Array.isArray(children)
      ? children.join("")
      : String(children ?? "");
    return text.includes(matches);
  });
}

const searchInput = () =>
  lastProps(
    textInputMock,
    (props) => props.accessibilityLabel === "Search budgets",
  );

const newBudgetButton = () =>
  lastProps(
    touchableOpacityMock,
    (props) => props.accessibilityLabel === "New Budget",
  );

/**
 * The screen passes <RefreshControl> as a prop to the native ScrollView, so
 * the host ScrollView mock receives the element (never rendered as a child).
 * Read the element's props to reach the refresh handler.
 */
const refreshControlProps = () => {
  const scrollViewProps = (ScrollView as unknown as jest.Mock).mock.calls.at(
    -1,
  )?.[0];
  return scrollViewProps?.refreshControl?.props as
    | { onRefresh: () => void; refreshing: boolean }
    | undefined;
};

beforeEach(() => {
  mockedFetchAll.mockReset();
  (transactionApi.fetchAll as jest.Mock).mockReset();
  // The screen hook also subscribes to transactions for display amounts.
  (transactionApi.fetchAll as jest.Mock).mockResolvedValue({
    success: true,
    data: { transaction: [] },
  });
  textMock.mockClear();
  textInputMock.mockClear();
  touchableOpacityMock.mockClear();
});

describe("BudgetScreen", () => {
  it("renders the loading state before budgets arrive", async () => {
    // An in-flight fetch keeps budgetsQuery.isFetching true — the RTKQ
    // equivalent of the old `fetchBudgets.pending` dispatch. It resolves via
    // gate/safety-timeout because the display-amount effects keep re-running
    // while a budget query is pending (a never-resolving mock would starve
    // the suite).
    const gate = gatedResponse({ success: true, data: [] });
    mockedFetchAll.mockReturnValue(gate.promise);
    const { store, tree } = await setup([], { awaitData: false });

    expect(renderedText("Loading your budgets")).toBe(true);
    expect(
      tree.root
        .findAllByType(View)
        .some((node) => node.props.accessibilityState?.busy === true),
    ).toBe(true);

    renderer.act(() => {
      gate.resolve({ success: true, data: [] });
    });
    await until(() => budgetsSettled(store));
  });

  it("renders the empty state with the Smart Month Setup entry point", async () => {
    await setup([]);

    expect(renderedText("No budgets yet")).toBe(true);
    expect(
      renderedText(
        "Review prior limits and suggested categories in Smart Month Setup, or create budgets one by one.",
      ),
    ).toBe(true);
    // The one-tap setup CTA is surfaced as the primary empty-state action.
    expect(renderedText("Set up my month")).toBe(true);
  });

  it("renders the heading, remaining funds, and budget rows", async () => {
    await setup([
      makeBudget({ id: "a", category: "Food" }),
      makeBudget({ id: "b", category: "Transport" }),
    ]);

    expect(renderedText("Budgets")).toBe(true);
    expect(renderedText("Left across set limits")).toBe(true);
    expect(renderedText("Categories")).toBe(true);
    expect(renderedText("Food")).toBe(true);
    expect(renderedText("Transport")).toBe(true);
  });

  it("filters the rows via the search bar", async () => {
    await setup([
      makeBudget({ id: "a", category: "Food" }),
      makeBudget({ id: "b", category: "Transport" }),
    ]);

    // Only consider Text renders after this point.
    textMock.mockClear();

    renderer.act(() => {
      searchInput()!.onChangeText("Transport");
    });

    expect(renderedText("Transport")).toBe(true);
    expect(renderedText("Food")).toBe(false);
  });

  it("keeps the expanded budget across search and uses the report limits for grouping", async () => {
    const { tree } = await setup([
      makeBudget({ id: "a", category: "Food", autoCreated: true }),
      makeBudget({ id: "b", category: "Transport", limit: 0 }),
    ]);
    const buttons = () => tree.root.findAllByType(TouchableOpacity);
    const food = () =>
      buttons().find((node) =>
        node.props.accessibilityLabel?.startsWith("Food budget,"),
      );
    const button = (label: string) =>
      buttons().find((node) => node.props.accessibilityLabel === label);

    try {
      expect(button("Set limit for Food")).toBeUndefined();
      expect(button("Set limit for Transport")).toBeDefined();
      expect(button("Smart Month Setup")).toBeDefined();
      expect(food()?.props.accessibilityState.expanded).toBe(false);
      renderer.act(() => food()!.props.onPress());
      expect(food()?.props.accessibilityState.expanded).toBe(true);

      renderer.act(() => searchInput()!.onChangeText("  tRaNsPoRt  "));
      expect(food()).toBeUndefined();
      expect(button("Set limit for Transport")).toBeDefined();
      expect(button("Smart Month Setup")).toBeDefined();
      expect(button("Edit")).toBeUndefined();

      renderer.act(() => button("Clear budget search")!.props.onPress());
      expect(food()?.props.accessibilityState.expanded).toBe(true);
      renderer.act(() => button("Edit")!.props.onPress());
      expect(renderedText("Update Budget")).toBe(true);
      expect(
        tree.root.findAllByType(TextInput).find(
          (node) => node.props.accessibilityLabel === "Budget category",
        )?.props.value,
      ).toBe("Food");
    } finally {
      renderer.act(() => tree.unmount());
    }
  });

  it("shows the no-results message when the search has no matches", async () => {
    await setup([makeBudget({ id: "a", category: "Food" })]);

    textMock.mockClear();

    renderer.act(() => {
      searchInput()!.onChangeText("zzz");
    });

    expect(renderedText("No budgets match")).toBe(true);
  });

  it("lets users clear an active search after choosing a month without budgets", async () => {
    const current = monthAt(currentMonthIndex());
    const budgets = [
      makeBudget({ id: "a", category: "Food" }),
      makeBudget({ id: "b", category: "Transport" }),
    ];
    mockedFetchAll.mockImplementation(async ({ currentMonth, currentYear }) => ({
      success: true,
      data:
        currentMonth === current.month && currentYear === current.year
          ? budgets
          : [],
    }));
    const { tree, store } = await setup();
    const buttons = () => tree.root.findAllByType(TouchableOpacity);
    const button = (label: string) =>
      buttons().find((node) => node.props.accessibilityLabel === label);
    const input = () =>
      tree.root
        .findAllByType(TextInput)
        .find((node) => node.props.accessibilityLabel === "Search budgets");
    const category = (name: string) =>
      buttons().find((node) =>
        node.props.accessibilityLabel?.startsWith(`${name} budget,`),
      );
    const changeMonth = (action: string) => {
      renderer.act(() => {
        buttons()
          .find((node) =>
            node.props.accessibilityLabel?.startsWith("Select month, "),
          )!
          .props.onPress();
      });
      renderer.act(() => button(action)!.props.onPress());
      renderer.act(() => button("Done selecting month")!.props.onPress());
    };

    try {
      renderer.act(() => input()!.props.onChangeText("Food"));
      expect(category("Food")).toBeDefined();
      expect(category("Transport")).toBeUndefined();

      changeMonth("Previous month");
      await until(() => budgetsSettled(store));
      expect(renderedText("No budgets yet")).toBe(true);
      expect(renderedText("Set up my month")).toBe(true);
      expect(input()?.props.value).toBe("Food");

      renderer.act(() => button("Clear budget search")!.props.onPress());
      expect(input()).toBeUndefined();
      expect(button("Clear budget search")).toBeUndefined();

      changeMonth("Next month");
      await until(() => budgetsSettled(store));
      expect(input()?.props.value).toBe("");
      expect(category("Food")).toBeDefined();
      expect(category("Transport")).toBeDefined();
    } finally {
      renderer.act(() => tree.unmount());
    }
  });

  it("opens the create modal via the New Budget button", async () => {
    await setup([makeBudget()]);

    renderer.act(() => {
      newBudgetButton()!.onPress();
    });

    expect(renderedText("Create Budget")).toBe(true);
  });

  it("opens the edit modal via a row's Edit action", async () => {
    const { tree } = await setup([makeBudget({ id: "a", category: "Food" })]);
    renderer.act(() => {
      tree.root
        .findAllByType(TouchableOpacity)
        .find((node) =>
          node.props.accessibilityLabel?.startsWith("Food budget,"),
        )!
        .props.onPress();
    });

    const edit = lastProps(
      touchableOpacityMock,
      (props) => props.accessibilityLabel === "Edit",
    );
    renderer.act(() => {
      edit!.onPress();
    });

    expect(renderedText("Update Budget")).toBe(true);
  });

  it("triggers the delete confirmation via a row's Delete action", async () => {
    const { tree } = await setup([makeBudget({ id: "a", category: "Food" })]);
    renderer.act(() => {
      tree.root
        .findAllByType(TouchableOpacity)
        .find((node) =>
          node.props.accessibilityLabel?.startsWith("Food budget,"),
        )!
        .props.onPress();
    });

    const del = lastProps(
      touchableOpacityMock,
      (props) => props.accessibilityLabel === "Delete",
    );
    renderer.act(() => {
      del!.onPress();
    });

    expect(renderedText("Delete Budget")).toBe(true);
  });

  it("refetches budgets on pull-to-refresh", async () => {
    await setup([makeBudget()]);
    mockedFetchAll.mockClear();

    const refresh = refreshControlProps();
    expect(refresh).toBeDefined();

    await renderer.act(async () => {
      await refresh!.onRefresh();
      await flush();
    });

    expect(budgetApi.fetchAll).not.toHaveBeenCalled();
    expect(mockedFetchAll).toHaveBeenCalledTimes(1);
  });
});

it("fetches only the final reporting month after a rapid multi-month swipe", async () => {
  const { tree, store } = await setup([makeBudget()]);
  const initial = store.getState().calendar;
  const monthIndex = initial.year * 12 + initial.month;
  renderer.act(() => {
    tree.root
      .findAllByType(TouchableOpacity)
      .find((node) =>
        node.props.accessibilityLabel?.startsWith("Select month, "),
      )!
      .props.onPress();
  });
  renderer.act(() => {
    tree.root
      .findAllByType("View" as any)
      .find((n) => n.props.accessibilityRole === "adjustable")!
      .props.onLayout({ nativeEvent: { layout: { width: 300 } } });
  });
  const picker = () => tree.root.findByType("VirtualizedList" as any).props;
  const scrollEvent = (monthsAgo: number) => ({
    nativeEvent: { contentOffset: { x: monthsAgo * picker().snapToInterval } },
  });
  const reportFetch = require("@/api/financialSummary").default
    .fetchReport as jest.Mock;
  reportFetch.mockClear();
  mockedFetchAll.mockClear();
  (transactionApi.fetchAll as jest.Mock).mockClear();
  renderer.act(() => {
    picker().onScrollBeginDrag();
    picker().onScroll(scrollEvent(1));
    picker().onScroll(scrollEvent(3));
    picker().onScrollEndDrag(scrollEvent(3));
    picker().onMomentumScrollBegin();
    picker().onScroll(scrollEvent(5));
  });
  expect(mockedFetchAll).not.toHaveBeenCalled();
  expect(transactionApi.fetchAll).not.toHaveBeenCalled();
  expect(reportFetch).not.toHaveBeenCalled();
  expect(store.getState().calendar).toEqual(initial);
  await renderer.act(async () => {
    picker().onMomentumScrollEnd(scrollEvent(5));
    await flush();
  });
  const year = Math.floor((monthIndex - 5) / 12);
  const month = monthIndex - 5 - year * 12;
  expect(store.getState().calendar).toEqual({ month, year });
  expect(mockedFetchAll).toHaveBeenCalledTimes(1);
  expect(mockedFetchAll).toHaveBeenLastCalledWith({
    currentMonth: month,
    currentYear: year,
  });
  expect(transactionApi.fetchAll).toHaveBeenCalledTimes(1);
  expect(transactionApi.fetchAll).toHaveBeenLastCalledWith(
    expect.objectContaining({ currentMonth: month, currentYear: year }),
  );
  expect(reportFetch).toHaveBeenCalledTimes(1);
  expect(reportFetch).toHaveBeenLastCalledWith({
    currentMonth: month,
    currentYear: year,
  });
  renderer.act(() => tree.unmount());
});
jest.mock("@/utils/transaction/openSpending", () => ({openSpending: jest.fn()}));
